// 「脚本」面板：直接编辑 bots/ 下的 Sigil 脚本，支持上传本地 .sig / .sigh、下载头文件、重启运行时。
import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileCode, FileUp, RefreshCw, Save, Terminal } from 'lucide-react';
import { request } from '../../lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Select } from '../ui/select';
import { Skeleton } from '../ui/misc';
import { toast } from '../ui/toast';
import { cn } from '../../lib/utils';
import { Blocks, Webhook } from 'lucide-react';
import type { Bot } from '../../lib/bot';
import { useQuery, useQueryClient } from '@tanstack/react-query';

interface ScriptItem { name: string; kind: 'script' | 'header'; size: number; updatedAt: string }
interface ScriptFile { name: string; kind: 'script' | 'header'; content: string }
interface ListResult { scripts: ScriptItem[]; dir?: string }

const HEADER_NAME = 'bot.sigh'; // 宿主约定：脚本 include 'bot.sigh'，名字固定

/** 宿主实际提供的外部接口（与 src/bot/sigil.mjs 保持一致），生成头文件模板用 */
const HOST_EXPORTS = `// ${'{name}'} 的外部接口声明
// OpenQQ 宿主提供；脚本里用 include 'bot.sigh' 引入。
// 命名空间必须是 #bot（宿主按这个名字识别外部来源）。

#bot

// 触发器：宿主投递的事件，脚本里用 when @get_message 接收
~@get_message(text: str, nick: str, qq: num, msgId: str, isGroup: bool, groupId: num, atSelf: bool);

// 导出：脚本里直接调用
@ai(content: str, remember: bool) -> str;
@memory.set(key: str, value: str) -> null;
@memory.get(key: str) -> str;
@memory.forget(key: str) -> null;
@memory.clear() -> null;
@chat.save(messageId: str) -> null;
/// 把一轮干净的问答写进会话记忆（agent 循环结束时用它）
@chat.record(userText: str, replyText: str) -> null;
@chat.remove(messageId: str) -> bool;
@chat.summary() -> str;
/// 在沙盒里执行一条命令（需在设置页开启沙盒），返回 stdout
/// 写一条 Bot 运行日志（level: info/warn/error，Bot 页可见）
@log(level: str, message: str) -> null;
/// 调用一个 MCP 工具（AI 接入页配置的服务器），返回文本结果
@mcp(tool: str, argsJson: str) -> str;
@exec(command: str, timeoutSec: num) -> str;
@send(target: str, kind: str, text: str, quote: bool, quoteId: str, at: bool, atUser: str) -> null;`;

/** 积木/脚本模式切换：放在「程序」面板头部，一键切换并联动运行时 */
export function ModeSwitch({ bot }: { bot: Bot }) {
	const qc = useQueryClient();
	const [busy, setBusy] = useState(false);
	// 自己拉一份 bot：切换后 invalidate 的缓存会实时灌进来，避免外层 props 滞后
	const live = useQuery({ queryKey: ['bot', bot.id], queryFn: async () => (await request<{ bot: Bot }>(`/api/bot/bots/${bot.id}`)).bot });
	const isScript = (live.data?.mode ?? bot.mode) === 'script';
	const target = isScript ? 'blocks' : 'script';
	const switchMode = async () => {
		if (bot.enabled && !window.confirm(isScript
			? '切换到积木模式后，Sigil 脚本将停止运行（数据保留），由积木程序接管。继续？'
			: '切换到脚本模式后，这个 Bot 的积木程序将不再响应消息（数据保留），由 Sigil 脚本接管。继续？')) return;
		setBusy(true);
		try {
			await request(`/api/bot/bots/${bot.id}/mode`, { mode: target });
			await qc.invalidateQueries({ queryKey: ['bot', bot.id] });
			toast.success(isScript ? '已切换到积木模式' : '已切换到脚本模式', '启用状态下运行时已联动');
		} catch (error) {
			toast.error('切换失败', (error as Error).message);
		} finally {
			setBusy(false);
		}
	};
	// 语义：当前模式的按钮 = 高亮 + 禁用（点了没意义）；另一个 = 可点（点了切换过去）
	return <span className="ml-2 inline-flex overflow-hidden rounded-md border">
		<button type="button" disabled={busy || !isScript}
			className={cn('inline-flex items-center gap-1 px-2 py-0.5 text-xs', !isScript ? 'bg-primary text-primary-foreground' : 'hover:bg-muted')}
			onClick={switchMode}><Blocks className="size-3" />积木</button>
		<button type="button" disabled={busy || isScript}
			className={cn('inline-flex items-center gap-1 px-2 py-0.5 text-xs', isScript ? 'bg-primary text-primary-foreground' : 'hover:bg-muted')}
			onClick={switchMode}><Webhook className="size-3" />脚本</button>
	</span>;
}

export function ScriptPanel({ botId, bot }: { botId: string; bot?: Bot }) {
	const [items, setItems] = useState<ScriptItem[] | null>(null);
	const [dir, setDir] = useState<string>('');
	const [current, setCurrent] = useState<string>('');
	const [content, setContent] = useState('');
	const [original, setOriginal] = useState('');
	const [busy, setBusy] = useState(false);
	const [runtime, setRuntime] = useState<{ running?: boolean; script?: string }>({});
	const fileInput = useRef<HTMLInputElement>(null);

	const dirty = content !== original;

	async function loadList(select?: string) {
		try {
			const result = await request<ListResult>(`/api/bot/bots/${botId}/scripts`);
			setItems(result.scripts);
			setDir(result.dir ?? '');
			const first = select ?? result.scripts.find(item => item.kind === 'script')?.name ?? result.scripts[0]?.name ?? '';
			if (first) await loadScript(first);
		} catch (error) {
			toast.error('读取脚本失败', (error as Error).message);
			setItems([]);
		}
	}
	async function loadScript(name: string) {
		if (!name) { setCurrent(''); setContent(''); setOriginal(''); return; }
		try {
			const file = await request<ScriptFile>(`/api/bot/bots/${botId}/script?name=${encodeURIComponent(name)}`);
			setCurrent(file.name);
			setContent(file.content);
			setOriginal(file.content);
		} catch (error) { toast.error('打开脚本失败', (error as Error).message); }
	}
	async function loadStatus() {
		try { setRuntime(await request<{ running?: boolean; script?: string; events?: number }>(`/api/bot/bots/${botId}/script/status`)); }
		catch { /* 状态接口不可用时保持默认 */ }
	}
	useEffect(() => { void loadList(); void loadStatus(); }, []);

	async function save() {
		if (!current) return;
		setBusy(true);
		try {
			const file = await request<ScriptFile>(`/api/bot/bots/${botId}/script`, { name: current, content });
			setOriginal(file.content);
			toast.success('已保存', '点「重启运行时」让新脚本生效');
		} catch (error) { toast.error('保存失败', (error as Error).message); }
		finally { setBusy(false); }
	}
	async function restart() {
		setBusy(true);
		try {
			const result = await request<{ running?: boolean; script?: string; message?: string }>(`/api/bot/bots/${botId}/script/restart`, {});
			setRuntime(result);
			await loadStatus();
			if (result.running) toast.success('运行时已重启', result.script ?? '');
			else toast.error('未能启动', result.message ?? '检查配置里的 sigil 段');
		} catch (error) { toast.error('重启失败', (error as Error).message); }
		finally { setBusy(false); }
	}
	function upload(file: File) {
		const name = file.name;
		if (!/\.(sig|sigh)$/i.test(name)) { toast.error('只支持 .sig / .sigh', name); return; }
		const reader = new FileReader();
		reader.onload = async () => {
			const text = String(reader.result ?? '');
			const target = items?.some(item => item.name === name) ? name : name;
			setCurrent(target);
			setContent(text);
			setOriginal(text);
			try {
				await request<ScriptFile>(`/api/bot/bots/${botId}/script`, { name: target, content: text });
				await loadList(target);
				toast.success('已上传', `${target} → ${dir || 'bots/'}`);
			} catch (error) { toast.error('上传失败', (error as Error).message); }
		};
		reader.readAsText(file, 'utf8');
	}
	async function downloadHeader() {
		const name = HEADER_NAME;
		try {
			const file = await request<ScriptFile>(`/api/bot/bots/${botId}/script?name=${encodeURIComponent(name)}`);
			const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
			const url = URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.href = url; link.download = file.name; link.click();
			URL.revokeObjectURL(url);
		} catch (error) {
			// 头文件还不存在时按宿主真实接口生成模板（与 src/bot/sigil.mjs 一致）
			const template = HOST_EXPORTS.replace('{name}', current.replace(/\.sig$/, ''));
			const blob = new Blob([template], { type: 'text/plain;charset=utf-8' });
			const url = URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.href = url; link.download = name; link.click();
			URL.revokeObjectURL(url);
			toast.info('已生成头文件模板', 'bot.sigh，按宿主当前提供的外部接口生成，可在编辑器里删减');
			void error;
		}
	}

	const options = useMemo(() => (items ?? []).map(item => ({ value: item.name, label: item.name, description: item.kind === 'header' ? '头文件' : '脚本' })), [items]);

	if (!items) return <Skeleton className="h-[560px] rounded-xl" />;

	return <div className="grid gap-4">
		<Card>
			<CardHeader>
				<div className="grid gap-0.5">
					<CardTitle className="flex items-center gap-2 whitespace-nowrap">
						<FileCode className="size-4 shrink-0" />Sigil 脚本
						{bot && <ModeSwitch bot={bot} />}
					</CardTitle>
					<CardDescription>
							这里是这个 Bot 自己的脚本，保存后点「重启运行时」生效。脚本调用 @ai 和记忆时，用的就是这个 Bot 的人设、记忆与 AI 设置。
					</CardDescription>
				</div>
			</CardHeader>
			<CardContent className="grid gap-3">
				<div className="flex flex-wrap items-center gap-2">
					<Select className="w-64" aria-label="选择脚本" value={current} onValueChange={name => { if (dirty && !window.confirm('有未保存的修改，确定切换？')) return; void loadScript(name); }} options={options} placeholder="选择脚本" />
					<Badge tone={runtime.running ? 'success' : 'neutral'}>{runtime.running ? '运行时在跑' : '运行时未启动'}</Badge>
					<div className="ml-auto flex flex-wrap items-center gap-2">
						<Button variant="outline" size="sm" onClick={() => fileInput.current?.click()}><FileUp />上传</Button>
						<Button variant="outline" size="sm" onClick={downloadHeader} disabled={!current}><Download />下载头文件</Button>
						<Button variant="outline" size="sm" onClick={restart} disabled={busy}><RefreshCw />重启运行时</Button>
						<Button size="sm" onClick={save} disabled={!current || busy || !dirty}><Save />保存</Button>
					</div>
				</div>
				<input ref={fileInput} type="file" accept=".sig,.sigh" className="hidden" onChange={event => { const file = event.target.files?.[0]; if (file) upload(file); event.target.value = ''; }} />
				<textarea
					className="min-h-[520px] w-full resize-y rounded-lg bg-muted/40 p-4 font-mono text-sm leading-6 outline-none ring-1 ring-inset ring-border/60 focus:ring-2 focus:ring-primary/40"
					spellCheck={false}
					value={content}
					onChange={event => setContent(event.target.value)}
					placeholder="when @message(chat, text, who, nick) {&#10;    @send(chat, f'pong {nick}');&#10;};"
				/>
				<div className="flex items-center gap-2 text-caption text-muted-foreground">
					<Terminal className="size-3.5" />
					{dirty ? '有未保存的修改' : '已保存'} · {content.length} 字符
					{current.endsWith('.sigh') ? ' · 头文件只声明导出，不参与运行' : ''}
				</div>
			</CardContent>
		</Card>
	</div>;
}
