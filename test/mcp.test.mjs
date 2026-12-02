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

test('HTTP 传输注入 Bearer 网关密钥', async () => {
  const { createServer } = await import('node:http');
  const seen = [];
  const http = await import('node:http');
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      seen.push({ authorization: req.headers.authorization ?? null, 'x-custom': req.headers['x-custom'] ?? null });
      res.setHeader('Content-Type', 'application/json');
      const msg = JSON.parse(body);
      const result = msg.method === 'initialize' ? { protocolVersion: '2025-06-18', serverInfo: { name: 'gw' } }
        : msg.method === 'tools/list' ? { tools: [{ name: 'ping', description: 'ping', inputSchema: { type: 'object', properties: {} } }] }
        : { content: [{ type: 'text', text: 'pong' }] };
      res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }));
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    const manager = createMcpManager({ log: () => {} });
    const config = normalizeMcpServers([{ name: 'gw', transport: 'http', url: `http://127.0.0.1:${port}/mcp`, apiKey: 'gw_secret_token', headers: { 'X-Custom': 'yes' } }]);
    const results = await manager.reload(config);
    assert.equal(results[0].ok, true);
    await manager.callTool('mcp_gw_ping', {});
    assert.equal(seen.length >= 2, true);
    for (const headers of seen) {
      assert.equal(headers.authorization, 'Bearer gw_secret_token');
      assert.equal(headers['x-custom'], 'yes');
    }
    manager.close();
  } finally { server.close(); }
});

test('网关密钥：存储、脱敏与合并', async () => {
  const { mergeAiSettings, publicAiSettings, normalizeMcpServers } = await import('../src/bot/store.mjs');
  const servers = normalizeMcpServers([{ name: 'gw', transport: 'http', url: 'http://127.0.0.1:1/mcp', apiKey: 'gw_secret_2846' }]);
  assert.equal(servers[0].apiKey, 'gw_secret_2846');
  // 公开接口不返回明文，只给提示
  const pub = publicAiSettings({ baseUrl: '', model: '', temperature: 0.7, maxTokens: 512, timeoutSec: 30, apiKey: '', mcpServers: servers });
  assert.equal(pub.mcpServers[0].apiKey, undefined);
  assert.equal(pub.mcpServers[0].apiKeySet, true);
  assert.equal(pub.mcpServers[0].apiKeyHint, '••••2846');
  // 保存时未带 apiKey（UI 回传脱敏对象）= 保留；且按名称匹配，与顺序无关
  const current = { baseUrl: '', model: '', temperature: 0.7, maxTokens: 512, timeoutSec: 30, apiKey: '',
    mcpServers: [...servers, ...normalizeMcpServers([{ name: 'other', transport: 'stdio', command: 'node' }])] };
  const kept = mergeAiSettings(current, { mcpServers: [{ name: 'gw', transport: 'http', url: 'http://127.0.0.1:1/mcp', apiKeySet: true, apiKeyHint: '••••2846' }] });
  assert.equal(kept.mcpServers[0].apiKey, 'gw_secret_2846');
  // 空串 = 清除
  const cleared = mergeAiSettings(current, { mcpServers: [{ name: 'gw', transport: 'http', url: 'http://127.0.0.1:1/mcp', apiKey: '' }] });
  assert.equal(cleared.mcpServers[0].apiKey, '');
});
