// 命令沙盒：给脚本/积木一个受限的 shell 执行环境。
//
// 隔离手段（容器内 root 可用，宿主/非 root 环境自动降级为不降权但仍限资源）：
//   · setpriv --reuid=65534 --regid=65534 --clear-groups --inh-caps=-all  降到 nobody
//     → 容器里 /app（代码/配置/Bot 数据）是 root:root 0755，nobody 天然读不了
//   · prlimit：nproc（进程数）、cpu（CPU 秒）、fsize（单文件写上限）
//   · cwd = 每个 Bot 独立的沙盒 work 目录（唯一可写位置）
//   · env 白名单：PATH/LANG/HOME(=work)/TMPDIR(=work/.tmp)，绝不透传 QQ token 等
//   · 超时强杀 + stdout/stderr 截断
//
// 已知边界（文档同步在 bots/README.md）：网络不隔离（容器 caps 拒 unshare -n），
// 命令能访问外网；磁盘写入总量无配额（fsize 只限单文件）。
import { spawn } from 'node:child_process';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const NOBODY_UID = 65534;
const NOBODY_GID = 65534;
const HARD_MAX_OUTPUT = 512 * 1024; // 绝对上限，超过即杀
const HARD_MAX_TIME = 120_000;      // 绝对上限 120s

export const defaultSandboxSettings = () => ({ enabled: false, timeoutSec: 20, maxOutputBytes: 65536 });

/** 校验并规范化 sandbox 配置（非法值 fail 抛错，与 store 的 normalize 风格一致） */
export function normalizeSandboxSettings(value) {
  const fail = message => { throw new Error(message); };
  if (value === undefined) return defaultSandboxSettings();
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('sandbox 配置必须是对象');
  const out = defaultSandboxSettings();
  if (value.enabled !== undefined) {
    if (typeof value.enabled !== 'boolean') fail('sandbox.enabled 必须是布尔值');
    out.enabled = value.enabled;
  }
  if (value.timeoutSec !== undefined) {
    const n = Number(value.timeoutSec);
    if (!Number.isSafeInteger(n) || n < 1 || n > 120) fail('sandbox.timeoutSec 必须是 1~120 的整数');
    out.timeoutSec = n;
  }
  if (value.maxOutputBytes !== undefined) {
    const n = Number(value.maxOutputBytes);
    if (!Number.isSafeInteger(n) || n < 1024 || n > HARD_MAX_OUTPUT) fail(`sandbox.maxOutputBytes 必须是 1024~${HARD_MAX_OUTPUT} 的整数`);
    out.maxOutputBytes = n;
  }
  return out;
}

/** 准备一个 Bot 的沙盒目录结构；返回 work 目录（命令的 cwd 与唯一可写位置） */
export function prepareSandboxDir(baseDir, botId) {
  const dir = join(baseDir, botId);
  const work = join(dir, 'work');
  mkdirSync(work, { recursive: true });
  const tmp = join(work, '.tmp');
  if (!existsSync(tmp)) mkdirSync(tmp, { recursive: true });
  return { dir, work };
}

/**
 * 拼装降权 + 资源限制的 argv 前缀：[setpriv … prlimit --nproc=… … sh -c command]
 * prlimit 原生支持「limits 后跟命令」，直接把 sh -c 挂在它后面，避免多层 exec 的 "$@" 语义坑。
 * 非 root 环境返回 [sh, -c, command]（无降权，靠 cwd/env/超时兜底）。
 */
function sandboxArgv(command, timeoutSec) {
  const inner = ['sh', '-c', command];
  if (!(process.getuid?.() === 0)) return inner;
  return [
    'setpriv',
    `--reuid=${NOBODY_UID}`, `--regid=${NOBODY_GID}`,
    '--clear-groups', '--inh-caps=-all', '--reset-env',
    'prlimit',
    '--nproc=32',
    `--cpu=${Math.max(1, timeoutSec)}`,
    '--fsize=1048576',
    ...inner,
  ];
}

/**
 * 在沙盒里执行一条命令。
 * 返回 { stdout, stderr, code, timedOut, truncated }；非零退出码不抛错（调用方决定语义）。
 */
export function runInSandbox({ workDir, command, timeoutSec = 20, maxOutputBytes = 65536 }) {
  const timeoutMs = Math.min(Math.max(timeoutSec, 1), 120) * 1000;
  const cap = Math.min(Math.max(maxOutputBytes, 1024), HARD_MAX_OUTPUT);
  const argv = sandboxArgv(command, timeoutSec);
  const env = {
    PATH: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
    LANG: 'C.UTF-8',
    HOME: workDir,
    TMPDIR: join(workDir, '.tmp'),
  };
  return new Promise(resolve => {
    let stdout = '';
    let stderr = '';
    let truncated = false;
    let timedOut = false;
    let settled = false;
    let code = null;
    const child = spawn(argv[0], argv.slice(1), { cwd: workDir, env, stdio: ['ignore', 'pipe', 'pipe'] });
    const killTimer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(killTimer);
      resolve({ stdout, stderr, code, timedOut, truncated });
    };
    child.stdout.on('data', chunk => {
      if (stdout.length + stderr.length >= cap) { truncated = true; child.kill('SIGKILL'); return; }
      stdout += chunk.toString('utf8');
      if (stdout.length + stderr.length > cap) { stdout = stdout.slice(0, Math.max(0, cap - stderr.length)); truncated = true; }
    });
    child.stderr.on('data', chunk => {
      if (stdout.length + stderr.length >= cap) { truncated = true; return; }
      stderr += chunk.toString('utf8');
      if (stdout.length + stderr.length > cap) { stderr = stderr.slice(0, Math.max(0, cap - stdout.length)); truncated = true; }
    });
    child.on('error', error => { stderr += (stderr ? '\n' : '') + String(error.message); code = -1; finish(); });
    child.on('close', c => { code = c; finish(); });
  });
}
