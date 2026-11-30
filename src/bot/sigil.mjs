// Sigil 运行时：把 OpenQQ 的消息投递给 Sigil 脚本进程，把脚本里的 @导出 落成 QQ 动作。
//
// 协议（见 Sigil 的 docs/runtime.md）：
//   → stdin  {"event":"message","token":"g:123","args":["g:123","文本",10001,"昵称"]}
//   ← stdout {"rpc":"send","args":["g:123","回复文本"]}
//            {"log":"..."} / {"error":"..."}
//
// token 用会话键（g:群号 / p:用户号）：同一会话严格串行，不同会话并发。
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { normalizeEvent } from './trigger.mjs';

const MAX_LINE = 1 << 20;

/** 把 "g:123" / "p:456" 解析成 OneBot 发送目标 */
function parseTarget(target) {
	const text = String(target ?? '');
	const match = /^([gp]):(\d+)$/.exec(text);
	if (!match) return null;
	const id = Number(match[2]);
	if (!Number.isSafeInteger(id) || id <= 0) return null;
	return match[1] === 'g' ? { type: 'group', id } : { type: 'private', id };
}

export function createSigilRuntime({ dispatch, log = () => {}, scriptPath, interpreter = 'sigil-cpp', cwd }) {
	let child = null;
	let buffer = '';
	let stopping = false;
	const stats = { events: 0, rpcs: 0, errors: 0, sent: 0 };

	function handleLine(line) {
		if (!line.trim()) return;
		let message;
		try { message = JSON.parse(line); } catch (error) { log({ type: 'sigil', level: 'warn', message: `无法解析输出：${line.slice(0, 200)}` }); return; }
		if (typeof message.error === 'string') {
			stats.errors++;
			log({ type: 'sigil', level: 'error', message: `脚本错误：${message.error}` });
			return;
		}
		if (typeof message.log === 'string') {
			log({ type: 'sigil', level: 'info', message: message.log });
			return;
		}
		if (typeof message.rpc !== 'string') return;
		stats.rpcs++;
		void callRpc(message.rpc, Array.isArray(message.args) ? message.args : []);
	}

	async function callRpc(name, args) {
		try {
			if (name === 'send' || name === 'reply') {
				const target = parseTarget(args[0]);
				const text = String(args[1] ?? '');
				if (!target || !text) { log({ type: 'sigil', level: 'warn', message: `@${name} 参数不对：${JSON.stringify(args).slice(0, 200)}` }); return; }
				const params = target.type === 'group'
					? { group_id: target.id, message: [{ type: 'text', data: { text } }] }
					: { user_id: target.id, message: [{ type: 'text', data: { text } }] };
				const response = await dispatch({ action: target.type === 'group' ? 'send_group_msg' : 'send_private_msg', params });
				if (response?.status !== 'ok') log({ type: 'sigil', level: 'warn', message: `发送失败：${response?.message ?? response?.retcode ?? '未知原因'}` });
				else stats.sent++;
				return;
			}
			if (name === 'log') { log({ type: 'sigil', level: 'info', message: args.map(String).join(' ') }); return; }
			log({ type: 'sigil', level: 'warn', message: `脚本调用了未实现的 @${name}` });
			stats.errors++;
		} catch (error) {
			stats.errors++;
			log({ type: 'sigil', level: 'error', message: `处理 @${name} 失败：${error?.message ?? error}` });
		}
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
				if (buffer.length > MAX_LINE) buffer = ''; // 防御异常超长输出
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
			if (!child) return;
			if (stopping) return;
			const event = normalizeEvent(raw);
			if (!event) return;
			if (!event.text) return;
			stats.events++;
			const payload = {
				event: 'message',
				token: event.chatKey,
				args: [event.chatKey, event.text, event.userId, event.nickname],
			};
			child.stdin.write(JSON.stringify(payload) + '\n');
		},
		stop() {
			if (!child) return;
			stopping = true;
			child.stdin.end();
			const timer = setTimeout(() => { child?.kill('SIGKILL'); }, 3000);
			child.once('exit', () => clearTimeout(timer));
		},
		status: () => ({ running: Boolean(child), script: scriptPath, ...stats }),
	};
}
