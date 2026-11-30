// Sigil 脚本存储（WebUI「脚本」页后端）的读写与安全边界。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createScriptStore } from '../src/bot/scripts.mjs';

const mk = () => {
	const dir = mkdtempSync(join(tmpdir(), 'openqq-sigil-'));
	return { dir, store: createScriptStore({ dir }), done: () => rmSync(dir, { recursive: true, force: true }) };
};

test('写入后能读回，并出现在列表里', () => {
	const { store, done } = mk();
	try {
		store.write('hello.sig', 'when @message(chat, text) { @log(text); };\n');
		const file = store.read('hello.sig');
		assert.match(file.content, /@log\(text\)/);
		const list = store.list();
		assert.equal(list.length, 1);
		assert.equal(list[0].name, 'hello.sig');
		assert.equal(list[0].kind, 'script');
	} finally { done(); }
});

test('头文件按 .sigh 分类', () => {
	const { store, done } = mk();
	try {
		store.write('qq.sigh', '@send(chat: String, text: String) -> Void;\n');
		assert.equal(store.list()[0].kind, 'header');
		assert.match(store.read('qq.sigh').content, /@send/);
	} finally { done(); }
});

test('拒绝路径穿越与非法后缀', () => {
	const { store, done } = mk();
	try {
		for (const name of ['../evil.sig', 'a/b.sig', 'x.txt', 'mac.sh', '.hidden', 'x.sig.exe', '']) {
			assert.throws(() => store.read(name), /文件名不合法|脚本不存在/, name);
		}
		assert.throws(() => store.write('../evil.sig', 'x'), /文件名不合法/);
	} finally { done(); }
});

test('超过 256 KiB 拒绝', () => {
	const { store, done } = mk();
	try {
		assert.throws(() => store.write('big.sig', 'x'.repeat(257 * 1024)), /256 KiB/);
	} finally { done(); }
});
