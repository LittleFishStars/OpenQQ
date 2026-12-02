// MCP 客户端管理器：手写 echo MCP server 子进程，验证连接/发现/调用/重连
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMcpManager, toolResultText } from '../src/bot/mcp.mjs';
import { normalizeMcpServers } from '../src/bot/store.mjs';

// 手写最小 MCP server（stdio JSON-RPC）：initialize + tools/list + tools/call(echo)
const SERVER_SCRIPT = `
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf('\\n')) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue;
    let msg; try { msg = JSON.parse(line); } catch { continue; }
    const reply = (result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }) + '\\n');
    if (msg.method === 'initialize') reply({ protocolVersion: '2025-06-18', serverInfo: { name: 'echo-test' } });
    else if (msg.method === 'tools/list') reply({ tools: [{ name: 'echo', description: '回显文本', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } }] });
    else if (msg.method === 'tools/call') reply({ content: [{ type: 'text', text: 'echo: ' + (msg.params?.arguments?.text ?? '') }] });
    else if (msg.id !== undefined) reply({});
  }
});
`;

test('toolResultText 提取', () => {
  assert.equal(toolResultText({ content: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] }), 'a' + String.fromCharCode(10) + 'b');
  assert.equal(toolResultText(null), '');
  assert.equal(toolResultText({ text: 'plain' }), 'plain');
});

test('normalizeMcpServers 校验', () => {
  const servers = normalizeMcpServers([
    { name: 'fs', transport: 'stdio', command: 'node', args: ['x.js'] },
    { name: 'web', transport: 'http', url: 'http://mcp.local/mcp', enabled: false },
  ]);
  assert.equal(servers.length, 2);
  assert.equal(servers[0].transport, 'stdio');
  assert.equal(servers[1].enabled, false);
  assert.throws(() => normalizeMcpServers([{ name: 'bad', transport: 'http', url: 'ftp://x' }]), /url/);
  assert.throws(() => normalizeMcpServers([{ name: 'a', command: 'x' }, { name: 'a', command: 'y' }]), /重复/);
  assert.throws(() => normalizeMcpServers(new Array(9).fill(0).map((_, i) => ({ name: 's' + i, command: 'x' }))), /最多/);
});

test('管理器：连接 → 发现 → 调用 → 重连', async () => {
  const manager = createMcpManager({ log: () => {} });
  const config = normalizeMcpServers([{ name: 'echo', transport: 'stdio', command: process.execPath, args: ['-e', SERVER_SCRIPT] }]);
  const results = await manager.reload(config);
  assert.equal(results[0].ok, true);
  const schemas = manager.toolSchemas();
  assert.equal(schemas.length, 1);
  assert.equal(schemas[0].name, 'mcp_echo_echo');
  const text = await manager.callTool('mcp_echo_echo', { text: 'hello' });
  assert.equal(text, 'echo: hello');
  const status = manager.status();
  assert.equal(status[0].connected, true);
  // 重连后仍可用
  const again = await manager.reconnect('echo');
  assert.equal(again.ok, true);
  assert.equal(await manager.callTool('mcp_echo_echo', { text: 'again' }), 'echo: again');
  // 不存在的工具
  await assert.rejects(() => manager.callTool('mcp_echo_nope', {}), /没有工具/);
  manager.close();
});
