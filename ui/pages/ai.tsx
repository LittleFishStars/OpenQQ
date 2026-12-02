import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CircleAlert, CircleCheck, KeyRound, List, Plug, Plus, RefreshCw, Server, ShieldCheck, Trash2, Wrench } from 'lucide-react';
import { request } from '../lib/api';
import { useAiSettings, type AiSettings, type AiTestResult, type McpServerConfig, type McpServerStatus } from '../lib/bot';
import { AdSettingsCard, AdSlot } from '../components/bot/ad';
import { ErrorState, Page, PageHeader } from '../components/page';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { ConfirmDialog } from '../components/ui/dialog';
import { Field, Input, SecretInput } from '../components/ui/form';
import { Skeleton } from '../components/ui/misc';
import { PickInput } from '../components/ui/pick-input';
import { toast } from '../components/ui/toast';

interface Draft { baseUrl: string; apiKey: string; model: string; temperature: string; maxTokens: string; timeoutSec: string }
const toDraft = (settings: AiSettings): Draft => ({ baseUrl: settings.baseUrl, apiKey: '', model: settings.model, temperature: String(settings.temperature), maxTokens: String(settings.maxTokens), timeoutSec: String(settings.timeoutSec) });

function numberIssue(value: string, min: number, max: number, integer = false) {
  const number = Number(value);
  return value.trim() !== '' && Number.isFinite(number) && number >= min && number <= max && (!integer || Number.isInteger(number)) ? null : `请输入 ${min}–${max}${integer ? ' 的整数' : ''}`;
}

export default function AiPage() {
  const query = useAiSettings();
  const client = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState<'save' | 'test' | 'models' | null>(null);
  const [result, setResult] = useState<AiTestResult | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [mcpDraft, setMcpDraft] = useState<McpServerConfig[] | null>(null);
  const [mcpBusy, setMcpBusy] = useState<string | null>(null);
  useEffect(() => { if (query.data && !draft) setDraft(toDraft(query.data)); }, [query.data, draft]);

  if (query.isError) return <Page><PageHeader title="AI 接入" /><Card><ErrorState description={(query.error as Error).message} onRetry={() => query.refetch()} /></Card></Page>;
  if (!query.data || !draft) return <Page><PageHeader title="AI 接入" /><Skeleton className="h-96 rounded-xl" /></Page>;
  const saved = query.data;
  const mcpStatus: McpServerStatus[] = saved.mcpStatus ?? [];
  const mcpServers: McpServerConfig[] = mcpDraft ?? saved.mcpServers ?? [];
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const issues = {
    temperature: numberIssue(draft.temperature, 0, 2), maxTokens: numberIssue(draft.maxTokens, 16, 8192, true), timeoutSec: numberIssue(draft.timeoutSec, 5, 120, true),
  };
  const valid = !Object.values(issues).some(Boolean);
  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(saved));
  // 测试/拉取模型时只带用户在表单里真正填写的内容；没填的 Key 由服务端决定要不要沿用已保存的。
  const form = () => ({ baseUrl: draft.baseUrl.trim(), ...(draft.apiKey.trim() ? { apiKey: draft.apiKey.trim() } : {}), model: draft.model.trim() });

  async function save(extra: Record<string, unknown> = {}) {
    if (!draft) return;
    setBusy('save');
    try {
      const next = await request<AiSettings>('/api/bot/ai', { ...form(), temperature: Number(draft.temperature), maxTokens: Number(draft.maxTokens), timeoutSec: Number(draft.timeoutSec), mcpServers: mcpPayload(), ...extra });
      client.setQueryData(['bot-ai'], next);
      setDraft(toDraft(next));
      setMcpDraft(null);
      toast.success('AI 设置已保存', (next.mcpStatus ?? []).some(s => s.connected) ? 'MCP 服务器已重连' : undefined);
    } catch (error) { toast.error('保存失败', (error as Error).message); }
    finally { setBusy(null); }
  }
  async function test() {
    setBusy('test'); setResult(null);
    try { setResult(await request<AiTestResult>('/api/bot/ai/test', form(), { timeout: 40000 })); }
    catch (error) { setResult({ ok: false, message: (error as Error).message, latency: 0 }); }
    finally { setBusy(null); }
  }
  async function fetchModels() {
    setBusy('models');
    try {
      const { models: list } = await request<{ models: string[] }>('/api/bot/ai/models', form(), { timeout: 40000 });
      setModels(list);
      toast.success(`获取到 ${list.length} 个模型`, list.length ? '在「模型」栏的下拉里选择。' : undefined);
    } catch (error) { toast.error('获取模型列表失败', (error as Error).message); }
    finally { setBusy(null); }
  }

  function updateMcp(index: number, patch: Partial<McpServerConfig>) {
    setMcpDraft(mcpServers.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }
  // 组装保存 payload：http 服务器的 apiKey 语义（后端 merge 规则）——
  // undefined = 保留已保存；'' = 清除；非空 = 覆盖。已保存但用户没碰输入框的（apiKey 为 '' 且
  // apiKeySet）转成 undefined，避免误清除。
  const mcpPayload = (): McpServerConfig[] => mcpServers.map(server => {
    if (server.transport === 'http' && server.apiKeySet && !server.apiKey) {
      const { apiKey: _omit, ...rest } = server;
      void _omit;
      return rest;
    }
    return server;
  });
  // MCP 区独立的「未保存」判定：用户动过列表且与已保存的不同（忽略名称排序）
  const mcpDirty = mcpDraft !== null && JSON.stringify(mcpPayload().map(item => ({ ...item, apiKey: item.apiKey ? '•' : '' })))
    !== JSON.stringify((saved.mcpServers ?? []).map(item => ({ ...item, apiKey: item.apiKeySet ? '•' : '' })));
  async function testMcp(index: number) {
    const server = mcpServers[index];
    setMcpBusy(`test-${index}`);
    try {
      const result = await request<{ ok: boolean; message: string; tools: string[] }>('/api/bot/ai/mcp/test', { server });
      if (result.ok) toast.success(`${server.name} 已连接`, `${result.tools.length} 个工具：${result.tools.join(', ') || '（无）'}`);
      else toast.error(`${server.name} 连接失败`, result.message);
    } catch (error) { toast.error(`${server.name} 连接失败`, (error as Error).message); }
    finally { setMcpBusy(null); }
  }

  return <Page>
    <PageHeader title="AI 接入" description="填写 OpenAI 兼容接口的 Base URL 和 API Key，所有 Bot 共用。" meta={<Badge tone={saved.apiKeySet && saved.model ? 'success' : 'warning'}>{saved.apiKeySet ? (saved.model ? '已配置' : '未选模型') : '未填 Key'}</Badge>} />
    <AdSlot />

    <Card>
      <CardHeader><div className="grid gap-0.5"><CardTitle><Plug className="size-4 text-muted-foreground" aria-hidden />接口</CardTitle><CardDescription>支持任何兼容 <span className="font-mono">/chat/completions</span> 的服务，包括中转站和本机模型（如 Ollama）。</CardDescription></div></CardHeader>
      <CardContent className="grid gap-4">
        <Field label="Base URL" htmlFor="ai-base" description="例如 https://api.example.com/v1。只填域名时会自动补上 /v1，也可以直接粘贴完整的 …/chat/completions 地址。">
          <Input id="ai-base" value={draft.baseUrl} placeholder="https://api.example.com/v1" spellCheck={false} className="font-mono text-caption" aria-describedby="ai-base-hint"
            onChange={event => set({ baseUrl: event.target.value })} />
        </Field>
        <Field label="API Key" htmlFor="ai-key" description={saved.apiKeySet ? `已保存（${saved.apiKeyHint}）。留空表示不修改；更换了服务器地址时需要重新填写。` : '只保存在本机，不会出现在日志、事件流和接口响应里。'}
          action={saved.apiKeySet ? <Button variant="destructive-ghost" size="xs" onClick={() => setConfirmClear(true)}><Trash2 />清除已保存的 Key</Button> : undefined}>
          <SecretInput id="ai-key" value={draft.apiKey} placeholder={saved.apiKeySet ? '留空保持不变' : 'sk-…'} aria-describedby="ai-key-hint" onChange={event => set({ apiKey: event.target.value })} />
        </Field>
        <Field label="模型" htmlFor="ai-model" description="直接输入模型名，或点「获取模型列表」后从下拉里选择。"
          action={<Button variant="outline" size="xs" onClick={fetchModels} loading={busy === 'models'}>{busy !== 'models' && <List />}获取模型列表</Button>}>
          <PickInput id="ai-model" value={draft.model} onValueChange={model => set({ model })} options={models} placeholder="例如 gpt-4o-mini"
            listLabel={models.length ? `从 ${models.length} 个模型中选择` : '选择模型'} describedBy="ai-model-hint" selectClassName="w-64" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="温度" htmlFor="ai-temp" error={issues.temperature} description="越高越随机，0–2。每个 Bot 可以在人设里单独设置。">
            <Input id="ai-temp" inputMode="decimal" value={draft.temperature} aria-invalid={Boolean(issues.temperature)} aria-describedby="ai-temp-hint" onChange={event => set({ temperature: event.target.value })} />
          </Field>
          <Field label="最大回复长度" htmlFor="ai-tokens" error={issues.maxTokens} description="单次回答最多多少 tokens。">
            <Input id="ai-tokens" inputMode="numeric" value={draft.maxTokens} aria-invalid={Boolean(issues.maxTokens)} aria-describedby="ai-tokens-hint" onChange={event => set({ maxTokens: event.target.value })} />
          </Field>
          <Field label="超时（秒）" htmlFor="ai-timeout" error={issues.timeoutSec} description="等待接口响应的最长时间。">
            <Input id="ai-timeout" inputMode="numeric" value={draft.timeoutSec} aria-invalid={Boolean(issues.timeoutSec)} aria-describedby="ai-timeout-hint" onChange={event => set({ timeoutSec: event.target.value })} />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t pt-4">
          <Button onClick={() => save()} loading={busy === 'save'} disabled={!valid || !dirty}>保存</Button>
          <Button variant="outline" onClick={test} loading={busy === 'test'} disabled={!draft.baseUrl.trim()}><KeyRound />测试连接</Button>
          <span className="text-caption text-muted-foreground">测试会用表单里的内容发一条很小的真实请求（不需要先保存）。</span>
        </div>
        {result && <div role="status" className="flex items-start gap-2.5 rounded-lg border bg-muted/30 p-3.5">
          {result.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden /> : <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />}
          <div className="grid min-w-0 gap-0.5 text-sm">
            <span className="font-medium">{result.ok ? `连接成功 · ${result.latency} ms` : '连接失败'}</span>
            <span className="break-words text-caption text-muted-foreground">{result.ok ? `模型 ${result.model} 回复：${result.reply}` : result.message}</span>
          </div>
        </div>}
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <div className="grid gap-0.5"><CardTitle><Server className="size-4 text-muted-foreground" aria-hidden />MCP 服务器</CardTitle>
        <CardDescription>把 MCP 服务器的工具交给 AI（function calling）：脚本 @ai 与积木「调用 AI」都会自动带上。最多 8 台；保存后自动连接。</CardDescription></div>
        <Button variant="outline" size="sm" onClick={() => setMcpDraft([...mcpServers, { name: '', transport: 'stdio', enabled: true, command: '', args: [] }])}  /* 初始为 stdio */><Plus />添加服务器</Button>
      </CardHeader>
      <CardContent className="grid gap-4">
        {!mcpServers.length && <p className="rounded-lg border border-dashed p-4 text-center text-caption text-muted-foreground">还没有配置 MCP 服务器。添加后 AI 可以调用它们提供的工具（文件系统、网页抓取、数据库等）。</p>}
        {mcpServers.map((server, index) => {
          const status = mcpStatus.find(item => item.name === server.name);
          return <div key={index} className="grid gap-3 rounded-lg border p-3.5" data-mcp-server={index}>
            <div className="flex flex-wrap items-center gap-2">
              <Input className="w-44" value={server.name} placeholder="名称（如 filesystem）" aria-label="MCP 服务器名称" onChange={event => updateMcp(index, { name: event.target.value })} />
              <label className="flex items-center gap-1.5 text-caption"><input type="radio" checked={server.transport === 'stdio'} onChange={() => updateMcp(index, { transport: 'stdio' })} name={`mcp-t-${index}`} />stdio（本地命令）</label>
              <label className="flex items-center gap-1.5 text-caption"><input type="radio" checked={server.transport === 'http'} onChange={() => updateMcp(index, { transport: 'http' })} name={`mcp-t-${index}`} />HTTP（远程）</label>
              <label className="ml-auto flex h-8 items-center gap-2 text-caption"><input type="checkbox" checked={server.enabled} onChange={event => updateMcp(index, { enabled: event.target.checked })} />启用</label>
              <Button variant="outline" size="xs" onClick={() => testMcp(index)} loading={mcpBusy === `test-${index}`}><Wrench />测试</Button>
              <Button variant="destructive-ghost" size="xs" onClick={() => setMcpDraft(mcpServers.filter((_, i) => i !== index))}><Trash2 />删除</Button>
            </div>
            {server.transport === 'stdio' ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="命令" htmlFor={`mcp-c-${index}`} description="例如 npx、node、python。">
                  <Input id={`mcp-c-${index}`} className="font-mono text-caption" value={server.command ?? ''} placeholder="npx" spellCheck={false} onChange={event => updateMcp(index, { command: event.target.value })} />
                </Field>
                <Field label="参数（空格分隔）" htmlFor={`mcp-a-${index}`} description="例如 -y @modelcontextprotocol/server-filesystem /tmp">
                  <Input id={`mcp-a-${index}`} className="font-mono text-caption" value={(server.args ?? []).join(' ')} placeholder="-y @modelcontextprotocol/server-filesystem …" spellCheck={false} onChange={event => updateMcp(index, { args: event.target.value.split(' ').filter(Boolean) })} />
                </Field>
              </div>
            ) : (
              <div className="grid gap-3">
                <Field label="URL" htmlFor={`mcp-u-${index}`} description="Streamable HTTP 端点（https://…/mcp）。">
                  <Input id={`mcp-u-${index}`} className="font-mono text-caption" value={server.url ?? ''} placeholder="https://mcp.example.com/mcp" spellCheck={false} onChange={event => updateMcp(index, { url: event.target.value })} />
                </Field>
                <Field label="网关密钥" htmlFor={`mcp-k-${index}`}
                  description={server.apiKeySet ? `已保存（${server.apiKeyHint}）。留空表示不修改；填写新值即覆盖。请求以 Authorization: Bearer <密钥> 头发送。` : '非空时请求以 Authorization: Bearer <密钥> 头发送。'}>
                  <SecretInput id={`mcp-k-${index}`} value={server.apiKey ?? ''} placeholder={server.apiKeySet ? '留空保持不变' : '网关密钥（可选）'} onChange={event => updateMcp(index, { apiKey: event.target.value })} />
                </Field>
              </div>
            )}
            {status && <div className="flex flex-wrap items-center gap-2 text-caption">
              <Badge tone={status.connected ? 'success' : 'destructive'}>{status.connected ? '已连接' : '未连接'}</Badge>
              {status.connected && <span className="text-muted-foreground">{status.tools.length} 个工具：{status.tools.map(t => t.name).join(', ') || '（无）'}</span>}
              {status.error && <span className="text-destructive-text">{status.error}</span>}
            </div>}
          </div>;
        })}
        <div className="flex flex-wrap items-center gap-3 border-t pt-4">
          <Button onClick={() => save()} loading={busy === 'save'} disabled={!valid || !mcpDirty}>保存 MCP 配置</Button>
          {mcpDirty
            ? <span className="flex items-center gap-1.5 text-caption text-muted-foreground"><RefreshCw className="size-3.5" />有改动未保存，保存后自动重连。</span>
            : <span className="text-caption text-muted-foreground">改动后点左边按钮保存（与上方「保存」等价，都会一起写入 AI 设置）。</span>}
        </div>
      </CardContent>
    </Card>

    <Card>
      <CardHeader><div className="grid gap-0.5"><CardTitle><ShieldCheck className="size-4 text-muted-foreground" aria-hidden />Key 的保管方式</CardTitle></div></CardHeader>
      <CardContent className="grid gap-1.5 text-caption text-muted-foreground">
        <p>API Key 只写入本机的 <span className="font-mono">data/bot/ai.json</span>（权限仅限当前用户，已被 .gitignore 忽略），页面和接口只会显示「已保存」和末 4 位。</p>
        <p>请求只发往你填写的 Base URL，不跟随重定向；非本机、非内网地址必须使用 https://。更换服务器地址时需要重新填写 Key，旧 Key 不会被发给新地址。</p>
        <p>接口返回的错误信息会先擦除 Key 再显示。控制台访问仍然需要启动时生成的访问密钥。</p>
      </CardContent>
    </Card>

    <AdSettingsCard />

    <ConfirmDialog open={confirmClear} onOpenChange={setConfirmClear} title="清除已保存的 API Key？" description="清除后所有 Bot 都无法调用 AI，直到重新填写。" confirmLabel="清除" destructive
      onConfirm={() => { void save({ clearApiKey: true }); }} />
  </Page>;
}
