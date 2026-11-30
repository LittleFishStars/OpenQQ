// Sigil 运行时集成测试：把消息投给脚本进程，断言 @send 落成 OneBot 发送请求。
// 解释器路径用环境变量 SIGIL_BIN 覆盖，默认 sigil-cpp（不在 PATH 时跳过）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createSigilRuntime } from '../src/bot/sigil.mjs';

const projectDir = dirname(dirname(fileURLToPath(import.meta.url)));
// 依次尝试：环境变量 → 兄弟仓库 build → PATH
function detectInterpreter() {
	const candidates = [
		process.env.SIGIL_BIN,
		join(projectDir, '..', 'Sigil', 'build', 'sigil-cpp'),
		'sigil-cpp',
	].filter(Boolean);
	for (const cmd of candidates) {
		const probe = spawnSync(cmd, ['--help'], { stdio: 'ignore' });
		if (!probe.error) return cmd;
	}
	return null;
}
const interpreter = detectInterpreter();

const script = join(projectDir, 'bots/hello.sig');
const groupEvent = (text, userId = 10001, nick = '测试') => ({
	post_type: 'message', message_type: 'group', group_id: 12345, user_id: userId,
	self_id: '9', message_id: '1', time: Math.floor(Date.now() / 1000),
	sender: { nickname: nick }, message: [{ type: 'text', data: { text } }],
});

test('组消息触发 @send 并带上会话键', { skip: !interpreter }, async () => {
	const requests = [];
	const runtime = createSigilRuntime({
		dispatch: async request => { requests.push(request); return { status: 'ok', retcode: 0 }; },
		scriptPath: script,
		interpreter,
	});
	runtime.start();
	runtime.deliver(groupEvent('/ping'));
	await new Promise(resolve => setTimeout(resolve, 800));
	runtime.stop();
	assert.equal(requests.length, 1);
	assert.equal(requests[0].action, 'send_group_msg');
	assert.equal(requests[0].params.group_id, 12345);
	assert.equal(requests[0].params.message[0].data.text, 'pong @测试');
});

test('同一会话的回复顺序与投递顺序一致', { skip: !interpreter }, async () => {
	const requests = [];
	const runtime = createSigilRuntime({
		dispatch: async request => { requests.push(request); return { status: 'ok' }; },
		scriptPath: script,
		interpreter,
	});
	runtime.start();
	for (let i = 0; i < 5; i++) runtime.deliver(groupEvent('/ping', 10001 + i, `u${i}`));
	await new Promise(resolve => setTimeout(resolve, 1200));
	runtime.stop();
	assert.equal(requests.length, 5);
	assert.deepEqual(requests.map(r => r.params.message[0].data.text), ['pong @u0', 'pong @u1', 'pong @u2', 'pong @u3', 'pong @u4']);
});
