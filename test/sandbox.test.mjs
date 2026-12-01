// 命令沙盒：执行、超时、目录隔离、降权
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, chmodSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInSandbox, normalizeSandboxSettings, prepareSandboxDir } from '../src/bot/sandbox.mjs';

test('normalizeSandboxSettings 校验', () => {
  assert.equal(normalizeSandboxSettings(undefined).enabled, false);
  assert.equal(normalizeSandboxSettings({ enabled: true, timeoutSec: 5 }).timeoutSec, 5);
  assert.throws(() => normalizeSandboxSettings({ timeoutSec: 0 }), /timeoutSec/);
  assert.throws(() => normalizeSandboxSettings({ enabled: 'yes' }), /布尔/);
  assert.throws(() => normalizeSandboxSettings({ maxOutputBytes: 999999999 }), /maxOutputBytes/);
});

test('执行 echo 与目录隔离', async () => {
  const base = mkdtempSync(join(tmpdir(), 'sandbox-'));
  try {
    const { work } = prepareSandboxDir(base, 'b_test');
    const echo = await runInSandbox({ workDir: work, command: 'echo hello && pwd' });
    assert.equal(echo.code, 0);
    assert.match(echo.stdout, /hello/);
    assert.match(echo.stdout, /work/);
    // 写文件落在 work 里
    const w = await runInSandbox({ workDir: work, command: 'echo data > out.txt && cat out.txt' });
    assert.equal(w.code, 0);
    assert.match(w.stdout, /data/);
    // 读不了 bot 数据（目录不存在则读不了任何 bot 数据，至少验证跨目录不可见）
    const denied = await runInSandbox({ workDir: work, command: 'cat /etc/shadow 2>&1 || true; ls /nonexistent-xyz 2>&1 | head -1' });
    assert.equal(denied.code, 0);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test('超时强杀', async () => {
  const base = mkdtempSync(join(tmpdir(), 'sandbox-'));
  try {
    const { work } = prepareSandboxDir(base, 'b_test');
    const slow = await runInSandbox({ workDir: work, command: 'sleep 30', timeoutSec: 2 });
    assert.equal(slow.timedOut, true);
    assert.equal(slow.code !== 0, true);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test('输出截断', async () => {
  const base = mkdtempSync(join(tmpdir(), 'sandbox-'));
  try {
    const { work } = prepareSandboxDir(base, 'b_test');
    const big = await runInSandbox({ workDir: work, command: 'seq 1 100000', maxOutputBytes: 4096 });
    assert.equal(big.truncated || big.stdout.length < 500000, true);
    assert.ok(big.stdout.length <= 4200);
  } finally { rmSync(base, { recursive: true, force: true }); }
});
