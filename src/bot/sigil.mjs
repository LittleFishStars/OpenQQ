// Sigil 运行时：把 OpenQQ 的消息投递给 Sigil 脚本进程，并把脚本里的 @导出 落成真实能力。
//
// 协议（见 Sigil 的 docs/runtime.md）：
//   → stdin  {"event":"get_message","token":"g:123","args":[文本,昵称,QQ号,消息ID,是否群,群号,是否被at]}
//   ← stdout {"rpc":"ai","id":1,"args":["..."]}         脚本调用导出
//   → stdin  {"result":1,"value":"..."}                 宿主回包（失败用 {"result":1,"error":"..."}）
//
// 脚本可用的导出（仅这些）：
//   @ai(内容) -> 文本
//   @memory.set(key, value) / @memory.get(key) -> 文本 / @memory.forget(key) / @memory.clear()
//   @chat.save(消息ID) / @chat.remove(消息ID) / @chat.summary() -> 文本
//   @send(群号或QQ号, "group"|"private", 内容, 是否引用, 引用消息ID, 是否at, at的QQ号)
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { normalizeEvent } from './trigger.mjs';

const MAX_LINE = 1 << 20;
const MAX_CONTENT = 4000;

/** 把 "g:123" / "p:456" 或数字解析成发送目标 */
function parseTarget(target, type) {
	const text = String(target ?? '');
	const match = /^([gp]):(\d+)$/.exec(text);
	if (match) {
		const id = Number(match[2]);
		return Number.isSafeInteger(id) && id > 0 ? { group: match[1] === 'g', id } : null;
	}
	const id = Number(text);
	if (!Number.isSafeInteger(id) || id <= 0) return null;
	return { group: type === undefined ? true : type === 'group' || type === 'g' || type === true, id };
}

export function createSigilRuntime({ dispatch, log = () => {}, scriptPath, interpreter = 'sigil-cpp', cwd, botId = null, engine = null, onSend = null, onBusy = null } = {}) {
	let child = null;
	let buffer = '';
	let stopping = false;
	const stats = { events: 0, rpcs: 0, errors: 0, sent: 0, ai: 0 };
	// 最近消息缓存：chat.save 需要按消息 ID 取回内容
	const recent = new Map();
	// 会话上下文：token → 这条会话的聊天类型/群号/发送者，RPC 靠它确定上下文
	const chats = new Map();

	const emit = line => { try { child?.stdin.write(JSON.stringify(line) + '\n'); } catch { /* 进程已退出 */ } };

	function reply(id, value) { if (id !== undefined) emit({ result: id, value }); }
	function fail(id, message) { if (id !== undefined) emit({ result: id, error: String(message) }); }

	async function answer(message) {
		const name = String(message.rpc ?? '');
		const args = Array.isArray(message.args) ? message.args : [];
		const named = message.named && typeof message.named === 'object' ? message.named : null;
		// 命名实参（@send(target: x, ...) / @send(target = x, ...)）按宿主签名补进位置参数
		if (named && name === 'send') {
			const order = ['target', 'kind', 'text', 'quote', 'quoteId', 'at', 'atUser'];
			for (let i = 0; i < order.length; i++) if (args[i] === undefined && named[order[i]] !== undefined) args[i] = named[order[i]];
		} else if (named && name === 'ai' && named.content !== undefined) {
			args[0] = named.content;
		}
		onBusy?.(1); // RPC 开始：脚本忙
		const chatKey = String(message.token ?? message.chatKey ?? '');
		const ctx = chats.get(chatKey) ?? null;
		try {
			if (name === 'ai') {
				if (!engine || !botId) throw new Error('脚本没有绑定 Bot，无法调用 AI');
				stats.ai++;
				const prompt = String(args[0] ?? '');
				// 第二个参数控制是否写入记忆：默认 true；agent 循环的中间轮传 false
				// （协议提示和工具往返属于临时上下文，不该进历史）
				const remember = args[1] === undefined ? true : !(args[1] === false || args[1] === 'false' || args[1] === 0 || args[1] === '0');
				const value = await engine.ask({
					botId, chatKey, chatType: ctx?.chatType ?? 'private', chatId: ctx?.chatId ?? 0,
					nickname: ctx?.nickname ?? '', userId: ctx?.userId ?? 0, prompt, remember,
				});
				return reply(message.id, value);
			}
			if (name === 'memory.set') {
				if (!engine || !botId) throw new Error('脚本没有绑定 Bot');
				if (typeof args[0] !== 'string' || !args[0].trim()) throw new Error('记忆名称不能为空');
				engine.memorySet({ botId, key: args[0].trim(), value: String(args[1] ?? '') });
				return reply(message.id, null);
			}
			if (name === 'memory.get') {
				if (!engine || !botId) throw new Error('脚本没有绑定 Bot');
				return reply(message.id, engine.memoryGet({ botId, key: String(args[0] ?? '') }));
			}
			if (name === 'memory.forget') {
				if (!engine || !botId) throw new Error('脚本没有绑定 Bot');
				engine.memoryForget({ botId, key: String(args[0] ?? '') });
				return reply(message.id, null);
			}
			if (name === 'memory.clear') {
				if (!engine || !botId) throw new Error('脚本没有绑定 Bot');
				engine.memoryClear({ botId, chatKey });
				return reply(message.id, null);
			}
			if (name === 'chat.save') {
				if (!engine || !botId) throw new Error('脚本没有绑定 Bot');
				const messageId = String(args[0] ?? '');
				const cached = recent.get(messageId);
				if (!cached) throw new Error(`没有见过消息 ${messageId}，无法保存`);
				engine.rememberMessage({ botId, chatKey: cached.chatKey, messageId, text: cached.text, nickname: cached.nickname });
				return reply(message.id, null);
			}
			if (name === 'chat.remove') {
				if (!engine || !botId) throw new Error('脚本没有绑定 Bot');
				const removed = engine.forgetMessage({ botId, chatKey, messageId: String(args[0] ?? '') });
				return reply(message.id, removed);
			}
			if (name === 'log') {
				if (!engine || !botId) throw new Error('脚本没有绑定 Bot');
				const level = ['info', 'warn', 'error'].includes(String(args[0])) ? String(args[0]) : 'info';
				// 注意：日志文本不能叫 message —— 会遮蔽外层 RPC 消息对象（含回包 id），导致永不回包
				const text = String(args[1] ?? args[0] ?? '');
				engine.pushLog(botId, level, text);
				return reply(message.id, null);
			}
			if (name === 'mcp') {
				if (!engine || !botId) throw new Error('脚本没有绑定 Bot');
				const tool = String(args[0] ?? '');
				let callArgs = {};
				try { callArgs = JSON.parse(String(args[1] ?? '{}')); } catch { callArgs = {}; }
				const result = await engine.mcpCall(tool, callArgs);
				return reply(message.id, result);
			}
			if (name === 'exec') {
				if (!engine || !botId) throw new Error('脚本没有绑定 Bot');
				const command = String(args[0] ?? '');
				const result = await engine.sandboxExec(botId, command, Number(args[1]) || undefined);
				if (result.timedOut) throw new Error('沙盒命令超时');
				if (result.code !== 0) throw new Error(`命令退出码 ${result.code}${result.stderr ? '：' + result.stderr.slice(0, 500) : ''}`);
				return reply(message.id, result.stdout);
			}
			if (name === 'chat.record') {
				if (!engine || !botId) throw new Error('脚本没有绑定 Bot');
				engine.recordTurn({ botId, chatKey, userText: String(args[0] ?? ''), replyText: String(args[1] ?? ''), nickname: ctx?.nickname ?? '' });
				return reply(message.id, null);
			}
			if (name === 'chat.summary') {
				if (!engine || !botId) throw new Error('脚本没有绑定 Bot');
				return reply(message.id, await engine.chatSummary({ botId, chatKey }));
			}
			if (name === 'send') {
				const target = parseTarget(args[0], args[1]);
				if (!target) throw new Error(`发送目标无效：${args[0]}`);
				const body = String(args[2] ?? '').slice(0, MAX_CONTENT);
				if (!body && args[5] !== true) throw new Error('消息内容不能为空');
				const segments = [];
				if (args[3] === true && args[4]) segments.push({ type: 'reply', data: { id: String(args[4]) } });
				if (args[5] === true && target.group && args[6]) segments.push({ type: 'at', data: { qq: String(args[6]) } });
				if (body) segments.push({ type: 'text', data: { text: segments.some(s => s.type === 'at') ? ' ' + body : body } });
				const params = target.group
					? { group_id: target.id, message: segments }
					: { user_id: target.id, message: segments };
				if (onSend) {
					// 测试模式：不真的发 QQ 消息，把将要发送的内容交给调用方记录
					onSend({ target: target.group ? { type: 'group', id: target.id } : { type: 'private', id: target.id }, segments, text: segments.filter(seg => seg.type === 'text').map(seg => seg.data.text).join('') });
					stats.sent++;
					return reply(message.id, null);
				}
				const response = await dispatch({ action: target.group ? 'send_group_msg' : 'send_private_msg', params });
				if (response?.status !== 'ok') throw new Error(`发送失败：${response?.message ?? response?.retcode ?? '未知原因'}`);
				stats.sent++;
				return reply(message.id, null);
			}
			throw new Error(`未实现的导出 @${name}`);
		} catch (error) {
			stats.errors++;
			log({ type: 'sigil', level: 'warn', message: `@${name} 失败：${error?.message ?? error}` });
			fail(message.id, error?.message ?? String(error));
		} finally {
			onBusy?.(-1); // RPC 结束（含失败）：回到空闲
		}
	}

	function handleLine(line) {
		if (!line.trim()) return;
		let message;
		try { message = JSON.parse(line); } catch { log({ type: 'sigil', level: 'warn', message: `无法解析输出：${line.slice(0, 200)}` }); return; }
		if (typeof message.error === 'string') { stats.errors++; log({ type: 'sigil', level: 'error', message: `脚本错误：${message.error}` }); return; }
		if (typeof message.log === 'string') { log({ type: 'sigil', level: 'info', message: message.log }); return; }
		if (typeof message.rpc !== 'string') return;
		stats.rpcs++;
		void answer(message);
	}

	return {
		get running() { return Boolean(child); },
		start() {
			if (child) return;
			if (!existsSync(scriptPath)) { log({ type: 'sigil', level: 'warn', message: `脚本不存在：${scriptPath}` }); return; }
			child = spawn(interpreter, ['--serve', scriptPath], { cwd: cwd ?? undefined, stdio: ['pipe', 'pipe', 'pipe'] });
			child.stdout.setEncoding('utf8');
			child.stdout.on('data', chunk => {
				buffer += chunk;
				if (buffer.length > MAX_LINE) buffer = '';
				let index;
				while ((index = buffer.indexOf('\n')) >= 0) {
					const line = buffer.slice(0, index);
					buffer = buffer.slice(index + 1);
					handleLine(line);
				}
			});
			child.stderr.setEncoding('utf8');
			child.stderr.on('data', chunk => log({ type: 'sigil', level: 'debug', message: String(chunk).trim() }));
			child.on('error', error => { log({ type: 'sigil', level: 'error', message: `无法启动解释器 ${interpreter}：${error.message}` }); child = null; });
			child.on('exit', code => { log({ type: 'sigil', level: code ? 'warn' : 'info', message: `Sigil 运行时已退出（code ${code ?? '?'}）` }); child = null; });
			log({ type: 'sigil', level: 'info', message: `Sigil 已启动：${scriptPath}` });
		},
		/** 投递一条 OneBot 事件；只处理消息事件 */
		deliver(raw) {
			if (!child || stopping) return;
			const event = normalizeEvent(raw);
			if (!event) return;
			stats.events++;
			chats.set(event.chatKey, { chatType: event.chat.type, chatId: event.chat.id, nickname: event.nickname, userId: event.userId });
			if (chats.size > 500) chats.delete(chats.keys().next().value);
			if (event.messageId) {
				recent.set(event.messageId, { chatKey: event.chatKey, chatType: event.chat.type, chatId: event.chat.id, nickname: event.nickname, userId: event.userId, text: event.text });
				if (recent.size > 200) recent.delete(recent.keys().next().value);
			}
			const payload = {
				event: 'get_message',
				token: event.chatKey,
				chatKey: event.chatKey,
				args: [
					event.text,
					event.nickname,
					event.userId,
					event.messageId,
					event.chat.type === 'group',
					event.chat.type === 'group' ? event.chat.id : 0,
					event.atSelf,
				],
			};
			emit(payload);
		},
		stop() {
			if (!child) return;
			stopping = true;
			child.stdin.end();
			const timer = setTimeout(() => { child?.kill('SIGKILL'); }, 3000);
			child.once('exit', () => clearTimeout(timer));
		},
		status: () => ({ running: Boolean(child), script: scriptPath, botId, ...stats }),
	};
}
