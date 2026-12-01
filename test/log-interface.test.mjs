// 日志接口：engine.pushLog / logsOf、积木 services.log、sigil @log RPC
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBotEngine } from '../src/bot/engine.mjs';
import { createBotStore } from '../src/bot/store.mjs';
import { createSigilRuntime } from '../src/bot/sigil.mjs';

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'log-test-'));
  const store = createBotStore({ dir });
  const bot = store.create({ name: '日志测试' });
  const engine = createBotEngine({ store, dispatch: async () => ({ status: 'ok' }), ai: { chat: async () => 'ok' } });
  return { dir, store, bot, engine };
}

test('engine.pushLog / logsOf：环形缓冲与级别', async () => {
  const { dir, store, bot, engine } = setup();
  try {
    engine.pushLog(bot.id, 'info', '第一条');
    engine.pushLog(bot.id, 'warn', '警告内容');
    engine.pushLog(bot.id, 'error', '错误内容');
    engine.pushLog(bot.id, 'weird', '未知级别按 info 处理');
    const logs = engine.logsOf(bot.id);
    assert.equal(logs.length, 4);
    assert.equal(logs[0].level, 'info');
    assert.equal(logs[1].level, 'warn');
    assert.equal(logs[3].level, 'info');
    assert.match(logs[0].time, /^\d{4}-/);
    // 超过 200 条截断
    for (let i = 0; i < 220; i++) engine.pushLog(bot.id, 'info', `m${i}`);
    assert.equal(engine.logsOf(bot.id).length, 200);
    // 删除 Bot 清空（main 的 forgetBot 会调 engine.forget）
    store.remove(bot.id);
    engine.forget(bot.id);
    assert.equal(engine.logsOf(bot.id).length, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('积木 services.log.write 通道', async () => {
  const { dir, store, bot, engine } = setup();
  try {
    // 直接调 engine 的内部路径不可行 → 走 simulate（积木模式）
    const program = {
      blocks: { languageVersion: 0, blocks: [
        { type: 'oq_on_message', fields: { SCOPE: 'any' }, inputs: {},
          next: { block: { type: 'oq_log', fields: { LEVEL: 'warn' },
            inputs: { MSG: { block: { type: 'oq_text', fields: { TEXT: '积木日志' } } } } } } },
      ] },
      variables: [],
    };
    store.update(bot.id, { program });
    await engine.simulate(bot.id, { chatType: 'group', text: 'hi' });
    const logs = engine.logsOf(bot.id);
    assert.ok(logs.some(entry => entry.level === 'warn' && entry.message === '积木日志'), JSON.stringify(logs));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
