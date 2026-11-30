// Sigil 脚本存储（WebUI「脚本」页后端）的读写与安全边界。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createScriptStore } from '../src/bot/scripts.mjs';

const mk = () => {
	const root = mkdtempSync(join(tmpdir(), 'openqq-sigil-'));
	const store = createScriptStore({ dirFor: id => join(root, id, 'scripts') });
	return { store, done: () => rmSync(root, { recursive: true, force: true }) };
};
const BOT = 'b_test';

test('写入后能读回，并出现在列表里', () => {
	const { store, done } = mk();
	try {
		store.write(BOT, 'hello.sig', 'when @message(chat, text) { @log(text); };\n');
		const file = store.read(BOT, 'hello.sig');
		assert.match(file.content, /@log\(text\)/);
		const list = store.list(BOT).scripts;
		assert.equal(list.length, 1);
		assert.equal(list[0].name, 'hello.sig');
		assert.equal(list[0].kind, 'script');
	} finally { done(); }
});

test('头文件按 .sigh 分类', () => {
	const { store, done } = mk();
	try {
		store.write(BOT, 'qq.sigh', '@send(chat: String, text: String) -> Void;\n');
		assert.equal(store.list(BOT).scripts[0].kind, 'header');
		assert.match(store.read(BOT, 'qq.sigh').content, /@send/);
	} finally { done(); }
});

test('拒绝路径穿越与非法后缀', () => {
	const { store, done } = mk();
	try {
		for (const name of ['../evil.sig', 'a/b.sig', 'x.txt', 'mac.sh', '.hidden', 'x.sig.exe', '']) {
			assert.throws(() => store.read(BOT, name), /文件名不合法|脚本不存在/, name);
		}
		assert.throws(() => store.write(BOT, '../evil.sig', 'x'), /文件名不合法/);
	} finally { done(); }
});

test('超过 256 KiB 拒绝', () => {
	const { store, done } = mk();
	try {
		assert.throws(() => store.write(BOT, 'big.sig', 'x'.repeat(257 * 1024)), /256 KiB/);
	} finally { done(); }
});
