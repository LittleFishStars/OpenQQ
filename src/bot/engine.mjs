// Bot 引擎：把收到的消息事件交给已启用的 Bot，匹配触发积木后用解释器运行。
// 这里负责所有“外部”的事：适用范围、触发冷却、发送/AI 频率限制、并发上限、记忆、真正的发送（经由 dispatch）、运行记录。
import { compileProgram } from './compile.mjs';
import { normalizeEvent, matchTrigger } from './trigger.mjs';
import { runHat, BotRunError } from './interpreter.mjs';
import { createRateLimiter } from './limits.mjs';
import { createMemory } from './memory.mjs';
import { buildMessages } from './persona.mjs';
import { createSigilRuntime } from './sigil.mjs';
import { runInSandbox } from './sandbox.mjs';
import { createMcpManager } from './mcp.mjs';

const RUN_HISTORY = 50;
const LOG_HISTORY = 200; // 每个 Bot 的脚本/积木日志环形缓冲上限
const MAX_QUEUE = 5;
const MAX_ANSWER = 20_000;

const summaryPrompt = [
  '你负责把一段聊天记录压缩成简短的摘要，供之后的对话参考。',
  '合并「已有摘要」和「新增对话」，保留人名、重要事实、约定和偏好；去掉寒暄和重复；',
  '每行一句，总共不超过 1200 个字符，只输出摘要本身。',
].join('');

export function createBotEngine({ store, dispatch, ai, log = () => {}, now = () => new Date(), random = Math.random, concurrency = 8, budget, memoryOptions = {}, maxEventAge = 120 } = {}) {
  const sigilHooks = { scriptFor: null }; // main 接线：scriptFor(botId) → { path, dir, interpreter }
  const sandboxHooks = { dirFor: null, settings: () => ({ enabled: false, timeoutSec: 20, maxOutputBytes: 65536 }) }; // main 接线
  const mcpManager = createMcpManager({ log: entry => pushLogAll(entry) });
  /** 全 Bot 广播一条引擎级日志（MCP 连接状态用） */
  function pushLogAll(entry) { for (const id of store.live().map(bot => bot.id)) pushLog(id, entry.level === 'warn' ? 'warn' : 'info', entry.message); }
  const memories = new Map();
  const programs = new Map();
  const runs = new Map();
  const queues = new Map();
  const limiter = createRateLimiter({ now: () => now().getTime() });
  const stats = { events: 0, runs: 0, errors: 0, limited: 0, dropped: 0 };
  const logs = new Map(); // botId → [{ time, level, message }]
  /** Bot 级日志（脚本 @log / 积木日志块 / 引擎事件），环形缓冲，GET /logs 读取 */
  function pushLog(id, level, message) {
    if (!['info', 'warn', 'error'].includes(level)) level = 'info';
    let list = logs.get(id);
    if (!list) { list = []; logs.set(id, list); }
    list.push({ time: now().toISOString(), level, message: String(message).slice(0, 2000) });
    if (list.length > LOG_HISTORY) list.splice(0, list.length - LOG_HISTORY);
  }
  let active = 0;
  let closed = false;

  function memoryOf(id) {
    let memory = memories.get(id);
    if (!memory) { memory = createMemory({ file: store.memoryFile(id), now: () => now().getTime(), ...memoryOptions }); memories.set(id, memory); }
    return memory;
  }
  // 程序按 revision 缓存编译结果：保存后自动失效，收到消息时不重复编译。
  function programOf(bot) {
    const cached = programs.get(bot.id);
    const stamp = `${bot.revision ?? 0}:${bot.updatedAt}`;
    if (cached?.stamp === stamp) return cached.hats;
    const { hats } = compileProgram(bot.program);
    programs.set(bot.id, { stamp, hats });
    return hats;
  }
  function record(bot, entry) {
    const list = runs.get(bot.id) ?? [];
    list.unshift(entry);
    if (list.length > RUN_HISTORY) list.length = RUN_HISTORY;
    runs.set(bot.id, list);
    if (entry.status === 'error') stats.errors++;
    if (entry.status === 'limited') stats.limited++;
    log({ bot: bot.id, botName: bot.name, ...entry });
  }

  const inScope = (bot, event) => {
    const rule = bot.scope[event.chat.type];
    return rule.mode === 'all' || (rule.mode === 'allow') === rule.ids.includes(event.chat.id);
  };

  /** 解释器使用的外部能力；每次运行新建一份，绑定当前 Bot 和会话。outbox 不为空时是试运行：只记录不发送。 */
  function servicesFor(bot, event, outbox) {
    const memory = memoryOf(bot.id);
    const chatKey = event.chatKey;
    let remembered = false;
    const wrapMemory = fn => (...args) => { try { return fn(...args); } catch (error) { throw new BotRunError('invalid', error.message); } };
    return {
      services: {
        now, random,
        exec: {
          async run({ command, timeoutSec }) {
            return sandboxExec(bot.id, command, timeoutSec);
          },
        },
        log: {
          write(level, message) { pushLog(bot.id, level, message); },
        },
        async send({ target, segments }) {
          if (outbox) { outbox.push({ target, segments }); return; }
          if (!limiter.take('send:' + bot.id, bot.limits.sendsPerMinute, 60_000)) throw new BotRunError('rate', `发送太频繁（每分钟最多 ${bot.limits.sendsPerMinute} 条），已跳过`);
          const params = target.type === 'group' ? { group_id: target.id, message: segments } : { user_id: target.id, message: segments };
          const response = await dispatch({ action: target.type === 'group' ? 'send_group_msg' : 'send_private_msg', params });
          if (response?.status !== 'ok') throw new BotRunError('send', `发送失败：${response?.message ?? '未知原因'}（retcode ${response?.retcode ?? '?'}）`);
        },
        ai: {
          async ask({ prompt, remember, timeout }) {
            if (!limiter.take('ai:' + bot.id, bot.limits.aiPerMinute, 60_000)) throw new BotRunError('rate', `调用 AI 太频繁（每分钟最多 ${bot.limits.aiPerMinute} 次），已跳过`);
            const messages = buildMessages({ persona: bot.persona, memorySettings: bot.memory, memory, chatKey, chat: event.chat, sender: event.nickname, prompt, now: now() });
            let answer;
            try { answer = (await ai.chat({ messages, temperature: bot.persona.temperature ?? undefined, timeout, maxTokens: 4096 })).slice(0, MAX_ANSWER); }
            catch (error) { throw new BotRunError('ai', error instanceof Error ? error.message : 'AI 调用失败'); }
            if (remember && bot.memory.enabled) {
              memory.appendTurns(chatKey, [{ role: 'user', name: event.nickname, text: prompt }, { role: 'assistant', text: answer }]);
              remembered = true;
            }
            return answer;
          },
        },
        memory: {
          get: wrapMemory((scope, key) => memory.getNote(scope, chatKey, key)),
          set: wrapMemory((scope, key, value) => memory.setNote(scope, chatKey, key, value)),
          forget: wrapMemory((scope, key) => memory.deleteNote(scope, chatKey, key)),
          clearChat: () => memory.clearChat(chatKey),
        },
      },
      wasRemembered: () => remembered,
    };
  }

  // 对话原文攒多了就折进摘要；只有设置为「AI 摘要」时才会额外调用一次 AI，失败自动回退到规则摘要。
  async function compact(bot, chatKey) {
    const memory = memoryOf(bot.id);
    if (!memory.needsCompaction(chatKey)) return;
    const summarizer = bot.memory.summary === 'ai' ? async ({ summary, turns }) => ai.chat({
      messages: [{ role: 'system', content: summaryPrompt }, { role: 'user', content: `已有摘要：\n${summary || '（无）'}\n\n新增对话：\n${turns.map(turn => `${turn.role === 'user' ? turn.name || '用户' : '我'}：${turn.text}`).join('\n')}` }],
      temperature: 0.2, maxTokens: 500, timeout: 30_000,
    }) : undefined;
    await memory.compact(chatKey, summarizer);
  }

  async function runMatches(bot, event, matches, { outbox, simulated = false } = {}) {
    const results = [];
    for (const { hat, args } of matches) {
      const started = performance.now();
      const entry = { time: now().toISOString(), trigger: hat.type, chat: event.chatKey, user: event.userId, status: 'ok', steps: 0, messages: 0, elapsed: 0, ...(simulated ? { simulated: true } : {}) };
      const { services, wasRemembered } = servicesFor(bot, event, outbox);
      active++;
      stats.runs++;
      try {
        const result = await runHat(hat, { event, args, services, budget });
        Object.assign(entry, { steps: result.steps, messages: result.messages });
      } catch (error) {
        entry.status = error instanceof BotRunError ? (error.code === 'rate' ? 'limited' : 'error') : 'error';
        entry.error = error instanceof BotRunError ? error.message : `内部错误：${error?.message ?? error}`;
      } finally { active--; }
      entry.elapsed = Math.round(performance.now() - started);
      record(bot, entry);
      results.push(entry);
      if (wasRemembered()) await compact(bot, event.chatKey).catch(() => {});
    }
    return results;
  }

  // 同一个 Bot 在同一个会话里的运行排队执行，保证记忆按顺序更新；队列太长就丢弃新的，避免积压。
  function enqueue(key, task) {
    const queue = queues.get(key) ?? { tail: Promise.resolve(), size: 0 };
    if (queue.size >= MAX_QUEUE) { stats.dropped++; return Promise.resolve([]); }
    queue.size++;
    const result = queue.tail.then(task, task);
    queue.tail = result.catch(() => {}).finally(() => { if (--queue.size === 0) queues.delete(key); });
    queues.set(key, queue);
    return result;
  }

  const engineApi = {
    /** 处理一条 OneBot 事件（正在运行的 Bot 才会响应）。返回的 Promise 在本事件触发的所有运行结束后完成，不会抛异常。 */
    async handleEvent(raw) {
      const event = closed ? null : normalizeEvent(raw);
      if (!event) return [];
      // 重连后补发的旧消息不回复。
      if (Number.isFinite(raw.time) && now().getTime() / 1000 - raw.time > maxEventAge) return [];
      stats.events++;
      const pending = [];
      for (const bot of store.live()) {
        // script 模式的 Bot 由 Sigil 运行时接管，积木引擎跳过
        if (!bot.enabled || bot.mode === 'script' || !inScope(bot, event)) continue;
        let hats;
        try { hats = programOf(bot); } catch (error) { record(bot, { time: now().toISOString(), trigger: '-', chat: event.chatKey, user: event.userId, status: 'error', error: '积木程序无法加载：' + error.message, steps: 0, messages: 0, elapsed: 0 }); continue; }
        const matches = hats.map(hat => ({ hat, args: matchTrigger(hat, event)?.args })).filter(item => item.args !== undefined);
        if (!matches.length) continue;
        if (bot.limits.cooldownSeconds > 0 && !limiter.take(`cd:${bot.id}:${event.chatKey}:${event.userId}`, 1, bot.limits.cooldownSeconds * 1000)) continue;
        if (active >= concurrency) { stats.dropped++; record(bot, { time: now().toISOString(), trigger: matches[0].hat.type, chat: event.chatKey, user: event.userId, status: 'limited', error: '同时运行的积木太多，已跳过', steps: 0, messages: 0, elapsed: 0 }); continue; }
        pending.push(enqueue(`${bot.id}:${event.chatKey}`, () => runMatches(bot, event, matches)).catch(() => []));
      }
      return (await Promise.all(pending)).flat();
    },
    /** 在 WebUI 里试运行：不检查启用状态、适用范围和冷却，消息不会真的发出去，而是收集起来返回。AI 调用是真实的。 */
    async simulate(id, input = {}) {
      const bot = store.get(id);
      if (!bot) throw new Error('Bot 不存在');
      const type = input.chatType === 'group' ? 'group' : 'private';
      const text = typeof input.text === 'string' ? input.text.slice(0, 2000) : '';
      const event = {
        selfId: '10000', userId: 10001, nickname: typeof input.nickname === 'string' && input.nickname.trim() ? input.nickname.trim().slice(0, 40) : '测试用户',
        messageId: '', chat: { type, id: 100000 }, chatKey: type === 'group' ? 'sim:g' : 'sim:p', text: text.trim(), atSelf: input.atSelf === true && type === 'group', hasImage: false,
      };
      const matches = programOf(bot).map(hat => ({ hat, args: matchTrigger(hat, event)?.args })).filter(item => item.args !== undefined);
      const outbox = [];
      const runsResult = await runMatches(bot, event, matches, { outbox, simulated: true });
      return {
        matched: matches.map(item => item.hat.type),
        outputs: outbox.map(({ target, segments }) => ({ target, segments, text: segments.filter(segment => segment.type === 'text').map(segment => segment.data.text).join('') })),
        runs: runsResult,
      };
    },
    /** main 接线：给脚本试运行提供脚本定位 */
    setSigilHooks(hooks) { if (hooks?.scriptFor) sigilHooks.scriptFor = hooks.scriptFor; },
    /** main 接线：沙盒目录定位与全局配置 */
    setSandboxHooks(hooks) { if (hooks?.dirFor) sandboxHooks.dirFor = hooks.dirFor; if (hooks?.settings) sandboxHooks.settings = hooks.settings; },
    /** 按最新 AI 配置（重）连 MCP 服务器；返回连接结果 */
    async mcpReload(config) { return mcpManager.reload(config); },
    /** MCP 服务器当前状态（连接/工具清单） */
    mcpStatus() { return mcpManager.status(); },
    /** 脚本 @mcp：代 AI/脚本执行一个 MCP 工具（全名 mcp_<server>_<tool>） */
    async mcpCall(fullName, args) { return mcpManager.callTool(fullName, args); },
    /**
     * 沙盒执行命令：脚本 @exec 与积木共用。
     * 未启用/未接线时抛错；命令在 Bot 专属沙盒目录降权执行，返回 { stdout, stderr, code, timedOut, truncated }。
     */
    async sandboxExec(id, command, timeoutSec) {
      const bot = store.get(id);
      if (!bot) throw new Error('Bot 不存在');
      const settings = sandboxHooks.settings();
      if (!settings.enabled || !sandboxHooks.dirFor) throw new Error('沙盒未启用（设置页开启后可用）');
      if (typeof command !== 'string' || !command.trim()) throw new Error('命令不能为空');
      const { work } = sandboxHooks.dirFor(id);
      const result = await runInSandbox({
        workDir: work, command: command.slice(0, 4000),
        timeoutSec: Math.min(Number(timeoutSec) || settings.timeoutSec, settings.timeoutSec),
        maxOutputBytes: settings.maxOutputBytes,
      });
      return result;
    },
    /** 脚本 @chat.save：按消息 ID 把最近消息存进会话记忆 */
    rememberMessage({ botId, chatKey, messageId, chatType, chatId, nickname, userId, text }) {
      const bot = store.get(botId);
      if (!bot) throw new Error('Bot 不存在');
      return memoryOf(botId).appendTurns(chatKey, [{ role: 'user', name: nickname || '', text: text || '' }]);
    },
    /** 脚本 @chat.remove：从会话记忆里撤掉这条（不撤 QQ 消息） */
    forgetMessage({ botId, chatKey, messageId }) {
      const bot = store.get(botId);
      if (!bot) throw new Error('Bot 不存在');
      return memoryOf(botId).removeTurn(chatKey, messageId);
    },
    /**
     * 脚本 @chat.record：把一轮干净的问答写进会话记忆。
     * agent 循环里的 prompt（协议说明 + 工具往返）属于临时上下文，不该进历史；
     * 循环结束后用这个接口只记「用户说了什么 + 最终回复」。
     */
    recordTurn({ botId, chatKey, userText, replyText, nickname }) {
      const bot = store.get(botId);
      if (!bot) throw new Error('Bot 不存在');
      if (!bot.memory.enabled) return null;
      const memory = memoryOf(botId);
      const turns = [];
      if (typeof userText === 'string' && userText.trim()) turns.push({ role: 'user', name: nickname || '', text: userText });
      if (typeof replyText === 'string' && replyText.trim()) turns.push({ role: 'assistant', text: replyText });
      if (!turns.length) return null;
      memory.appendTurns(chatKey, turns);
      void compact(bot, chatKey).catch(() => {});
      return null;
    },
    /** 脚本 @chat.summary */
    chatSummary({ botId, chatKey }) {
      const bot = store.get(botId);
      if (!bot) throw new Error('Bot 不存在');
      return memoryOf(botId).summaryOf(chatKey) ?? '';
    },
    /** 脚本 @memory.*（bot 级笔记） */
    memorySet({ botId, key, value }) { return memoryOf(botId).setNote('bot', '', key, value); },
    memoryGet({ botId, key }) { return memoryOf(botId).getNote('bot', '', key); },
    memoryForget({ botId, key }) { memoryOf(botId).deleteNote('bot', '', key); },
    memoryClear({ botId, chatKey }) {
      const bot = store.get(botId);
      if (!bot) throw new Error('Bot 不存在');
      return memoryOf(botId).clearChat(chatKey);
    },
    /**
     * 脚本运行时的 @ai：与积木「调用 AI」同一套限速/记忆/人设，但上下文由调用方给
     * （脚本运行时的会话键与触发器局部上下文）。
     */
    async ask({ botId, chatKey, chatType, chatId, nickname, userId, prompt, remember, timeout = 120_000 }) {
      const bot = store.get(botId);
      if (!bot) throw new Error('Bot 不存在');
      if (!limiter.take('ai:' + botId, bot.limits.aiPerMinute, 60_000)) throw new Error(`调用 AI 太频繁（每分钟最多 ${bot.limits.aiPerMinute} 次），已跳过`);
      const memory = memoryOf(botId);
      const chat = { type: chatType === 'group' ? 'group' : 'private', id: chatId };
      const messages = buildMessages({ persona: bot.persona, memorySettings: bot.memory, memory, chatKey, chat, sender: nickname || '', prompt, now: now() });
      const tools = mcpManager.toolSchemas().map(tool => ({ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.parameters } }));
      let answer;
      try {
        answer = (await ai.chat({
          messages, temperature: bot.persona.temperature ?? undefined, timeout, maxTokens: 4096,
          tools: tools.length ? tools : null,
          onToolCall: tools.length ? ({ name, arguments: args }) => mcpManager.callTool(name, args) : null,
        })).slice(0, 4000);
      } catch (error) { throw new Error(error instanceof Error ? error.message : 'AI 调用失败'); }
      if (remember && bot.memory.enabled) {
        memory.appendTurns(chatKey, [{ role: 'user', name: nickname || '', text: prompt }, { role: 'assistant', text: answer }]);
        void compact(bot, chatKey).catch(() => {});
      }
      return answer;
    },
    /**
     * 脚本模式试运行：起一个一次性 Sigil 运行时跑同一个脚本文件，
     * 发送经 onSend 拦截（不真的发 QQ 消息），@ai 走真实引擎（与积木测试一致）。
     * 用完即停，不影响正式运行时。脚本定位/解释器由 main 注入（sigilHooks）。
     */
    simulateScript(id, input = {}) {
      const bot = store.get(id);
      if (!bot) throw new Error('Bot 不存在');
      if (!sigilHooks?.scriptFor) return Promise.resolve({ matched: ['未接入脚本运行时'], outputs: [], runs: [] });
      const located = sigilHooks.scriptFor(id);
      if (!located?.path) return Promise.resolve({ matched: ['脚本不存在（先在「程序」页保存一个 .sig）'], outputs: [], runs: [] });
      const type = input.chatType === 'group' ? 'group' : 'private';
      const text = typeof input.text === 'string' ? input.text.slice(0, 2000) : '';
      const outputs = [];
      let pending = 0; // 挂起中的 RPC（@ai / @send），用于判定脚本是否空闲
      const runtime = createSigilRuntime({
        dispatch: async () => ({ status: 'ok' }),
        log: entry => { if (entry?.level === 'error') outputs.push({ error: entry.message }); },
        scriptPath: located.path, interpreter: located.interpreter ?? 'sigil-cpp',
        cwd: located.dir, botId: id, engine: engineApi,
        onSend: output => { outputs.push(output); },
        onBusy: delta => { pending += delta; },
      });
      runtime.start();
      // deliver 要求 OneBot 原始事件格式；atSelf 用 @ 段指向机器人（selfId 10000）表达
      const raw = {
        post_type: 'message', message_type: type, self_id: 10000, user_id: 10001,
        message_id: `sim-${Date.now()}`,
        group_id: type === 'group' ? 100000 : undefined,
        sender: { nickname: typeof input.nickname === 'string' && input.nickname.trim() ? input.nickname.trim().slice(0, 40) : '测试用户' },
        message: [...(input.atSelf === true && type === 'group' ? [{ type: 'at', data: { qq: '10000' } }] : []),
                  { type: 'text', data: { text: text.trim() } }],
        time: Math.floor(Date.now() / 1000),
      };
      runtime.deliver(raw);
      // 等 pending 归零（事件处理完、所有 RPC 回答完）再收结果
      const done = new Promise(resolve => {
        const started = Date.now();
        let stableSince = 0;
        const timer = setInterval(() => {
          const stats = runtime.status();
          const idle = stats.events > 0 && pending === 0;
          if (idle) { if (!stableSince) stableSince = Date.now(); }
          else stableSince = 0;
          if ((stableSince && Date.now() - stableSince > 2000) || Date.now() - started > 150000) {
            clearInterval(timer);
            runtime.stop();
            resolve({ matched: ['脚本试运行完成'], outputs, runs: [] });
          }
        }, 150);
      });
      return done;
    },
    runsOf(id) { return [...(runs.get(id) ?? [])]; },
    /** 写一条 Bot 日志（脚本/积木经 services.log 调用） */
    pushLog(id, level, message) { pushLog(id, level, message); },
    logsOf(id) { return [...(logs.get(id) ?? [])]; },
    memoryOf,
    /** 删除 Bot 后释放它的内存状态（文件由 store.remove 删除）。 */
    forget(id) { memories.get(id)?.close(); memories.delete(id); programs.delete(id); runs.delete(id); logs.delete(id); limiter.reset(`send:${id}`); limiter.reset(`ai:${id}`); },
    status: () => ({ active, ...stats }),
    close() { closed = true; mcpManager.close(); for (const memory of memories.values()) memory.close(); },
  };
  return engineApi;
}
