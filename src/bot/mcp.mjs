// MCP（Model Context Protocol）客户端管理器：连接 AI 接入页配置的 MCP 服务器，
// 发现工具（tools/list）并代 AI 执行（tools/call）。
//
// 两种传输：
//   · stdio —— spawn 本地子进程，JSON-RPC 走 stdin/stdout（MCP 标准协议）
//   · http  —— Streamable HTTP（POST JSON-RPC 到 url，Accept: application/json, text/event-stream）
//
// 不引入 @modelcontextprotocol/sdk 依赖：MCP 的握手/工具协议很小，
// initialize → notifications/initialized → tools/list 三步 + JSON-RPC 2.0 信封手写即可，
// 与项目"零额外依赖（只有 ws）"的既定取向一致。
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const PROTOCOL_VERSION = '2025-06-18';
const REQUEST_TIMEOUT = 30_000;
const TOOL_RESULT_LIMIT = 8000; // 单工具结果注入 AI 的字符上限

/** 从 MCP tools/call 结果提取文本（content 数组的 text 段拼接） */
export function toolResultText(result) {
  if (!result) return '';
  if (typeof result === 'string') return result;
  if (Array.isArray(result.content)) {
    return result.content
      .filter(part => part?.type === 'text' && typeof part.text === 'string')
      .map(part => part.text)
      .join('\n')
      .slice(0, TOOL_RESULT_LIMIT);
  }
  if (typeof result.text === 'string') return result.text.slice(0, TOOL_RESULT_LIMIT);
  return JSON.stringify(result).slice(0, TOOL_RESULT_LIMIT);
}

/** stdio 传输：子进程 + 按行 JSON-RPC */
class StdioTransport {
  constructor(server) {
    this.server = server;
    this.child = null;
    this.buffer = '';
    this.pending = new Map();
  }

  async connect() {
    this.child = spawn(this.server.command, this.server.args ?? [], {
      cwd: undefined,
      env: { PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin', HOME: process.env.HOME ?? '/', ...(this.server.env ?? {}) },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', chunk => {
      this.buffer += chunk;
      let index;
      while ((index = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, index).trim();
        this.buffer = this.buffer.slice(index + 1);
        if (!line) continue;
        try { this.dispatch(JSON.parse(line)); } catch { /* 非 JSON 行忽略 */ }
      }
    });
    this.child.stderr.setEncoding('utf8');
    this.child.stderr.on('data', () => { /* 服务器 stderr 不进聊天日志 */ });
    this.child.on('error', error => this.failAll(`无法启动 MCP 服务器 ${this.server.command}：${error.message}`));
    this.child.on('exit', code => { this.child = null; this.failAll(`MCP 服务器已退出（code ${code ?? '?'}）`); });
    // 给进程一点启动时间，失败（命令不存在）能在 request 里体现
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('MCP 服务器启动超时')), 10_000);
      this.child.once('spawn', () => { clearTimeout(timer); resolve(); });
      this.child.once('error', error => { clearTimeout(timer); reject(new Error(`无法启动 ${this.server.command}：${error.message}`)); });
    });
  }

  dispatch(message) {
    if (message.id === undefined || this.pending.size === 0) return;
    const entry = this.pending.get(message.id);
    if (!entry) return;
    this.pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) entry.reject(new Error(message.error.message ?? JSON.stringify(message.error)));
    else entry.resolve(message.result);
  }

  failAll(reason) {
    for (const [, entry] of this.pending) { clearTimeout(entry.timer); entry.reject(new Error(reason)); }
    this.pending.clear();
  }

  async request(method, params) {
    if (!this.child) throw new Error('MCP 服务器未连接');
    const id = randomUUID();
    const payload = JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n';
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`MCP 请求超时：${method}`)); }, REQUEST_TIMEOUT);
      this.pending.set(id, { resolve, reject, timer });
      this.child.stdin.write(payload);
    });
  }

  notify(method, params) { if (this.child) this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n'); }

  close() { this.failAll('MCP 服务器已关闭'); if (this.child) { try { this.child.kill('SIGKILL'); } catch { /* 已退出 */ } this.child = null; } }
}

/** Streamable HTTP 传输：POST JSON-RPC，Accept 同时要 JSON 与 SSE */
class HttpTransport {
  constructor(server) {
    this.server = server;
    this.url = server.url;
  }

  async post(payload) {
    const response = await fetch(this.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
        // 网关密钥：Authorization: Bearer <key>（用户自定义 headers 里有 Authorization 时以其为准）
        ...(this.server.apiKey && !Object.keys(this.server.headers ?? {}).some(k => k.toLowerCase() === 'authorization')
          ? { Authorization: `Bearer ${this.server.apiKey}` } : {}),
        ...(this.server.headers ?? {}) },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    });
    if (!response.ok) { response.body?.cancel().catch(() => {}); throw new Error(`MCP HTTP ${response.status}`); }
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('text/event-stream')) {
      // SSE 响应：读流找 data: 行（等匹配 id 的那条）
      const text = await response.text();
      for (const sseLine of text.split('\n')) {
        if (sseLine.startsWith('data:')) {
          try {
            const message = JSON.parse(sseLine.slice(5).trim());
            if (message.id === payload.id) return message;
          } catch { /* 忽略非 JSON 行 */ }
        }
      }
      throw new Error('MCP SSE 响应中没有匹配的回包');
    }
    return response.json();
  }

  async connect() { /* HTTP 无握手连接动作 */ }

  async request(method, params) {
    const message = await this.post({ jsonrpc: '2.0', id: randomUUID(), method, params });
    if (message.error) throw new Error(message.error.message ?? JSON.stringify(message.error));
    return message.result;
  }

  notify() { /* Streamable HTTP 下 notification 可丢弃 */ }

  close() { /* 无进程 */ }
}

export function createTransport(server) {
  return server.transport === 'http' ? new HttpTransport(server) : new StdioTransport(server);
}

/**
 * MCP 管理器：按 ai.json 的 mcpServers 维护连接，聚 合工具清单供 AI 注入。
 * 单例生命周期跟随引擎；配置变更时 reload。
 */
export function createMcpManager({ log = () => {} } = {}) {
  const connections = new Map(); // name → { server, transport, tools: [] }
  let currentConfig = [];

  async function connectOne(server) {
    const transport = createTransport(server);
    try {
      await transport.connect();
      const init = await transport.request('initialize', {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'OpenQQ', version: 'mcp' },
      });
      transport.notify('notifications/initialized');
      let tools = [];
      try {
        const list = await transport.request('tools/list', {});
        tools = (list?.tools ?? []).map(tool => ({ name: tool.name, description: tool.description ?? '', inputSchema: tool.inputSchema ?? { type: 'object', properties: {} } }));
      } catch { /* 服务器不支持工具列表 → 空表 */ }
      connections.set(server.name, { server, transport, tools, serverInfo: init?.serverInfo?.name ?? server.name });
      log({ type: 'mcp', level: 'info', message: `MCP ${server.name} 已连接（${tools.length} 个工具）` });
      return { ok: true, tools };
    } catch (error) {
      log({ type: 'mcp', level: 'warn', message: `MCP ${server.name} 连接失败：${error.message}` });
      try { transport.close(); } catch { /* 忽略 */ }
      connections.set(server.name, { server, transport: null, tools: [], error: error.message });
      return { ok: false, error: error.message };
    }
  }

  return {
    /** 按 ai.json 的配置（重）连所有启用的服务器；返回每台的状态 */
    async reload(config) {
      currentConfig = Array.isArray(config) ? config : [];
      const wanted = new Set(currentConfig.filter(item => item.enabled).map(item => item.name));
      // 停掉已移除/禁用/改配置的
      for (const [name, conn] of connections) {
        const still = currentConfig.find(item => item.name === name && item.enabled);
        if (!still || JSON.stringify(still) !== JSON.stringify(conn.server)) {
          conn.transport?.close();
          connections.delete(name);
        }
      }
      const results = [];
      for (const server of currentConfig) {
        if (!server.enabled) continue;
        // 失败的旧条目（transport 为 null）允许重试；仅跳过已成功且配置未变的
        const existing = connections.get(server.name);
        if (existing?.transport && JSON.stringify(existing.server) === JSON.stringify(server)) continue;
        existing?.transport?.close();
        connections.delete(server.name);
        const result = await connectOne(server);
        results.push({ name: server.name, ...result });
      }
      return results;
    },

    /** 当前状态（WebUI 展示） */
    status() {
      return currentConfig.map(server => {
        const conn = connections.get(server.name);
        return { name: server.name, transport: server.transport, enabled: server.enabled,
          connected: Boolean(conn?.transport), tools: conn?.tools ?? [], error: conn?.error ?? null };
      });
    },

    /** 聚合全部已连接服务器的工具，注入 AI 的 function calling（名字加服务器前缀防冲突） */
    toolSchemas() {
      const schemas = [];
      for (const [name, conn] of connections) {
        if (!conn.transport) continue;
        for (const tool of conn.tools) {
          schemas.push({
            server: name,
            name: `mcp_${name}_${tool.name}`,
            description: tool.description || `MCP ${name} 的 ${tool.name}`,
            parameters: tool.inputSchema,
          });
        }
      }
      return schemas.slice(0, 32);
    },

    /** 代 AI 执行工具：fullName = mcp_<server>_<tool> */
    async callTool(fullName, args) {
      for (const [serverName, conn] of connections) {
        if (!conn.transport) continue;
        const prefix = `mcp_${serverName}_`;
        if (!fullName.startsWith(prefix)) continue;
        const toolName = fullName.slice(prefix.length);
        if (!conn.tools.some(tool => tool.name === toolName)) throw new Error(`MCP ${serverName} 没有工具 ${toolName}`);
        const result = await conn.transport.request('tools/call', { name: toolName, arguments: args ?? {} });
        return toolResultText(result);
      }
      throw new Error(`没有名为 ${fullName} 的 MCP 工具`);
    },

    /** 单台重连（WebUI 测试按钮） */
    async reconnect(name) {
      const server = currentConfig.find(item => item.name === name);
      if (!server) throw new Error(`没有名为 ${name} 的 MCP 服务器配置`);
      const old = connections.get(name);
      old?.transport?.close();
      connections.delete(name);
      return connectOne(server);
    },

    close() { for (const [, conn] of connections) conn.transport?.close(); connections.clear(); },
  };
}
