// Sigil 脚本文件管理：每个 Bot 一个脚本目录 data/bot/bots/<id>/scripts/。
// 脚本归属 Bot —— 用哪个 Bot 编辑/上传，就使用那个人设、记忆和 AI 设置。
// 只允许固定目录 + 白名单文件名，拒绝路径穿越。
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const NAME = /^[\p{L}\p{N}_-]{1,64}\.(?:sig|sigh)$/u;
const MAX_BYTES = 256 * 1024;

export function createScriptStore({ dirFor }) {
	function dirOf(botId) {
		if (typeof botId !== 'string' || !botId) throw Object.assign(new Error('Bot 不存在'), { status: 404 });
		return dirFor(botId);
	}
	function pathOf(botId, name) {
		if (typeof name !== 'string' || !NAME.test(name))
			throw Object.assign(new Error('文件名不合法（只允许 .sig / .sigh，字母数字中文下划线连字符）'), { status: 400 });
		return { dir: dirOf(botId), file: join(dirOf(botId), name) };
	}
	return {
		dirFor,
		list(botId) {
			const dir = dirOf(botId);
			if (!existsSync(dir)) return { dir, scripts: [] };
			const scripts = [];
			for (const name of readdirSync(dir)) {
				if (!NAME.test(name)) continue;
				try {
					const stat = statSync(join(dir, name));
					scripts.push({ name, kind: name.endsWith('.sigh') ? 'header' : 'script', size: stat.size, updatedAt: stat.mtime.toISOString() });
				} catch { /* 忽略读不到的文件 */ }
			}
			scripts.sort((a, b) => a.name.localeCompare(b.name));
			return { dir, scripts };
		},
		read(botId, name) {
			const { file } = pathOf(botId, name);
			if (!existsSync(file)) throw Object.assign(new Error(`脚本不存在：${name}`), { status: 404 });
			if (statSync(file).size > MAX_BYTES) throw Object.assign(new Error('脚本超过 256 KiB'), { status: 413 });
			return { name, kind: name.endsWith('.sigh') ? 'header' : 'script', content: readFileSync(file, 'utf8') };
		},
		write(botId, name, content) {
			const { dir, file } = pathOf(botId, name);
			if (typeof content !== 'string') throw Object.assign(new Error('缺少内容'), { status: 400 });
			if (Buffer.byteLength(content, 'utf8') > MAX_BYTES) throw Object.assign(new Error('脚本超过 256 KiB'), { status: 413 });
			if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
			const temp = `${file}.tmp`;
			writeFileSync(temp, content, 'utf8');
			renameSync(temp, file); // 原子替换，避免写到一半被解释器读到
			return this.read(botId, name);
		},
		remove(botId, name) {
			const { file } = pathOf(botId, name);
			if (!existsSync(file)) return false;
			renameSync(file, `${file}.deleted-${Date.now()}`);
			return true;
		},
	};
}
