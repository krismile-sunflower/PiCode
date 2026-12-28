import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ExtensionUiRequest, RenderedMessage, TimelineItem, ToolExecution, Usage } from '../lib/types';
import { isPermissionRequest, permissionRequestDetails } from '../lib/extension-ui';
import { assessPermissionRisk } from '../lib/permission-risk';
import { basename, formatTokens, totalContextTokens } from '../lib/utils';
import {
  applyToolOutcome,
  formatDuration,
  isSubagentTool,
  parseSubagentRun,
  subagentModeLabel,
  subagentStatusLabel,
  type SubagentChild,
} from '../lib/subagents';
import {
  ArrowDown,
  ArrowUpRight,
  BookOpen,
  Brain,
  Bug,
  Check,
  ChevronRight,
  CircleAlert,
  Copy,
  Eye,
  FileCheck2,
  FileDiff,
  FileText,
  GitBranch,
  KeyRound,
  ListTodo,
  Pencil,
  PenLine,
  Plug,
  RotateCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Table2,
  Telescope,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
import { confirmDialog } from './ConfirmDialog';
import { CopyMessageButton, Markdown } from './Markdown';

function usageText(usage?: Usage): string {
  if (!usage) return '';
  const input = usage.input || 0;
  const output = usage.output || 0;
  const cacheRead = usage.cacheRead || 0;
  const cacheWrite = usage.cacheWrite || 0;
  const total = totalContextTokens(usage);
  const parts = [
    `输入 ${formatTokens(input)}`,
    `输出 ${formatTokens(output)}`,
    ...(cacheRead ? [`缓存读取 ${formatTokens(cacheRead)}`] : []),
    ...(cacheWrite ? [`缓存写入 ${formatTokens(cacheWrite)}`] : []),
    `总计 ${formatTokens(total)}`,
  ];
  return `${usage.cost?.total ? `$${usage.cost.total.toFixed(4)} · ` : ''}${parts.join(' / ')}`;
}

function ThinkingBlock({ content, streaming }: { content: string; streaming?: boolean }) {
  const [expanded, setExpanded] = useState(Boolean(streaming));
  if (!content) return null;
  const previewLine = useMemo(() => {
    const lines = content
      .split(/\r\n?|\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    return lines[lines.length - 1] || '';
  }, [content]);

  return (
    <div className={`thinking-block w-full max-w-full my-1.5 overflow-visible text-[12px]${streaming ? ' streaming-thinking' : ''}`}>
      <button
        type="button"
        className="group/think inline-flex max-w-full min-h-[26px] items-center gap-1.5 rounded-[7px] border border-transparent bg-transparent px-1.5 py-0.5 text-thinking-accent-text cursor-pointer select-none transition-[color,background-color] duration-[var(--duration-fast)] hover:bg-glass-hover hover:text-primary"
        onClick={() => setExpanded((value) => !value)}
      >
        <ChevronRight size={11} className={`flex-none text-ghost transition-transform duration-[var(--duration-fast)] ease-[var(--ease)]${expanded ? ' rotate-90' : ''}`} aria-hidden="true" />
        <Brain size={12} className="flex-none text-thinking-accent" aria-hidden="true" />
        <span className="flex-none text-[12px] font-medium">思考过程</span>
        {streaming ? (
          <span className="h-1.5 w-1.5 flex-none rounded-full bg-thinking-accent animate-[workbenchPulse_1.4s_ease-in-out_infinite]" aria-hidden="true" />
        ) : null}
        {!expanded && previewLine ? (
          <span className="min-w-0 truncate font-mono text-[11px] font-normal text-dim">
            · {previewLine}
          </span>
        ) : null}
      </button>
      <div className={`${expanded ? 'block' : 'hidden'} mt-1 mb-1.5 ml-2 max-w-full border-l border-l-[color-mix(in_srgb,var(--thinking-accent)_38%,var(--border))] py-1 pl-3.5 pr-1 text-[12px] leading-[1.65] font-mono text-dim whitespace-pre-wrap`}>{content}</div>
    </div>
  );
}

function Welcome({
  isGitRepo = true,
  noFolder = false,
  modelLabel = '',
  hasConfiguredAuth = true,
  mcpToolCount = 0,
}: {
  isGitRepo?: boolean;
  noFolder?: boolean;
  modelLabel?: string;
  hasConfiguredAuth?: boolean;
  mcpToolCount?: number;
}) {
  const isCodingMode = isGitRepo && !noFolder;
  const starters = isCodingMode
    ? [
        {
          id: 'explore',
          title: '理解项目结构',
          description: '快速梳理模块分工、技术栈与启动脚本。',
          prompt: '帮我快速了解这个项目的结构、技术栈和运行方式。',
          icon: Telescope,
          iconTone: 'bg-muted text-tool-accent-text',
        },
        {
          id: 'plan',
          title: '规划一次改动',
          description: '先划定影响范围与验证方案，再拆解实施步骤。',
          prompt: '我想实现一个功能，请先分析影响范围并给出计划。',
          icon: ListTodo,
          iconTone: 'bg-muted text-accent-text',
        },
        {
          id: 'debug',
          title: '排查定位问题',
          description: '顺着报错栈或异常现象定位根因并提出修复。',
          prompt: '我遇到了一个问题，请帮助我定位原因并提出修复方案。',
          icon: Bug,
          iconTone: 'bg-muted text-warning',
        },
        {
          id: 'review',
          title: '审阅变更与测试',
          description: '检查未提交改动、潜在边界问题与补全测试。',
          prompt: '请检查当前工作区的未提交改动，指出潜在风险并运行相关测试验证。',
          icon: FileCheck2,
          iconTone: 'bg-muted text-success',
        },
      ]
    : [
        {
          id: 'docs',
          title: '文档整理与汇报',
          description: '把零散纪要或文件提炼成结构清晰的 Markdown 文档。',
          prompt: '请帮我把当前工作区或我提供的材料整理成一份结构清晰的 Markdown 总结汇报。',
          icon: BookOpen,
          iconTone: 'bg-muted text-tool-accent-text',
        },
        {
          id: 'research',
          title: '深度资料调研',
          description: '拆解核心问题、横评对比方案并生成调研备忘录。',
          prompt: '我想针对一个主题进行系统性调研，请先拆解关键问题和检索方向。',
          icon: Telescope,
          iconTone: 'bg-muted text-accent-text',
        },
        {
          id: 'data',
          title: '数据与表格分析',
          description: '解析 CSV / JSON / 日志，提炼关键指标与异常项。',
          prompt: '请分析工作区中的数据文件或我粘贴的数据，提炼关键指标、异常项与建议。',
          icon: Table2,
          iconTone: 'bg-muted text-warning',
        },
        {
          id: 'workflow',
          title: '流程方案与清单',
          description: '设计可执行的工作流步骤、SOP 规范或检查清单。',
          prompt: '请帮我设计一套可落地的执行流程与检查清单，先确认目标与约束条件。',
          icon: ListTodo,
          iconTone: 'bg-muted text-success',
        },
      ];

  const prefillComposer = (prompt: string) => {
    window.dispatchEvent(new CustomEvent('pi-studio:prefill-composer', { detail: { prompt } }));
  };

  return (
    <section className="relative grid min-h-0 flex-1 place-items-center overflow-auto bg-[image:var(--canvas-aura)] px-6 py-10" aria-label="开始新会话">
      <div className="relative z-[1] w-[min(100%,var(--composer-max-width))]">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel px-2.5 py-1 text-[12px] font-medium text-secondary [box-shadow:var(--shadow-inset)]">
            <Sparkles size={12} className="flex-none text-accent-text" aria-hidden="true" />
            <span>{isCodingMode ? 'Coding Workbench' : 'AI Agent Work'}</span>
          </span>
          {modelLabel ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-muted px-2.5 py-1 font-mono text-[11px] text-dim">
              <span>{modelLabel}</span>
            </span>
          ) : !hasConfiguredAuth ? (
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-full border border-accent bg-accent-subtle px-2.5 py-1 text-[12px] font-medium text-accent-text cursor-pointer transition-colors hover:bg-glass-active"
              onClick={() => window.dispatchEvent(new CustomEvent('pi-studio:open-login-picker'))}
            >
              <KeyRound size={11} />
              <span>登录 AI 账号以开始</span>
            </button>
          ) : null}
          {mcpToolCount > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-muted px-2.5 py-1 text-[11px] text-dim">
              <Plug size={11} className="text-success" />
              <span className="font-mono tabular-nums">{mcpToolCount} MCP 工具</span>
            </span>
          ) : null}
        </div>
        <h1 className="m-0 bg-[image:var(--hero-title-gradient)] bg-clip-text text-left text-[30px] font-semibold tracking-[-0.02em] leading-[1.24] text-transparent max-compact:text-[24px]">把想法变成下一步行动。</h1>
        <p className="mt-2.5 max-w-[600px] text-left text-[14px] leading-[1.65] text-secondary">
          {isCodingMode
            ? '阅读代码、规划步骤、修改文件与运行校验都在当前工作区闭环完成，重要改动交由你确认。'
            : '用对话协同资料调研、长文撰写、数据表格分析、MCP 工具联动与本地命令行任务。'}
        </p>
        <div className="mt-7 grid grid-cols-2 gap-2.5 max-narrow:grid-cols-1" aria-label="常用起点">
          {starters.map((starter) => (
            <button
              className="group relative flex items-start gap-3.5 rounded-[12px] border border-line bg-panel px-4 py-3.5 text-left [box-shadow:var(--shadow-inset),var(--shadow-sm)] cursor-pointer transition-[border-color,background-color,transform] duration-[var(--duration-fast)] hover:border-line-hover hover:bg-elevated active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              key={starter.id}
              type="button"
              title={starter.description}
              onClick={() => prefillComposer(starter.prompt)}
            >
              <span className={`mt-0.5 grid h-8 w-8 flex-none place-items-center rounded-[8px] border border-line transition-transform duration-[var(--duration-fast)] group-hover:scale-105 ${starter.iconTone}`} aria-hidden="true">
                <starter.icon size={15} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex items-center justify-between gap-2">
                  <strong className="text-[13px] font-medium leading-[1.35] text-primary">{starter.title}</strong>
                  <ArrowUpRight size={13} className="flex-none text-dim opacity-0 transition-[opacity,transform] duration-[var(--duration-fast)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" aria-hidden="true" />
                </span>
                <span className="text-[12px] leading-[1.5] text-dim transition-colors duration-[var(--duration-fast)] group-hover:text-secondary">{starter.description}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="mt-5 flex items-center justify-between text-[12px] text-dim max-compact:flex-col max-compact:items-start max-compact:gap-1.5">
          <span>输入 <kbd>/</kbd> 调用技能与模板，输入 <kbd>@</kbd> 引用工作区文件</span>
          <button
            className="inline-flex items-center gap-1.5 border-0 bg-transparent text-inherit [font:inherit] cursor-pointer transition-colors duration-[var(--duration-fast)] hover:text-primary"
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('pi-studio:show-shortcuts'))}
          >
            <kbd>Ctrl+/</kbd> 全部快捷键
          </button>
        </div>
      </div>
    </section>
  );
}

function ErrorMessage({ message, onDelete }: { message: RenderedMessage; onDelete?(entryId: string): Promise<boolean> }) {
  const [deleting, setDeleting] = useState(false);
  const canDelete = Boolean(onDelete && message.history && message.sessionEntryId);
  return (
    <div className="group relative mb-0.5 flex w-full max-w-full min-w-0 shrink-0 flex-col items-start">
      <div className="grid w-[min(100%,720px)] grid-cols-[24px_minmax(0,1fr)] gap-[9px] rounded-[8px] border border-[color-mix(in_srgb,var(--error)_34%,var(--border))] bg-[color-mix(in_srgb,var(--error)_7%,var(--bg-panel))] px-[11px] py-2.5 text-secondary" role="alert">
        <span className="grid h-[22px] w-[22px] place-items-center rounded-[6px] bg-[color-mix(in_srgb,var(--error)_14%,transparent)] text-error" aria-hidden="true"><CircleAlert size={14} /></span>
        <div className="min-w-0">
          <strong className="block text-[12px] font-medium text-error">操作失败</strong>
          <p className="mt-0.5 mb-0 text-[12px] leading-[1.55] text-secondary">{message.content}</p>
        </div>
      </div>
      {canDelete ? (
        <div className="mt-px inline-flex items-center gap-0.5 self-start opacity-0 pointer-events-none transition-opacity duration-[var(--duration-fast)] group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto">
          <button className="inline-flex h-[22px] w-6 items-center justify-center rounded-[6px] border-0 bg-transparent text-dim cursor-pointer transition-[color,background-color] duration-[var(--duration-fast)] hover:bg-[color-mix(in_srgb,var(--error)_10%,transparent)] hover:text-error disabled:opacity-[0.35] disabled:cursor-wait" type="button" aria-label="删除这条消息" title="删除这条消息" disabled={deleting} onClick={async () => {
            if (!message.sessionEntryId) return;
                const confirmed = await confirmDialog({ title: '删除这条消息？', message: '删除后会同步修改会话上下文。' });
                if (!confirmed) return;
            setDeleting(true);
            await onDelete?.(message.sessionEntryId);
            setDeleting(false);
          }}><Trash2 size={12} /></button>
        </div>
      ) : null}
    </div>
  );
}

function MessageItem({
  message,
  editable,
  regenerable,
  turnStart,
  isGitRepo,
  noFolder,
  modelLabel,
  hasConfiguredAuth,
  mcpToolCount,
  turnArtifacts,
  onOpenChanges,
  onDelete,
  onEdit,
  onFork,
  onRegenerate,
  onElementRef,
}: {
  message: RenderedMessage;
  regenerable?: boolean;
  /** First message of a new user turn: gets the turn's top spacing. */
  turnStart?: boolean;
  isGitRepo?: boolean;
  noFolder?: boolean;
  modelLabel?: string;
  hasConfiguredAuth?: boolean;
  mcpToolCount?: number;
  turnArtifacts?: string[];
  /** Set on the closing message of a turn that changed files. */
  onOpenChanges?(): void;
  onRegenerate?(): void;
  onFork?(entryId: string): void;
  editable?: boolean;
  onDelete?(entryId: string): Promise<boolean>;
  onEdit?(message: RenderedMessage): void;
  onElementRef?(element: HTMLDivElement | null): void;
}) {
  const [deleting, setDeleting] = useState(false);
  if (message.welcome) {
    return (
      <Welcome
        isGitRepo={isGitRepo}
        noFolder={noFolder}
        modelLabel={modelLabel}
        hasConfiguredAuth={hasConfiguredAuth}
        mcpToolCount={mcpToolCount}
      />
    );
  }
  if (message.role === 'error') return <ErrorMessage message={message} onDelete={onDelete} />;
  if (message.role === 'system') return <div className="system-message">{message.content}</div>;

  const hasUsage = Boolean(usageText(message.usage));
  const canDelete = Boolean(onDelete && message.history && message.sessionEntryId && !message.streaming);
  const canEdit = Boolean(editable && onEdit && message.history && message.sessionEntryId && !message.streaming);
  // Regeneration replays the previous user turn, so it only makes sense on the
  // assistant reply that is already the end of the transcript.
  const canRegenerate = Boolean(regenerable && message.role === 'assistant' && message.history && !message.streaming);
  const canFork = Boolean(onFork && message.history && message.sessionEntryId && !message.streaming);
  const canCopy = Boolean(
    !message.streaming &&
    message.content &&
    (message.role === 'assistant' || message.role === 'user'),
  );
  const hasArtifacts = Boolean(
    message.role === 'assistant' && !message.streaming && ((turnArtifacts && turnArtifacts.length > 0) || onOpenChanges),
  );
  const hasFooterActions = canCopy || canDelete || canEdit || canRegenerate || canFork;

  return (
    <div
      ref={onElementRef}
      data-role={message.role}
      data-message-id={message.id}
      className={`group relative mb-0.5 flex w-full max-w-full min-w-0 shrink-0 flex-col items-start self-start${
        turnStart ? ' mt-6 border-t border-divider pt-5 max-compact:mt-4 max-compact:pt-3.5' : ''
      }${message.history ? '' : ' animate-[messageEnter_var(--duration-fast)_var(--ease)]'}`}
    >
      <div
        className={`message-content max-w-full min-w-0 text-[14px] leading-[1.75] text-primary [overflow-wrap:anywhere] break-words${
          message.role === 'user'
            ? ' w-full rounded-[12px] border border-user-bubble-border bg-user-bubble px-4 py-3 font-normal whitespace-pre-wrap text-user-bubble-text [box-shadow:var(--shadow-inset)]'
            : ' w-full max-w-none pr-1'
        }${message.streaming ? ' streaming' : ''}`}
      >
        {message.role === 'assistant' && message.thinking ? (
          <ThinkingBlock content={message.thinking} streaming={message.streaming} />
        ) : null}
        {message.images?.length ? (
          <div className="mb-1.5 flex flex-wrap gap-1.5">
            {message.images.map((image, index) => (
              <img
                key={`${message.id}-image-${index}`}
                className="max-h-[200px] max-w-[240px] rounded-[8px] border border-line object-cover cursor-pointer transition-transform duration-[var(--duration-fast)] ease-[var(--ease)] hover:scale-[1.015] max-compact:max-w-[min(220px,72vw)]"
                src={`data:${image.mimeType};base64,${image.data}`}
                alt={`附件 ${index + 1}`}
              />
            ))}
          </div>
        ) : null}
        {message.role === 'assistant' ? (
          <Markdown>{message.content}</Markdown>
        ) : (
          <span className={message.streaming ? 'streaming-text' : undefined}>{message.content}</span>
        )}
      </div>
      {hasArtifacts ? (
        <div
          className="mt-2.5 flex w-full flex-wrap items-center gap-1.5 rounded-[10px] border border-line bg-panel px-2.5 py-2 [box-shadow:var(--shadow-inset)]"
          aria-label="本轮变更文件"
        >
          <span className="mr-0.5 text-[11px] font-medium text-dim">本轮产物</span>
          {turnArtifacts?.map((artifactPath) => (
            <button
              key={artifactPath}
              type="button"
              title={`预览 ${artifactPath}`}
              className="inline-flex h-6 items-center gap-1 rounded-[6px] border border-line bg-muted px-2 font-mono text-[11px] text-secondary cursor-pointer transition-colors duration-[var(--duration-fast)] hover:border-line-hover hover:text-primary"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent('pi-studio:open-file-preview', { detail: { path: artifactPath } }),
                )
              }
            >
              <FileText size={11} className="text-accent-text flex-none" />
              <span className="max-w-[180px] truncate">{basename(artifactPath) || artifactPath}</span>
            </button>
          ))}
          {onOpenChanges ? (
            <button
              className="ml-auto inline-flex h-6 items-center gap-1 rounded-[6px] border border-line bg-elevated px-2 text-[11px] font-medium text-primary cursor-pointer transition-[color,background-color,border-color] duration-[var(--duration-fast)] hover:border-line-hover hover:bg-glass-hover"
              type="button"
              onClick={onOpenChanges}
              title="打开变更审阅，只看这一轮改动"
            >
              <FileDiff size={11} aria-hidden="true" />
              <span>审阅本轮改动</span>
            </button>
          ) : null}
        </div>
      ) : null}
      {hasFooterActions || hasUsage ? (
        <div className="mt-1.5 flex w-full flex-wrap items-center justify-between gap-2">
          {hasFooterActions ? (
            <div
              className={`inline-flex items-center gap-1 transition-opacity duration-[var(--duration-fast)] group-hover:opacity-100 group-focus-within:opacity-100 ${
                message.role === 'assistant' && (canRegenerate || onOpenChanges)
                  ? 'opacity-70 pointer-events-auto group-hover:pointer-events-auto'
                  : 'opacity-0 pointer-events-none group-hover:pointer-events-auto max-compact:opacity-70 max-compact:pointer-events-auto!'
              }`}
            >
              {canCopy ? <CopyMessageButton text={message.content} /> : null}
              {canFork ? (
                <button
                  className="inline-flex h-[22px] w-6 items-center justify-center rounded-[6px] border-0 bg-transparent text-dim cursor-pointer transition-[color,background-color] duration-[var(--duration-fast)] hover:bg-glass-hover hover:text-primary"
                  type="button"
                  aria-label="从这条消息分支出新会话"
                  title="从这里分支：复制到此为止的对话为新会话"
                  onClick={() => message.sessionEntryId && onFork?.(message.sessionEntryId)}
                >
                  <GitBranch size={12} />
                </button>
              ) : null}
              {canRegenerate ? (
                <button
                  className="inline-flex h-[22px] w-6 items-center justify-center rounded-[6px] border-0 bg-transparent text-dim cursor-pointer transition-[color,background-color] duration-[var(--duration-fast)] hover:bg-glass-hover hover:text-primary"
                  type="button"
                  aria-label="重新生成这条回复"
                  title="重新生成（会重放上一条用户消息）"
                  onClick={() => onRegenerate?.()}
                >
                  <RotateCw size={12} />
                </button>
              ) : null}
              {canEdit ? (
                <button className="inline-flex h-[22px] w-6 items-center justify-center rounded-[6px] border-0 bg-transparent text-dim cursor-pointer transition-[color,background-color] duration-[var(--duration-fast)] hover:bg-glass-hover hover:text-primary" type="button" aria-label="重新编辑这条消息" title="重新编辑并发送" onClick={() => onEdit?.(message)}>
                  <PenLine size={12} />
                </button>
              ) : null}
              {canDelete ? (
                <button
                  className="inline-flex h-[22px] w-6 items-center justify-center rounded-[6px] border-0 bg-transparent text-dim cursor-pointer transition-[color,background-color] duration-[var(--duration-fast)] hover:bg-[color-mix(in_srgb,var(--error)_10%,transparent)] hover:text-error disabled:opacity-[0.35] disabled:cursor-wait"
                  type="button"
                  aria-label="删除这条消息"
                  title="删除这条消息"
                  disabled={deleting}
                  onClick={async () => {
                    if (!message.sessionEntryId) return;
                    const confirmed = await confirmDialog({ title: '删除这条消息？', message: '删除后会同步修改会话上下文。' });
                    if (!confirmed) return;
                    setDeleting(true);
                    await onDelete?.(message.sessionEntryId);
                    setDeleting(false);
                  }}
                >
                  <Trash2 size={12} />
                </button>
              ) : null}
            </div>
          ) : <span />}
          {hasUsage ? (
            <span className="font-mono text-[11px] leading-[1.35] whitespace-nowrap text-dim tabular-nums">
              {usageText(message.usage)}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function argumentPreview(args: Record<string, unknown>): string {
  for (const key of ['path', 'command', 'query', 'url']) {
    const value = args[key];
    if (typeof value === 'string' && value) return value.slice(0, 80);
  }
  const first = Object.values(args).find((value) => typeof value === 'string' && value);
  return typeof first === 'string' ? first.slice(0, 60) : '';
}

function isTerminalToolName(name: string): boolean {
  return /(?:command|terminal|shell|powershell|bash|exec|run)/i.test(name);
}

function toolMetaFor(name: string) {
  if (isTerminalToolName(name)) return { icon: Terminal, tone: 'text-tool-accent' };
  if (/^(?:edit|write|write_file|patch|apply_patch|multiedit|notebookedit)/i.test(name)) return { icon: Pencil, tone: 'text-warning' };
  if (/(?:search|grep|glob|find|rg|ripgrep|list|ls)/i.test(name)) return { icon: Search, tone: 'text-thinking-accent' };
  if (/(?:read|view|cat|file|open)/i.test(name)) return { icon: FileText, tone: 'text-accent-text' };
  return { icon: Wrench, tone: 'text-dim' };
}

/**
 * One row in the message list. Consecutive tool calls between messages (and
 * sub-agent cards) are merged into a single collapsible group so a long run of
 * commands costs one row instead of one full card per command.
 */
type TimelineTrack =
  | { kind: 'message'; item: Extract<TimelineItem, { kind: 'message' }> }
  | { kind: 'tool'; item: Extract<TimelineItem, { kind: 'tool' }> }
  | { kind: 'tool-group'; items: Extract<TimelineItem, { kind: 'tool' }>[] };

function groupTimeline(timeline: readonly TimelineItem[]): TimelineTrack[] {
  const tracks: TimelineTrack[] = [];
  let run: Extract<TimelineItem, { kind: 'tool' }>[] = [];
  const flush = () => {
    if (run.length === 1) {
      tracks.push({ kind: 'tool', item: run[0]! });
    } else if (run.length > 1) {
      tracks.push({ kind: 'tool-group', items: run });
    }
    run = [];
  };
  for (const item of timeline) {
    if (item.kind === 'message' || isSubagentTool(item.tool.toolName)) {
      flush();
      if (item.kind === 'message') tracks.push({ kind: 'message', item });
      else tracks.push({ kind: 'tool', item });
    } else {
      run.push(item);
    }
  }
  flush();
  return tracks;
}

interface ToolGroupMetrics {
  total: number;
  busy: boolean;
  failed: number;
  allTerminal: boolean;
  summary: string[];
}

function toolGroupMetrics(items: readonly Extract<TimelineItem, { kind: 'tool' }>[]): ToolGroupMetrics {
  const tools = items.map((item) => item.tool);
  const counts = new Map<string, number>();
  for (const tool of tools) counts.set(tool.toolName, (counts.get(tool.toolName) || 0) + 1);
  return {
    total: tools.length,
    busy: tools.some((tool) => tool.status === 'pending' || tool.status === 'streaming'),
    // A failed command must never be silently buried, so the group stays open.
    failed: tools.filter((tool) => tool.status === 'error' || tool.isError).length,
    allTerminal: tools.every((tool) => isTerminalToolName(tool.toolName)),
    summary: [...counts.entries()]
      .sort((left, right) => right[1] - left[1])
      .slice(0, 3)
      .map(([name, count]) => `${name} ×${count}`),
  };
}

function SubagentChildRow({ child }: { child: SubagentChild }) {
  const [open, setOpen] = useState(false);
  const metrics = [
    child.model,
    child.toolCount ? `${child.toolCount} 次工具` : '',
    child.tokens ? `${formatTokens(child.tokens)} tokens` : '',
    formatDuration(child.durationMs),
  ].filter(Boolean);
  const details = child.output || child.error || child.recentTools.length > 0;

  return (
    <div className={`flex flex-col border-l-2 px-[11px] pt-[9px] pb-2.5 [&+&]:border-t [&+&]:border-line${child.status === 'running' ? ' border-l-accent' : child.status === 'completed' ? ' border-l-success' : child.status === 'failed' ? ' border-l-error' : child.status === 'detached' ? ' border-l-warning' : ' border-l-line'}`}>
      <div
        className={`flex items-center gap-[7px]${details ? ' cursor-pointer' : ''}`}
        role={details ? 'button' : undefined}
        tabIndex={details ? 0 : undefined}
        onClick={() => details && setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (!details) return;
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            setOpen((value) => !value);
          }
        }}
      >
        <span className={`h-1.5 w-1.5 flex-none rounded-full${child.status === 'running' ? ' bg-accent animate-[workbenchPulse_1.4s_ease-in-out_infinite]' : child.status === 'completed' ? ' bg-success' : child.status === 'failed' ? ' bg-error' : child.status === 'detached' ? ' bg-warning' : ' bg-ghost'}`} aria-hidden="true" />
        <span className="font-mono text-[12px] leading-[1.4] font-medium text-primary">{child.agent}</span>
        {child.phase ? <span className="rounded-full border border-line px-1.5 py-px text-[12px] text-dim">{child.phase}</span> : null}
        <span className="ml-auto flex-none text-[12px] text-dim">{subagentStatusLabel(child.status)}</span>
      </div>
      {child.task ? <div className="mt-1 overflow-hidden text-[12px] leading-[1.55] text-secondary line-clamp-2">{child.task}</div> : null}
      {child.status === 'running' && child.currentTool ? (
        <div className="mt-[5px] flex items-center gap-1.5 font-mono text-[12px] leading-[1.5] text-accent-text">
          <span className="h-[5px] w-[5px] flex-none rounded-full bg-accent animate-[workbenchPulse_1.4s_ease-in-out_infinite]" aria-hidden="true" />
          {child.currentTool}
          {child.currentToolArgs ? <em className="min-w-0 overflow-hidden text-dim not-italic text-ellipsis whitespace-nowrap">{child.currentToolArgs}</em> : null}
        </div>
      ) : null}
      {metrics.length ? <div className="mt-[5px] text-[12px] text-dim">{metrics.join(' · ')}</div> : null}
      {child.error ? <div className="mt-[5px] text-[12px] leading-[1.5] text-error break-words">{child.error}</div> : null}
      {open ? (
        <div className="mt-2 border-t border-line pt-2">
          {child.recentTools.length ? (
            <ul className="mb-[7px] m-0 list-disc pl-3.5 font-mono text-[12px] leading-[1.7] text-dim">
              {child.recentTools.slice(-8).map((entry, index) => <li key={`${entry}-${index}`}>{entry}</li>)}
            </ul>
          ) : null}
          {child.output ? <div className="max-h-[240px] overflow-auto text-[12px] leading-[1.6] text-secondary whitespace-pre-wrap break-words">{child.output}</div> : null}
        </div>
      ) : null}
    </div>
  );
}

function SubagentCard({ tool }: { tool: ToolExecution }) {
  const run = useMemo(
    () => applyToolOutcome(parseSubagentRun(tool.args, tool.resultDetails, tool.toolName), tool.status),
    [tool.args, tool.resultDetails, tool.toolName, tool.status],
  );
  const running = tool.status === 'pending' || tool.status === 'streaming';
  const [expanded, setExpanded] = useState(true);

  useEffect(() => {
    const listener = (event: Event) => {
      setExpanded((event as CustomEvent<{ expanded: boolean }>).detail.expanded);
    };
    window.addEventListener('pi-studio:tool-expand', listener);
    return () => window.removeEventListener('pi-studio:tool-expand', listener);
  }, []);

  const done = run.children.filter((child) => child.status === 'completed').length;
  const failed = run.children.filter((child) => child.status === 'failed').length;
  const summary = [
    run.children.length ? `${done}/${run.children.length} 完成` : '',
    failed ? `${failed} 失败` : '',
    run.tokens ? `${formatTokens(run.tokens)} tokens` : '',
    run.cost ? `$${run.cost.toFixed(4)}` : '',
  ].filter(Boolean);

  return (
    <div className={`w-full shrink-0 my-[3px] overflow-hidden rounded-[8px] border bg-tool text-secondary transition-[border-color] duration-[var(--duration-fast)] hover:border-line-hover${tool.history ? '' : ' animate-[messageEnter_var(--duration-fast)_var(--ease)]'}${running ? ' border-accent' : ' border-line'}`} data-tool-call-id={tool.toolCallId}>
      <div
        className="group/header flex min-h-[36px] items-center justify-between gap-2.5 px-2.5 py-1.5 cursor-pointer transition-colors duration-[var(--duration-fast)] hover:bg-glass-hover"
        role="button"
        tabIndex={0}
        onClick={() => setExpanded((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            setExpanded((value) => !value);
          }
        }}
      >
        <span className="flex min-w-0 items-center gap-[7px]">
          <ChevronRight size={11} className={`flex-none text-ghost transition-transform duration-[var(--duration-fast)]${expanded ? ' rotate-90' : ''}`} aria-hidden="true" />
          <Brain size={13} className="flex-none text-accent-text" aria-hidden="true" />
          <span className="flex-none font-mono text-[12px] leading-[1.4] font-medium text-primary">子代理</span>
          <span className="flex-none text-[12px] text-secondary">{subagentModeLabel(run)}</span>
          {run.async ? <span className="flex-none rounded-full border border-line px-1.5 py-px text-[12px] text-dim">后台</span> : null}
          {run.timedOut ? <span className="flex-none rounded-full border border-[color-mix(in_srgb,var(--warning)_32%,var(--border))] px-1.5 py-px text-[12px] text-warning">超时</span> : null}
          {run.stopped ? <span className="flex-none rounded-full border border-[color-mix(in_srgb,var(--warning)_32%,var(--border))] px-1.5 py-px text-[12px] text-warning">已停止</span> : null}
        </span>
        <span className="flex min-w-0 items-center gap-2">
          {summary.length ? <span className="overflow-hidden text-[12px] text-dim text-ellipsis whitespace-nowrap">{summary.join(' · ')}</span> : null}
          {tool.status === 'complete' ? (
            <span className="inline-flex items-center gap-1 text-[12px] text-dim whitespace-nowrap">
              <Check size={12} className="flex-none text-success" aria-hidden="true" />
              已完成
            </span>
          ) : (
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[12px] whitespace-nowrap ${tool.status === 'streaming' ? 'border-accent-subtle bg-accent-subtle text-accent-text' : tool.status === 'error' ? 'border-[color-mix(in_srgb,var(--error)_30%,var(--border))] bg-[color-mix(in_srgb,var(--error)_8%,transparent)] text-error' : 'border-line text-dim'}`}>
              {tool.status === 'streaming' ? <span className="h-[5px] w-[5px] flex-none rounded-full bg-accent animate-[workbenchPulse_1.4s_ease-in-out_infinite]" aria-hidden="true" /> : null}
              {{ pending: '等待中', streaming: '执行中', error: '失败' }[tool.status]}
            </span>
          )}
        </span>
      </div>
      <div data-expanded={expanded} className={`${expanded ? 'block' : 'hidden'} border-t border-line`}>
        {run.children.length ? (
          <div className="flex flex-col [&>*+*]:border-t [&>*+*]:border-line">
            {run.children.map((child) => <SubagentChildRow key={`${child.index}-${child.agent}`} child={child} />)}
          </div>
        ) : null}
        {!run.live && running ? <div className="px-[11px] py-[9px] text-[12px] text-dim">正在启动子代理…</div> : null}
        {run.asyncId ? <div className="px-[11px] py-[9px] text-[12px] text-dim">后台运行 ID：<code className="font-mono text-[12px] leading-[1.5]">{run.asyncId}</code></div> : null}
        {/* Show the raw result unless every child already carries its own output (live runs). */}
        {tool.output && !run.children.some((child) => child.output) ? <ToolOutput output={tool.output} /> : null}
      </div>
    </div>
  );
}

function toolFilePath(args: Record<string, unknown>): string {
  for (const key of ['path', 'filePath', 'file_path', 'target_file', 'TargetFile']) {
    const val = args[key];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return '';
}

function ToolCard({ tool, nested = false }: { tool: ToolExecution; nested?: boolean }) {
  const terminalTool = isTerminalToolName(tool.toolName);
  const filePath = !terminalTool ? toolFilePath(tool.args) : '';
  const { icon: ToolIcon, tone: toolIconTone } = toolMetaFor(tool.toolName);
  const command = terminalTool ? argumentPreview(tool.args) : '';
  const running = tool.status === 'pending' || tool.status === 'streaming';
  const failed = tool.status === 'error' || Boolean(tool.isError);
  const [expanded, setExpanded] = useState(running);
  const statusLabel = {
    pending: '等待中',
    streaming: '执行中',
    complete: '已完成',
    error: '失败',
  }[tool.status];
  const isEdit =
    tool.toolName.toLowerCase() === 'edit' &&
    typeof (tool.args.oldText || tool.args.old_text) === 'string' &&
    typeof (tool.args.newText || tool.args.new_text) === 'string';

  useEffect(() => {
    if (tool.status === 'streaming') setExpanded(true);
    if (tool.status === 'complete' && !tool.isError) setExpanded(false);
  }, [tool.isError, tool.status]);

  useEffect(() => {
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<{ expanded: boolean }>).detail;
      setExpanded(detail.expanded);
    };
    window.addEventListener('pi-studio:tool-expand', listener);
    return () => window.removeEventListener('pi-studio:tool-expand', listener);
  }, []);

  const diff = useMemo(() => {
    if (!isEdit) return null;
    const oldText = String(tool.args.oldText || tool.args.old_text || '');
    const newText = String(tool.args.newText || tool.args.new_text || '');
    const oldLines = oldText ? oldText.split('\n') : [];
    const newLines = newText ? newText.split('\n') : [];
    return (
      <div className="overflow-hidden bg-[var(--code-bg)] font-mono text-[12px] leading-[1.55]">
        <div className="flex items-center justify-between gap-2 border-b border-divider bg-[var(--code-chrome-bg)] px-2.5 py-1.5 text-[11px] text-dim">
          <span className="truncate text-secondary">{filePath ? basename(filePath) : '文件修改'}</span>
          <span className="inline-flex flex-none items-center gap-2 tabular-nums">
            <span className="text-success">+{newLines.length}</span>
            <span className="text-error">-{oldLines.length}</span>
          </span>
        </div>
        <div className="overflow-x-auto py-1.5">
          {oldLines.map((line, index) => (
            <div className="min-h-[18px] bg-[color-mix(in_srgb,var(--error)_9%,transparent)] px-2.5 text-[color-mix(in_srgb,var(--error)_84%,var(--text-primary))] whitespace-pre-wrap" key={`old-${index}`}>- {line}</div>
          ))}
          {newLines.map((line, index) => (
            <div className="min-h-[18px] bg-[color-mix(in_srgb,var(--success)_9%,transparent)] px-2.5 text-[color-mix(in_srgb,var(--success)_84%,var(--text-primary))] whitespace-pre-wrap" key={`new-${index}`}>+ {line}</div>
          ))}
        </div>
      </div>
    );
  }, [filePath, isEdit, tool.args]);

  const containerClasses = nested
    ? 'w-full shrink-0 border-0 border-t border-t-divider first:border-t-0 bg-transparent text-secondary'
    : expanded || running || failed
      ? `w-full shrink-0 my-1 overflow-hidden rounded-[10px] border bg-panel text-secondary [box-shadow:var(--shadow-inset)] transition-[border-color,background-color] duration-[var(--duration-fast)]${tool.history ? '' : ' animate-[messageEnter_var(--duration-fast)_var(--ease)]'}${running ? ' border-accent' : failed ? ' border-[color-mix(in_srgb,var(--error)_38%,var(--border))]' : ' border-line'}`
      : `w-full shrink-0 my-0.5 overflow-hidden rounded-r-[8px] border-l-2 border-l-divider bg-transparent text-secondary transition-colors duration-[var(--duration-fast)] hover:bg-glass${tool.history ? '' : ' animate-[messageEnter_var(--duration-fast)_var(--ease)]'}`;

  return (
    <div className={containerClasses} data-tool-call-id={tool.toolCallId}>
      <div
        className="group/header flex min-h-[32px] items-center justify-between gap-2.5 px-2.5 py-1 cursor-pointer transition-colors duration-[var(--duration-fast)] hover:bg-glass-hover"
        role="button"
        tabIndex={0}
        onClick={() => setExpanded((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            setExpanded((value) => !value);
          }
        }}
      >
        <span className="flex min-w-0 items-center gap-[7px]">
          <ChevronRight size={11} className={`flex-none text-ghost transition-transform duration-[var(--duration-fast)]${expanded ? ' rotate-90' : ''}`} aria-hidden="true" />
          <ToolIcon size={13} className={`flex-none ${running ? 'text-accent-text' : failed ? 'text-error' : toolIconTone}`} aria-hidden="true" />
          <span className="flex-none font-mono text-[12px] leading-[1.4] font-medium text-primary">{tool.toolName}</span>
          {argumentPreview(tool.args) ? (
            <span className="overflow-hidden font-mono text-[12px] leading-[1.4] text-dim text-ellipsis whitespace-nowrap max-compact:max-w-[36vw]">{argumentPreview(tool.args)}</span>
          ) : null}
        </span>
        <span className="flex flex-none items-center gap-1.5">
          {filePath ? (
            <button
              className="inline-flex h-6 items-center gap-1 rounded-[6px] border border-transparent bg-transparent px-1.5 text-[11px] text-dim opacity-0 cursor-pointer transition-[opacity,background-color,color] duration-[var(--duration-fast)] group-hover/header:opacity-100 focus-visible:opacity-100 hover:bg-glass-hover hover:text-primary"
              type="button"
              title={`在右侧预览 ${filePath}`}
              aria-label={`预览文件 ${filePath}`}
              onClick={(event) => {
                event.stopPropagation();
                window.dispatchEvent(
                  new CustomEvent('pi-studio:open-file-preview', { detail: { path: filePath } }),
                );
              }}
            >
              <Eye size={12} />
              <span>预览</span>
            </button>
          ) : null}
          <button
            className="inline-flex h-6 w-6 items-center justify-center rounded-[6px] border-0 bg-transparent text-dim opacity-0 cursor-pointer transition-[opacity,background-color,color] duration-[var(--duration-fast)] group-hover/header:opacity-100 focus-visible:opacity-100 hover:bg-glass-hover hover:text-primary"
            type="button"
            title="复制输出"
            aria-label="复制工具输出"
            onClick={(event) => {
              event.stopPropagation();
              if (tool.output) void navigator.clipboard.writeText(tool.output);
            }}
          >
            <Copy size={12} />
          </button>
          {tool.status === 'complete' && !tool.isError ? (
            <span className="inline-flex items-center gap-1 text-[12px] text-dim whitespace-nowrap">
              <Check size={12} className="flex-none text-success" aria-hidden="true" />
              {statusLabel}
            </span>
          ) : tool.status === 'streaming' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-subtle bg-accent-subtle px-2 py-0.5 text-[12px] text-accent-text whitespace-nowrap">
              <span className="h-[5px] w-[5px] flex-none rounded-full bg-accent animate-[workbenchPulse_1.4s_ease-in-out_infinite]" aria-hidden="true" />
              {statusLabel}
            </span>
          ) : failed ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-[color-mix(in_srgb,var(--error)_30%,var(--border))] bg-[color-mix(in_srgb,var(--error)_8%,transparent)] px-2 py-0.5 text-[12px] text-error whitespace-nowrap">{statusLabel}</span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[12px] text-dim whitespace-nowrap">{statusLabel}</span>
          )}
        </span>
      </div>
      <div data-expanded={expanded} className={`${expanded ? 'block' : 'hidden'} border-t border-divider`}>
        {diff}
        {terminalTool && command ? (
          <div className="grid grid-cols-[12px_minmax(0,1fr)] gap-[5px] border-b border-divider px-[11px] py-[9px] font-mono text-[12px] leading-[1.5] text-dim"><span>$</span><code className="overflow-x-auto text-secondary whitespace-pre-wrap break-words">{command}</code></div>
        ) : null}
        {!isEdit && !terminalTool && Object.keys(tool.args).length ? (
          <div className="m-0 border-b border-divider px-[11px] py-2.5 overflow-auto font-mono text-[12px] leading-[1.55] text-dim whitespace-pre-wrap break-words">{JSON.stringify(tool.args, null, 2)}</div>
        ) : null}
        <ToolOutput output={tool.output} terminal={terminalTool} />
      </div>
    </div>
  );
}

/**
 * Collapsible bar over a run of consecutive tool calls. A long bash stretch
 * that used to render one card per command now costs a single row; streaming
 * or failed runs stay open so live output and failures never hide. The group
 * still honours the global expand/collapse-all commands (`pi-studio:tool-expand`).
 */
function ToolGroupCard({ items }: { items: readonly Extract<TimelineItem, { kind: 'tool' }>[] }) {
  const metrics = useMemo(() => toolGroupMetrics(items), [items]);
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  // `null` means "follow the tools": open while busy or failed, closed when idle.
  const open = userOpen ?? (metrics.busy || metrics.failed > 0);
  const title = `${metrics.allTerminal ? '命令' : '工具'} · ${metrics.total}`;

  useEffect(() => {
    const listener = (event: Event) => {
      setUserOpen((event as CustomEvent<{ expanded: boolean }>).detail.expanded);
    };
    window.addEventListener('pi-studio:tool-expand', listener);
    return () => window.removeEventListener('pi-studio:tool-expand', listener);
  }, []);

  const toggle = () => setUserOpen(!open);

  return (
    <div
      className={`w-full shrink-0 my-1 overflow-hidden transition-[border-color,background-color] duration-[var(--duration-fast)] ${
        open || metrics.busy || metrics.failed
          ? `rounded-[10px] border bg-panel [box-shadow:var(--shadow-inset)] ${
              metrics.busy
                ? 'border-accent'
                : metrics.failed
                  ? 'border-[color-mix(in_srgb,var(--error)_38%,var(--border))]'
                  : 'border-line'
            }`
          : 'rounded-r-[8px] border-l-2 border-l-divider bg-transparent hover:bg-glass'
      } text-secondary`}
    >
      <div
        className="group/header flex min-h-[32px] items-center justify-between gap-2.5 px-2.5 py-1 cursor-pointer transition-colors duration-[var(--duration-fast)] hover:bg-glass-hover"
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-label={`${title}，${metrics.summary.join('，')}${metrics.failed ? `，${metrics.failed} 条失败` : ''}`}
        onClick={toggle}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            toggle();
          }
        }}
      >
        <span className="flex min-w-0 items-center gap-[7px]">
          <ChevronRight size={11} className={`flex-none text-ghost transition-transform duration-[var(--duration-fast)]${open ? ' rotate-90' : ''}`} aria-hidden="true" />
          {metrics.allTerminal ? (
            <Terminal size={13} className={`flex-none ${metrics.busy ? 'text-accent-text' : 'text-dim'}`} aria-hidden="true" />
          ) : (
            <Wrench size={13} className={`flex-none ${metrics.busy ? 'text-accent-text' : 'text-dim'}`} aria-hidden="true" />
          )}
          <span className="flex-none font-mono text-[12px] leading-[1.4] font-medium text-primary">{title}</span>
          {metrics.summary.length ? <span className="overflow-hidden font-mono text-[12px] text-dim text-ellipsis whitespace-nowrap">{metrics.summary.join(' · ')}</span> : null}
        </span>
        {metrics.busy ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-subtle bg-accent-subtle px-2 py-0.5 text-[12px] text-accent-text whitespace-nowrap">
            <span className="h-[5px] w-[5px] flex-none rounded-full bg-accent animate-[workbenchPulse_1.4s_ease-in-out_infinite]" aria-hidden="true" />
            执行中
          </span>
        ) : metrics.failed ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-[color-mix(in_srgb,var(--error)_30%,var(--border))] bg-[color-mix(in_srgb,var(--error)_8%,transparent)] px-2 py-0.5 text-[12px] text-error whitespace-nowrap">
            {metrics.failed} 条失败
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[12px] text-dim whitespace-nowrap">
            <Check size={12} className="flex-none text-success" aria-hidden="true" />
            已完成
          </span>
        )}
      </div>
      <div data-expanded={open} className={`${open ? 'block' : 'hidden'} border-t border-divider bg-panel`}>
        {items.map((item) => <ToolCard key={item.id} tool={item.tool} nested />)}
      </div>
    </div>
  );
}

/** Above this, a tool output is collapsed until the user asks for the rest. */
const OUTPUT_LINE_LIMIT = 400;
const OUTPUT_CHAR_LIMIT = 40_000;

/**
 * Tool output that stays bounded.
 *
 * A `find` over a large repo or a verbose test run used to render every line
 * into the DOM, which froze the timeline and pushed the composer off screen.
 * The tail is what matters after a long run, so that is what is kept.
 */
function ToolOutput({ output, terminal = false }: { output: string; terminal?: boolean }) {
  const [full, setFull] = useState(false);
  const lines = useMemo(() => output.split('\n'), [output]);
  const oversized = lines.length > OUTPUT_LINE_LIMIT || output.length > OUTPUT_CHAR_LIMIT;

  if (!oversized || full) {
    return (
      <div className="min-w-0">
        <div className={`${output ? '' : 'hidden'} m-0 px-[11px] py-2.5 overflow-auto font-mono text-[12px] leading-[1.55] text-secondary whitespace-pre-wrap break-words${terminal ? ' max-h-[220px]' : ''}`}>{output}</div>
        {oversized ? (
          <div className="flex gap-2 border-t border-line px-2.5 py-1.5">
            <button className="rounded-[var(--radius-pill)] border border-line px-[9px] py-0.5 text-[12px] text-secondary hover:border-accent hover:text-accent-text" type="button" onClick={() => setFull(false)}>收起（共 {lines.length} 行）</button>
          </div>
        ) : null}
      </div>
    );
  }

  const visible = lines.slice(-OUTPUT_LINE_LIMIT).join('\n').slice(-OUTPUT_CHAR_LIMIT);
  return (
    <div className="min-w-0">
      <div className="border-b border-line px-2.5 py-1 text-[12px] text-dim">
        已省略前 {Math.max(0, lines.length - OUTPUT_LINE_LIMIT)} 行，显示最后 {Math.min(lines.length, OUTPUT_LINE_LIMIT)} 行
      </div>
      <div className="m-0 px-[11px] py-2.5 overflow-auto font-mono text-[12px] leading-[1.55] text-secondary whitespace-pre-wrap break-words">{visible}</div>
      <div className="flex gap-2 border-t border-line px-2.5 py-1.5">
        <button className="rounded-[var(--radius-pill)] border border-line px-[9px] py-0.5 text-[12px] text-secondary hover:border-accent hover:text-accent-text" type="button" onClick={() => setFull(true)}>显示全部（{lines.length} 行）</button>
        <button className="rounded-[var(--radius-pill)] border border-line px-[9px] py-0.5 text-[12px] text-secondary hover:border-accent hover:text-accent-text" type="button" onClick={() => void navigator.clipboard.writeText(output)}>复制全部</button>
      </div>
    </div>
  );
}

function optionLabel(option: string | { label: string; value: unknown }): string {
  return typeof option === 'string' ? option : option.label;
}

function optionValue(option: string | { label: string; value: unknown }): unknown {
  return typeof option === 'string' ? option : option.value;
}

/** Unanswered permission prompts fail closed after this long. */
const PERMISSION_TIMEOUT_SECONDS = 300;

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, seconds);
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

function PermissionRequestCard({
  request,
  onRespond,
}: {
  request: ExtensionUiRequest;
  onRespond(request: ExtensionUiRequest, response: Record<string, unknown>): void;
}) {
  const [responding, setResponding] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(PERMISSION_TIMEOUT_SECONDS);
  const { action, detail } = permissionRequestDetails(request);
  const risk = useMemo(() => assessPermissionRisk(action, detail), [action, detail]);
  const highRisk = risk.level === 'high';
  const options = [...(request.options || [])].sort((left, right) => {
    const leftDenied = optionLabel(left).includes('拒绝');
    const rightDenied = optionLabel(right).includes('拒绝');
    return leftDenied === rightDenied ? 0 : leftDenied ? -1 : 1;
  });

  useEffect(() => {
    setResponding(false);
    setSecondsLeft(PERMISSION_TIMEOUT_SECONDS);
  }, [request.id, request.requestId, request.title]);

  const respond = (option: string | { label: string; value: unknown } | undefined) => {
    if (responding || !option) return;
    setResponding(true);
    onRespond(request, { value: optionValue(option) });
  };

  const find = (predicate: (label: string) => boolean) => options.find((option) => predicate(optionLabel(option)));
  const denyOption = find((label) => label.includes('拒绝'));
  const sessionOption = find((label) => label.includes('本会话'));
  const onceOption = find((label) => !label.includes('拒绝') && !label.includes('本会话'));

  // An unanswered prompt must not sit open forever: an unattended machine
  // should end up denying, never waiting for someone to walk back and click.
  useEffect(() => {
    if (responding) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((value) => {
        if (value <= 1) {
          window.clearInterval(timer);
          respond(denyOption);
          return 0;
        }
        return value - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [responding, request.id, request.requestId, denyOption]);

  useEffect(() => {
    if (responding) return;
    const onKey = (event: KeyboardEvent) => {
      // Do not steal Escape / Enter while a modal dialog (command palette,
      // shortcuts help, confirm dialog) is open above the chat stream.
      if (document.querySelector('[aria-modal="true"]')) return;
      const accel = event.metaKey || event.ctrlKey;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        respond(denyOption);
        return;
      }
      if (accel && event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        respond(event.shiftKey ? sessionOption || onceOption : onceOption);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [responding, request.id, request.requestId, denyOption, onceOption, sessionOption]);

  return (
    <section
      className={`grid w-full grid-cols-[32px_minmax(0,1fr)] my-1 gap-[11px] rounded-[12px] border border-l-2 bg-panel p-[14px] [box-shadow:var(--shadow-inset),var(--shadow-sm)] animate-[messageEnter_var(--duration-fast)_var(--ease)] max-compact:grid-cols-[28px_minmax(0,1fr)] max-compact:gap-[9px] max-compact:p-[11px] ${highRisk ? 'border-[color-mix(in_srgb,var(--error)_38%,var(--border))] border-l-error' : 'border-[color-mix(in_srgb,var(--warning)_32%,var(--border))] border-l-warning'}`}
      role="region"
      aria-label="Pi 工具执行授权"
    >
      <div
        className={`grid h-8 w-8 place-items-center rounded-[8px] border max-compact:h-7 max-compact:w-7 ${highRisk ? 'border-[color-mix(in_srgb,var(--error)_34%,var(--border))] bg-[color-mix(in_srgb,var(--error)_12%,var(--bg-muted))] text-error' : 'border-[color-mix(in_srgb,var(--warning)_30%,var(--border))] bg-[color-mix(in_srgb,var(--warning)_10%,var(--bg-muted))] text-warning'}`}
        aria-hidden="true"
      >
        {highRisk ? <ShieldAlert size={17} /> : <ShieldCheck size={17} />}
      </div>
      <div className="min-w-0">
        <div className="flex items-start justify-between gap-3 max-compact:gap-2">
          <div className="min-w-0">
            <div className="mb-1 flex flex-wrap items-center gap-1.5">
              <span className={`text-[12px] font-medium ${highRisk ? 'text-error' : 'text-warning'}`}>
                {highRisk ? '高风险操作 · 需要谨慎确认' : '需要你的确认'}
              </span>
            </div>
            <h3 className="m-0 text-[15px] font-medium leading-[1.35] text-primary">允许 Pi {action}？</h3>
          </div>
          <span className={`mt-px inline-flex flex-none items-center gap-[5px] rounded-full border border-line px-2 py-[3px] font-mono text-[12px] tabular-nums whitespace-nowrap max-compact:hidden ${secondsLeft <= 30 || highRisk ? 'border-[color-mix(in_srgb,var(--error)_30%,var(--border))] text-error! [&>span]:bg-error!' : 'text-dim'}`}>
            <span className="h-[5px] w-[5px] rounded-full bg-warning" />{responding ? '已提交' : `${formatCountdown(secondsLeft)} 后自动拒绝`}
          </span>
        </div>
        {highRisk && risk.reasons.length ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {risk.reasons.map((reason) => (
              <span
                key={reason}
                className="inline-flex items-center rounded-full border border-[color-mix(in_srgb,var(--error)_32%,var(--border))] bg-[color-mix(in_srgb,var(--error)_10%,transparent)] px-2 py-0.5 text-[12px] font-medium text-error"
              >
                {reason}
              </span>
            ))}
          </div>
        ) : null}
        {detail ? <pre className="mt-2.5 max-h-[180px] overflow-auto rounded-lg border border-line bg-[color-mix(in_srgb,var(--bg-solid)_54%,var(--bg-muted))] px-2.5 py-[9px] font-mono text-[12px] leading-[1.55] text-secondary whitespace-pre-wrap break-words [word-break:break-word]"><code className="[font:inherit]">{detail}</code></pre> : null}
        <p className="mt-2 mb-0 text-[12px] leading-[1.5] text-dim">
          {sessionOption
            ? <>授权仅作用于当前操作；“本会话允许”只覆盖<strong>当前会话</strong>内的同一命令族或同一文件，换会话即失效。</>
            : <>此操作涉及串联命令、高危操作或敏感文件，已禁止会话级自动放行，仅支持单次确认。</>}
        </p>
        <div className="mt-[11px] flex flex-wrap justify-end gap-[7px] max-compact:grid max-compact:grid-cols-2">
          {options.map((option) => {
            const label = optionLabel(option);
            const kind = label.includes('拒绝')
              ? 'deny'
              : label.includes('本会话')
                ? 'session'
                : 'once';
            const displayLabel = kind === 'session' ? '本会话允许' : label;
            const kindClasses = kind === 'once'
              // The base button carries `bg-panel`/`text-secondary`; the filled
              // primary has to win against both, so these are forced.
              ? highRisk
                ? 'border-[color-mix(in_srgb,var(--error)_55%,var(--border))]! bg-error! text-white! enabled:hover:brightness-110!'
                : 'border-[var(--btn-primary-border)]! bg-[var(--btn-primary-bg)]! text-[var(--btn-primary-fg)]! [box-shadow:var(--btn-primary-shadow)] enabled:hover:bg-[var(--btn-primary-hover)]! enabled:hover:text-[var(--btn-primary-fg)]!'
              : kind === 'deny'
                ? 'mr-auto bg-transparent text-dim shadow-none! enabled:hover:border-[color-mix(in_srgb,var(--error)_35%,var(--border))] enabled:hover:bg-[color-mix(in_srgb,var(--error)_8%,transparent)] enabled:hover:text-error max-compact:col-span-full max-compact:row-start-2 max-compact:mr-0'
                : '';
            return (
              <button
                className={`min-h-[31px] rounded-[7px] border border-line bg-panel px-[11px] text-[12px] font-medium text-secondary [box-shadow:var(--btn-shadow)] cursor-pointer transition-[border-color,background-color,color] duration-[var(--duration-fast)] enabled:hover:border-line-hover enabled:hover:bg-elevated enabled:hover:text-primary enabled:active:translate-y-[0.5px] disabled:cursor-wait disabled:opacity-50 ${kindClasses}`}
                type="button"
                disabled={responding}
                key={label}
                aria-label={displayLabel}
                onClick={() => respond(option)}
              >
                {displayLabel}
                <kbd className={`ml-2 inline-flex h-4 items-center rounded-[5px] border px-1.5 text-[12px] leading-none ${kind === 'once' ? (highRisk ? 'border-white/25 bg-white/15 text-white' : 'border-[color-mix(in_srgb,var(--btn-primary-fg)_22%,transparent)] bg-[color-mix(in_srgb,var(--btn-primary-fg)_10%,transparent)] text-[var(--btn-primary-fg)]') : 'border-line bg-muted text-dim'}`} aria-hidden="true">{kind === 'deny' ? 'Esc' : kind === 'session' ? 'Ctrl+Shift+Enter' : 'Ctrl+Enter'}</kbd>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function timelineFingerprint(timeline: TimelineItem[]): string {
  if (!timeline.length) return 'empty';
  return `${timeline.length}:${timeline[0]?.id || ''}:${timeline[timeline.length - 1]?.id || ''}`;
}

function conversationLabel(message: RenderedMessage, index: number): string {
  const preview = message.content.replace(/\s+/g, ' ').trim();
  return preview ? `跳转到用户消息 ${index + 1}：${preview.slice(0, 48)}` : `跳转到用户消息 ${index + 1}`;
}

function conversationPreview(message: RenderedMessage): string {
  const preview = message.content.replace(/\s+/g, ' ').trim();
  return preview.length > 56 ? `${preview.slice(0, 56)}…` : preview || '空白用户消息';
}

function formatElapsedSeconds(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function MessageList({
  timeline,
  streaming,
  switching = false,
  isGitRepo = true,
  noFolder = false,
  modelLabel = '',
  hasConfiguredAuth = true,
  mcpToolCount = 0,
  extensionUiRequest,
  onDeleteMessage,
  onEditMessage,
  onForkMessage,
  onRegenerate,
  onRespondToExtension,
  onOpenChanges,
  onAbort,
}: {
  timeline: TimelineItem[];
  streaming: boolean;
  switching?: boolean;
  isGitRepo?: boolean;
  noFolder?: boolean;
  modelLabel?: string;
  hasConfiguredAuth?: boolean;
  mcpToolCount?: number;
  extensionUiRequest?: ExtensionUiRequest | null;
  onDeleteMessage?(entryId: string): Promise<boolean>;
  onEditMessage?(message: RenderedMessage): void;
  onForkMessage?(entryId: string): void;
  onRegenerate?(): void;
  onRespondToExtension?(request: ExtensionUiRequest, response: Record<string, unknown>): void;
  /** Opens the review pane, scoped to the current turn. */
  onOpenChanges?(): void;
  onAbort?(): void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const conversationNodes = useRef(new Map<string, HTMLDivElement>());
  const [scrolledUp, setScrolledUp] = useState(false);
  const [newMessage, setNewMessage] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const previousCount = useRef(timeline.length);
  const previousFingerprint = useRef(timelineFingerprint(timeline));
  const stickToBottom = useRef(true);

  useEffect(() => {
    if (!streaming) {
      setElapsedSeconds(0);
      return;
    }
    setElapsedSeconds(0);
    const timer = window.setInterval(() => {
      setElapsedSeconds((value) => value + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [streaming]);

  const workingLabel = useMemo(() => {
    if (!streaming) return '';
    for (let index = timeline.length - 1; index >= 0; index -= 1) {
      const item = timeline[index];
      if (!item) continue;
      if (item.kind === 'tool' && (item.tool.status === 'streaming' || item.tool.status === 'pending')) {
        return `正在执行 ${item.tool.toolName}…`;
      }
      if (item.kind === 'message' && item.message.role === 'assistant') {
        if (item.message.thinking && !item.message.content) return '正在深度思考…';
        break;
      }
    }
    return '正在生成回复…';
  }, [streaming, timeline]);
  const permissionRequest = isPermissionRequest(extensionUiRequest) ? extensionUiRequest : null;
  const permissionRequestKey = permissionRequest?.id || permissionRequest?.requestId || permissionRequest?.title || '';
  const lastUserMessageId = useMemo(
    () => [...timeline].reverse().find((item) => item.kind === 'message' && item.message.role === 'user')?.id,
    [timeline],
  );
  const lastAssistantMessageId = useMemo(
    () => [...timeline].reverse().find((item) => item.kind === 'message' && item.message.role === 'assistant')?.id,
    [timeline],
  );
  // A turn starts at a user message and ends at the message before the next
  // one. Codex puts the review entry on the turn it belongs to, so the button
  // lands on the closing message of any turn that actually wrote files.
  const { reviewableMessageIds, turnArtifactsByMessageId } = useMemo(() => {
    const ids = new Set<string>();
    const artifacts = new Map<string, string[]>();
    if (streaming) return { reviewableMessageIds: ids, turnArtifactsByMessageId: artifacts };
    let turnEdited = false;
    let turnFiles: string[] = [];
    let closingMessageId: string | null = null;
    const closeTurn = () => {
      if (turnEdited && closingMessageId) {
        if (onOpenChanges) ids.add(closingMessageId);
        if (turnFiles.length) artifacts.set(closingMessageId, turnFiles);
      }
      turnEdited = false;
      turnFiles = [];
      closingMessageId = null;
    };
    for (const item of timeline) {
      if (item.kind === 'message' && item.message.role === 'user') {
        closeTurn();
        continue;
      }
      if (item.kind === 'tool') {
        const wrote =
          /^(edit|write|write_file|patch|apply_patch|multiedit|notebookedit)$/i.test(item.tool.toolName)
          && (item.tool.status === 'complete' || item.tool.status === 'error');
        if (wrote) {
          turnEdited = true;
          const touched = toolFilePath(item.tool.args);
          if (touched && !turnFiles.includes(touched)) {
            turnFiles.push(touched);
          }
        }
        continue;
      }
      if (item.kind === 'message' && item.message.role === 'assistant') {
        closingMessageId = item.message.id;
      }
    }
    closeTurn();
    return { reviewableMessageIds: ids, turnArtifactsByMessageId: artifacts };
  }, [onOpenChanges, streaming, timeline]);
  const conversationAnchors = useMemo(
    () => timeline.flatMap((item) => item.kind === 'message' && item.message.role === 'user' ? [item.message] : []),
    [timeline],
  );
  const tracks = useMemo(() => groupTimeline(timeline), [timeline]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [conversationPositions, setConversationPositions] = useState<Record<string, number>>({});

  const registerConversationNode = useCallback((id: string, node: HTMLDivElement | null) => {
    if (node) conversationNodes.current.set(id, node);
    else conversationNodes.current.delete(id);
  }, []);

  const updateConversationPositions = useCallback(() => {
    const container = containerRef.current;
    if (!container || !conversationAnchors.length) return;
    const scrollRange = Math.max(1, container.scrollHeight - 1);
    const next: Record<string, number> = {};
    for (const message of conversationAnchors) {
      const node = conversationNodes.current.get(message.id);
      if (!node) continue;
      next[message.id] = Math.min(1, Math.max(0, node.offsetTop / scrollRange));
    }
    setConversationPositions((current) => {
      const currentKeys = Object.keys(current);
      const nextKeys = Object.keys(next);
      if (
        currentKeys.length === nextKeys.length &&
        nextKeys.every((id) => Math.abs((current[id] ?? -1) - next[id]!) < 0.001)
      ) return current;
      return next;
    });
  }, [conversationAnchors]);

  // Keep scroll stable across session switches / history replace.
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const fingerprint = timelineFingerprint(timeline);
    const prevFingerprint = previousFingerprint.current;
    const firstId = timeline[0]?.id || '';
    const prevFirst = prevFingerprint.split(':')[1] || '';
    const isFullReplace =
      fingerprint !== prevFingerprint &&
      (timeline.length === 0 || firstId !== prevFirst || timeline.length < previousCount.current);

    if (isFullReplace) {
      stickToBottom.current = true;
      setScrolledUp(false);
      setNewMessage(false);
      container.scrollTop = container.scrollHeight;
    } else if (stickToBottom.current) {
      container.scrollTop = container.scrollHeight;
    } else if (timeline.length > previousCount.current) {
      setNewMessage(true);
    }

    previousCount.current = timeline.length;
    previousFingerprint.current = fingerprint;
  }, [timeline]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || !permissionRequestKey) return;
    stickToBottom.current = true;
    setScrolledUp(false);
    setNewMessage(false);
    container.scrollTop = container.scrollHeight;
  }, [permissionRequestKey]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let frame = window.requestAnimationFrame(updateConversationPositions);
    const scheduleMeasure = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(updateConversationPositions);
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(scheduleMeasure);
    observer?.observe(container);
    for (const node of conversationNodes.current.values()) observer?.observe(node);
    window.addEventListener('resize', scheduleMeasure);
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', scheduleMeasure);
    };
  }, [conversationAnchors, updateConversationPositions]);

  useEffect(() => {
    if (!conversationAnchors.length) {
      setActiveConversationId(null);
      return;
    }
    setActiveConversationId((current) =>
      conversationAnchors.some((message) => message.id === current)
        ? current
        : conversationAnchors[conversationAnchors.length - 1]?.id || null,
    );
  }, [conversationAnchors]);

  const scrollToConversation = (id: string) => {
    const container = containerRef.current;
    const target = conversationNodes.current.get(id);
    if (!container || !target) return;
    // The workspace header overlays the scroll area. Keep the selected user
    // message below it rather than pinning it underneath the header on upward jumps.
    const headerHeight = Number.parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue('--header-height'),
    ) || 58;
    const top = target.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop - headerHeight - 20;
    container.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    stickToBottom.current = false;
    setScrolledUp(true);
    setNewMessage(false);
    setActiveConversationId(id);
  };

  return (
    <div className="relative flex min-h-0 flex-auto flex-col [--conversation-rail-offset:max(18px,calc((100%_-_var(--content-max-width))/2_-_36px))]">
      {switching ? (
        <div className="pointer-events-none absolute left-1/2 top-[calc(var(--header-height)_+_10px)] z-40 inline-flex -translate-x-1/2 items-center gap-2 rounded-full border border-line-hover bg-elevated px-3 py-1.5 text-[12px] font-medium text-secondary shadow-md animate-[toastEnter_var(--duration)_var(--ease)]" role="status" aria-live="polite">
          <span className="h-3 w-3 rounded-full border-[1.5px] border-line border-t-accent animate-[workbenchSpin_0.8s_linear_infinite]" aria-hidden="true" />
          <span>正在切换会话…</span>
        </div>
      ) : null}
      <div
        className={`relative flex min-h-0 flex-auto flex-col gap-3 overflow-y-auto bg-transparent [scrollbar-gutter:stable] [padding:calc(var(--header-height)_+_24px)_max(24px,calc((100%_-_var(--content-max-width))/2))_20px] [scroll-padding-bottom:20px] [&::-webkit-scrollbar]:w-2.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-corner]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:border-[3px] [&::-webkit-scrollbar-thumb]:border-transparent [&::-webkit-scrollbar-thumb]:bg-line-hover [&::-webkit-scrollbar-thumb]:bg-clip-padding [&::-webkit-scrollbar-thumb:hover]:bg-line-bright [&::-webkit-scrollbar-thumb:active]:bg-accent [&:not(:hover)::-webkit-scrollbar-thumb]:bg-[color-mix(in_srgb,var(--border-hover)_72%,transparent)] max-narrow:gap-[22px] max-narrow:[padding-top:calc(var(--header-height)_+_28px)] max-compact:gap-[18px] max-compact:[padding:calc(var(--header-height)_+_20px)_15px_16px] max-compact:[scroll-padding-bottom:16px]${switching ? ' opacity-70 transition-opacity duration-[var(--duration-fast)]' : ''}`}
        id="messages"
        ref={containerRef}
        onScroll={() => {
          const container = containerRef.current;
          if (!container) return;
          const distance = container.scrollHeight - container.scrollTop - container.clientHeight;
          const isUp = distance >= 120;
          stickToBottom.current = !isUp;
          setScrolledUp(isUp);
          if (!isUp) setNewMessage(false);
          const threshold = container.getBoundingClientRect().top + container.clientHeight * 0.32;
          let currentAnchor = conversationAnchors[0]?.id || null;
          for (const message of conversationAnchors) {
            const node = conversationNodes.current.get(message.id);
            if (node && node.getBoundingClientRect().top <= threshold) currentAnchor = message.id;
          }
          // Before the first anchor crosses the reading threshold (the common
          // case when scrolling all the way up), keep the first conversation
          // selected instead of leaving the previous lower conversation active.
          setActiveConversationId(currentAnchor);
        }}
      >
        {tracks.map((track, trackIndex) =>
          track.kind === 'message' ? (
            <MessageItem
              key={track.item.id}
              message={track.item.message}
              turnStart={trackIndex > 0 && track.item.message.role === 'user'}
              isGitRepo={isGitRepo}
              noFolder={noFolder}
              modelLabel={modelLabel}
              hasConfiguredAuth={hasConfiguredAuth}
              mcpToolCount={mcpToolCount}
              turnArtifacts={turnArtifactsByMessageId.get(track.item.id)}
              editable={track.item.id === lastUserMessageId && !streaming}
              regenerable={track.item.id === lastAssistantMessageId && !streaming}
              onOpenChanges={
                reviewableMessageIds.has(track.item.id) ? onOpenChanges : undefined
              }
              onDelete={onDeleteMessage}
              onFork={onForkMessage}
              onRegenerate={onRegenerate}
              onEdit={onEditMessage}
              onElementRef={track.item.message.role === 'user' ? (node) => registerConversationNode(track.item.message.id, node) : undefined}
            />
          ) : track.kind === 'tool' ? (
            isSubagentTool(track.item.tool.toolName)
              ? <SubagentCard key={track.item.id} tool={track.item.tool} />
              : <ToolCard key={track.item.id} tool={track.item.tool} />
          ) : (
            <ToolGroupCard key={`group-${track.items[0]?.id}`} items={track.items} />
          ),
        )}
        {permissionRequest && onRespondToExtension ? (
          <PermissionRequestCard request={permissionRequest} onRespond={onRespondToExtension} />
        ) : null}
      </div>
      {conversationAnchors.length > 1 ? (
        <nav className="pointer-events-none absolute right-(--conversation-rail-offset) top-[calc(var(--header-height)_+_34px)] bottom-[58px] z-20 block w-[22px] max-narrow:hidden" aria-label="对话快速定位">
          {conversationAnchors.map((message, index) => (
            <button
              key={message.id}
              className={`group pointer-events-auto absolute left-0 flex h-[22px] w-[22px] cursor-pointer items-center justify-end border-0 bg-transparent p-0 -translate-y-1/2 focus-visible:outline-none`}
              type="button"
              aria-label={conversationLabel(message, index)}
              aria-current={message.id === activeConversationId ? 'true' : undefined}
              style={{ top: `${4 + (conversationPositions[message.id] ?? (index + 0.5) / conversationAnchors.length) * 92}%` }}
              onClick={() => scrollToConversation(message.id)}
            >
              <span className={`block h-0.5 rounded-full transition-[width,background-color,opacity] duration-[var(--duration-fast)] group-hover:w-[17px] group-hover:bg-accent-text group-hover:opacity-100 group-focus-visible:w-[17px] group-focus-visible:bg-accent-text group-focus-visible:opacity-100 ${message.id === activeConversationId ? 'w-3.5 bg-accent opacity-100' : 'w-2 bg-line-hover opacity-55'}`} aria-hidden="true" />
              <span className="pointer-events-none absolute right-[25px] top-1/2 block w-max max-w-[min(260px,calc(100vw_-_88px))] overflow-hidden rounded-[6px] border border-line-hover bg-[color-mix(in_srgb,var(--bg-elevated)_94%,transparent)] px-[9px] py-[7px] text-left text-[12px] leading-[1.35] text-secondary opacity-0 text-ellipsis whitespace-nowrap translate-x-[3px] -translate-y-1/2 transition-[opacity,transform] duration-[var(--duration-fast)] group-hover:translate-y-[-50%] group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-y-[-50%] group-focus-visible:opacity-100" role="tooltip">{conversationPreview(message)}</span>
            </button>
          ))}
        </nav>
      ) : null}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-9 bg-gradient-to-t from-canvas to-transparent"
        aria-hidden="true"
      />
      <button
        className={`absolute bottom-3 left-1/2 -translate-x-1/2 z-[35] inline-flex h-[32px] items-center justify-center gap-1.5 rounded-full border border-line bg-elevated px-3 text-[12px] font-medium text-secondary shadow-md cursor-pointer transition-[opacity,transform,background-color] duration-[var(--duration-fast)] hover:border-line-hover hover:bg-muted hover:text-primary${scrolledUp ? '' : ' opacity-0 scale-[0.88] pointer-events-none'}`}
        type="button"
        aria-label="滚动到底部"
        onClick={() => {
          const container = containerRef.current;
          if (container) {
            stickToBottom.current = true;
            container.scrollTop = container.scrollHeight;
          }
          setScrolledUp(false);
          setNewMessage(false);
        }}
      >
        <ArrowDown size={14} />
        <span>{newMessage ? '有新消息' : '回到底部'}</span>
      </button>
      {streaming && !permissionRequest ? (
        <div
          className="relative z-30 flex-none px-[max(24px,calc((100%_-_var(--content-max-width))/2))] pb-1.5 max-compact:px-[15px]"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-center justify-between gap-3 rounded-[10px] border border-line bg-panel px-3 py-1.5 text-[12px] text-secondary [box-shadow:var(--shadow-inset)]">
            <span className="flex min-w-0 items-center gap-2">
              <span className="h-2 w-2 flex-none rounded-full bg-accent animate-[workbenchPulse_1.4s_ease-in-out_infinite]" aria-hidden="true" />
              <span className="truncate font-medium text-primary">{workingLabel}</span>
            </span>
            <span className="flex flex-none items-center gap-2">
              <span className="font-mono text-[11px] text-dim tabular-nums">{formatElapsedSeconds(elapsedSeconds)}</span>
              {onAbort ? (
                <button
                  type="button"
                  className="inline-flex h-6 items-center rounded-[6px] border border-line bg-muted px-2 text-[11px] font-medium text-secondary cursor-pointer transition-colors duration-[var(--duration-fast)] hover:border-line-hover hover:text-error"
                  onClick={onAbort}
                >
                  停止 (Esc)
                </button>
              ) : null}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
