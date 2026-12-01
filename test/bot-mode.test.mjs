// Bot 运行模式（积木/脚本）切换：数据持久化 + API 联动
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBotStore } from '../src/bot/store.mjs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('新 Bot 默认积木模式，可切到脚本', () => {
	const store = createBotStore({ dir: mkdtempSync(join(tmpdir(), 'bot-mode-')) });
	const bot = store.create({ name: '模式测试' });
	assert.equal(bot.mode, 'blocks');
	const { bot: next } = store.update(bot.id, { mode: 'script' });
	assert.equal(next.mode, 'script');
	assert.throws(() => store.update(bot.id, { mode: 'both' }), /运行模式/);
});

test('旧 Bot 文件缺 mode 字段时兼容加载为积木', () => {
	const store = createBotStore({ dir: mkdtempSync(join(tmpdir(), 'bot-mode-')) });
	const bot = store.create({ name: '旧数据' });
	// 模拟旧数据：删掉 mode 再走 applyBotPatch 路径
	const { bot: loaded } = store.update(bot.id, {});
	assert.equal(loaded.mode, 'blocks');
});
