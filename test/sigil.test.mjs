// Sigil 运行时集成测试：消息投递给脚本进程，脚本里的 @导出 落成 OneBot 动作。
// 解释器路径用 SIGIL_BIN 覆盖，默认找 ../Sigil/build/sigil-cpp 或 PATH，找不到就跳过。
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createSigilRuntime } from '../src/bot/sigil.mjs';
import { createBotStore } from '../src/bot/store.mjs';
import { createBotEngine } from '../src/bot/engine.mjs';

const projectDir = dirname(dirname(fileURLToPath(import.meta.url)));

function detectInterpreter() {
	for (const cmd of [process.env.SIGIL_BIN, join(projectDir, '..', 'Sigil', 'build', 'sigil-cpp'), 'sigil-cpp'].filter(Boolean)) {
		const probe = spawnSync(cmd, ['--help'], { stdio: 'ignore' });
		if (!probe.error) return cmd;
	}
	return null;
}
const interpreter = detectInterpreter();
const script = join(projectDir, 'bots/hello.sig');

const groupEvent = (text, userId = 10001, nick = '测试', at = false, messageId = 'm1') => ({
	post_type: 'message', message_type: 'group', group_id: 12345, user_id: userId,
	self_id: '9', message_id: messageId, time: Math.floor(Date.now() / 1000),
	sender: { nickname: nick },
	message: [...(at ? [{ type: 'at', data: { qq: '9' } }] : []), { type: 'text', data: { text } }],
});

/** 极简假引擎：只提供 @ai 与记忆读写，供脚本通道调用。 */
function fakeEngine({ answer = 'AI 回答', summary = '旧摘要' } = {}) {
	const notes = new Map();
	const turns = [];
	return {
		asked: [],
		async ask({ prompt }) { this.asked.push(prompt); return answer; },
		memoryOf() {
			return {
				setNote: (scope, _chat, key, value) => notes.set(key, value),
				getNote: (scope, _chat, key) => notes.get(key) ?? '',
				deleteNote: (scope, _chat, key) => notes.delete(key),
				clearChat: () => notes.clear(),
				summary: () => summary,
				needsCompaction: () => false,
			};
		},
		rememberMessage({ messageId, text }) { if (!turns.some(t => t.id === messageId)) turns.push({ id: messageId, text }); return true; },
		forgetMessage({ messageId }) { const i = turns.findIndex(t => t.id === messageId); if (i >= 0) turns.splice(i, 1); return i >= 0; },
		async chatSummary() { return summary; },
		turns,
		notes,
	};
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

test('被 @ 的群消息：@ai -> @send 引用并 at', { skip: !interpreter }, async () => {
	const sent = [];
	const engine = fakeEngine({ answer: '我在呢' });
	const runtime = createSigilRuntime({
		dispatch: async request => { sent.push(request); return { status: 'ok', retcode: 0 }; },
		scriptPath: script, interpreter, engine, botId: 'b_test',
	});
	runtime.start();
	runtime.deliver(groupEvent('你好呀', 10001, '小明', true, 'm-9'));
	await wait(900);
	runtime.stop();

	assert.equal(engine.asked.length, 1);
	assert.equal(sent.length, 1);
	assert.equal(sent[0].action, 'send_group_msg');
	assert.equal(sent[0].params.group_id, 12345);
	const types = sent[0].params.message.map(s => s.type);
	assert.deepEqual(types, ['reply', 'at', 'text']);
	assert.equal(sent[0].params.message[0].data.id, 'm-9');
	assert.equal(sent[0].params.message[1].data.qq, '10001');
	assert.match(sent[0].params.message[2].data.text, /我在呢/);
});

test('/ping 直接回复，不走 AI', { skip: !interpreter }, async () => {
	const sent = [];
	const engine = fakeEngine();
	const runtime = createSigilRuntime({ dispatch: async r => { sent.push(r); return { status: 'ok' }; }, scriptPath: script, interpreter, engine, botId: 'b_test' });
	runtime.start();
	runtime.deliver(groupEvent('/ping'));
	await wait(700);
	runtime.stop();
	assert.equal(engine.asked.length, 0);
	assert.equal(sent.length, 1);
	assert.equal(sent[0].params.message[0].data.text, 'pong 测试');
});

test('/remember 把消息写入记忆', { skip: !interpreter }, async () => {
	const engine = fakeEngine();
	const runtime = createSigilRuntime({ dispatch: async () => ({ status: 'ok' }), scriptPath: script, interpreter, engine, botId: 'b_test' });
	runtime.start();
	runtime.deliver(groupEvent('/remember', 10001, '测试', false, 'm-77'));
	await wait(700);
	runtime.stop();
	assert.equal(engine.turns.length, 1);
	assert.equal(engine.turns[0].id, 'm-77');
});

test('@ai 第二个参数为 false 时不写记忆', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sigil-remember-'));
  const store = createBotStore({ dir });
  const bot = store.create({ name: '记忆开关' });
  const engine = createBotEngine({ store, dispatch: async () => ({ status: 'ok' }), ai: { chat: async () => 'DONE:好的' } });
  const script = join(dir, 'no-memory.sig');
  writeFileSync(script, [
    'when @get_message(text) {',
    '    let a = @ai("临时上下文", false);',
    '    @chat.record(text, a);',
    '};',
    '',
  ].join('\n'));
  const runtime = createSigilRuntime({ dispatch: async () => ({ status: 'ok' }), scriptPath: script, interpreter, engine, botId: bot.id, log: () => {} });
  runtime.start();
  runtime.deliver(groupEvent('你好', 10001, '小明', false, 'm-1'));
  await wait(2000);
  runtime.stop();
  const turns = engine.memoryOf(bot.id).recent('g:12345', 20);  // groupEvent 的 group_id
  assert.equal(turns.length, 2, '只该有一对问答');
  assert.equal(turns[0].text, '你好');
  assert.equal(turns[1].text, 'DONE:好的');
  assert.ok(!turns.some(turn => turn.text.includes('临时上下文')), '中间轮不该进记忆');
  engine.close();
  rmSync(dir, { recursive: true, force: true });
});
