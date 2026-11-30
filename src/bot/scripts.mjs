// Sigil 脚本文件管理：WebUI 里「脚本」页读写 bots/ 目录下的 .sig / .sigh。
// 只允许固定目录 + 白名单文件名，拒绝路径穿越。
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const NAME = /^[\p{L}\p{N}_-]{1,64}\.(?:sig|sigh)$/u;
const MAX_BYTES = 256 * 1024;

export function createScriptStore({ dir }) {
	function ensureDir() {
		if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
	}
	function pathOf(name) {
		if (typeof name !== 'string' || !NAME.test(name)) throw Object.assign(new Error('文件名不合法（只允许 .sig / .sigh，字母数字中文下划线连字符）'), { status: 400 });
		return join(dir, name);
	}
	return {
		dir,
		list() {
			ensureDir();
			const items = [];
			for (const name of readdirSync(dir)) {
				if (!NAME.test(name)) continue;
				try {
					const stat = statSync(join(dir, name));
					items.push({ name, kind: name.endsWith('.sigh') ? 'header' : 'script', size: stat.size, updatedAt: stat.mtime.toISOString() });
				} catch { /* 忽略读不到的文件 */ }
			}
			items.sort((a, b) => a.name.localeCompare(b.name));
			return items;
		},
		read(name) {
			const file = pathOf(name);
			if (!existsSync(file)) throw Object.assign(new Error(`脚本不存在：${name}`), { status: 404 });
			const stat = statSync(file);
			if (stat.size > MAX_BYTES) throw Object.assign(new Error('脚本超过 256 KiB'), { status: 413 });
			return { name, kind: name.endsWith('.sigh') ? 'header' : 'script', content: readFileSync(file, 'utf8') };
		},
		write(name, content) {
			const file = pathOf(name);
			if (typeof content !== 'string') throw Object.assign(new Error('缺少内容'), { status: 400 });
			if (Buffer.byteLength(content, 'utf8') > MAX_BYTES) throw Object.assign(new Error('脚本超过 256 KiB'), { status: 413 });
			ensureDir();
			const temp = `${file}.tmp`;
			writeFileSync(temp, content, 'utf8');
			renameSync(temp, file); // 原子替换，避免写到一半被解释器读到
			return this.read(name);
		},
	};
}
