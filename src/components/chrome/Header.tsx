import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChartNoAxesColumn,
  LogIn,
  Menu,
  PanelRight,
} from 'lucide-react';
import { controller } from '../../app/controller';
import { notify } from '../../app/controller-contracts';
import { BUDGET_PRESETS, budgetStatus, readSessionBudget, writeSessionBudget } from '../../lib/budget';
import type { AppSnapshot } from '../../lib/types';
import { usageByModel, usageCsv } from '../../lib/usage-report';
import { basename, formatTokens, shortModelName, totalContextTokens } from '../../lib/utils';

interface HeaderProps {
  snapshot: AppSnapshot;
  sidebarOpen: boolean;
  onOpenSidebar(): void;
  fileOpen: boolean;
  onToggleFiles(): void;
}

const CONTEXT_SEGMENT_COLORS: Record<string, string> = {
  system: 'bg-thinking-accent',
  output: 'bg-thinking-accent',
  messages: 'bg-accent',
  tools: 'bg-tool-accent',
  cache: 'bg-success opacity-[0.72]',
  'cache-write': 'bg-warning opacity-80',
  estimated: 'bg-tool-accent opacity-[0.72]',
  free: 'bg-transparent',
};

const CONTEXT_DOT_COLORS: Record<string, string> = {
  system: 'bg-thinking-accent',
  output: 'bg-thinking-accent',
  messages: 'bg-accent',
  tools: 'bg-tool-accent',
  cache: 'bg-success opacity-[0.72]',
  'cache-write': 'bg-warning opacity-80',
  estimated: 'bg-tool-accent opacity-[0.72]',
  free: 'border border-line bg-muted',
};

export function Header({
  snapshot,
  sidebarOpen,
  onOpenSidebar,
  fileOpen,
  onToggleFiles,
}: HeaderProps) {
  const [metricsOpen, setMetricsOpen] = useState(false);
  const [budgetLimit, setBudgetLimit] = useState<number | null>(() => readSessionBudget());
  const budgetWarnedSession = useRef<string | null>(null);
  const metricsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!metricsRef.current?.contains(event.target as Node)) setMetricsOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const costBudgetState = budgetStatus(snapshot.sessionTotalCost || 0, budgetLimit);
  useEffect(() => {
    if (costBudgetState !== 'exceeded' || !budgetLimit) return;
    const sessionKey = `${snapshot.selectedSessionFile || 'active'}:${budgetLimit}`;
    if (budgetWarnedSession.current === sessionKey) return;
    budgetWarnedSession.current = sessionKey;
    notify(
      '单会话费用已达预算上限',
      `当前累计 $${(snapshot.sessionTotalCost || 0).toFixed(4)}（上限 $${budgetLimit}），可在顶栏统计中调整预算。`,
      'warning',
    );
  }, [budgetLimit, costBudgetState, snapshot.selectedSessionFile, snapshot.sessionTotalCost]);

  const automations = snapshot.automations || [];
  const failedAutomations = automations.filter((item) => item.lastStatus?.startsWith('error'));
  const liveInstancesCount = (snapshot.liveInstances || []).length;
  const pendingBadgeCount =
    (snapshot.extensionUiRequest ? 1 : 0) +
    (snapshot.plan?.phase === 'review' ? 1 : 0) +
    (liveInstancesCount > 1 ? liveInstancesCount - 1 : 0) +
    failedAutomations.length;
  const hasConfiguredAccount =
    (snapshot.authProviders || []).some((item) => item.configured) ||
    Object.keys(snapshot.modelsConfig?.providers || {}).length > 0;

  const usage = snapshot.lastUsage;
  const latestContextTokens = totalContextTokens(usage);
  const hasReportedContext = snapshot.contextUsage !== undefined;
  const reportedTokens = snapshot.contextUsage?.tokens;
  const contextKnown = reportedTokens != null || (!hasReportedContext && latestContextTokens > 0);
  const used = reportedTokens ?? (hasReportedContext ? 0 : latestContextTokens);
  const total = snapshot.contextUsage?.contextWindow || snapshot.contextWindowSize;
  const percent =
    total > 0 && contextKnown
      ? Math.round((used / total) * 100)
      : snapshot.contextUsage?.percent != null
        ? Math.round(snapshot.contextUsage.percent)
        : 0;

  const workspaceShortName = snapshot.workspace?.noFolder
    ? '通用工作区'
    : basename(snapshot.workspace?.path || '') || '未打开工作区';
  const workspaceFullPath = snapshot.workspace?.noFolder
    ? '通用无文件夹工作区'
    : snapshot.workspace?.path || '点击切换工作区';

  const isSilentConnected = snapshot.connection === 'connected' && !snapshot.isStreaming;
  const connectionText = snapshot.isStreaming
    ? 'Pi 运行中…'
    : (
        {
          connected: '已连接',
          connecting: '启动 Pi 中…',
          disconnected: '连接断开',
          idle: '未打开项目',
        } as const
      )[snapshot.connection];

  const detailSegments = usage
    ? [
        { key: 'cache', label: '缓存读取', tokens: usage.cacheRead || 0 },
        { key: 'messages', label: '输入', tokens: usage.input || 0 },
        { key: 'output', label: '输出', tokens: usage.output || 0 },
        { key: 'cache-write', label: '缓存写入', tokens: usage.cacheWrite || 0 },
      ].filter((segment) => segment.tokens > 0)
    : [];
  const detailedTokens = detailSegments.reduce((sum, segment) => sum + segment.tokens, 0);
  const canShowDetails = detailedTokens > 0 && detailedTokens <= used;
  const estimatedTokens = canShowDetails ? Math.max(0, used - detailedTokens) : used;
  const segments =
    contextKnown && total
      ? [
          ...(canShowDetails ? detailSegments : []),
          ...(estimatedTokens > 0
            ? [
                {
                  key: 'estimated',
                  label: canShowDetails ? '会话增量（估算）' : '已用（估算）',
                  tokens: estimatedTokens,
                },
              ]
            : []),
          { key: 'free', label: '可用', tokens: Math.max(0, total - used) },
        ]
      : [];

  const usageRows = useMemo(() => usageByModel(snapshot.timeline), [snapshot.timeline]);

  return (
    <header className="absolute inset-x-0 top-0 z-40 flex min-h-(--header-height) items-center justify-between gap-3 border-b border-divider bg-(--header-bg) [backdrop-filter:blur(12px)] px-4 max-narrow:px-3 max-compact:px-2.5">
      <div className="flex min-w-0 items-center gap-2">
        <button
          className={`icon-btn ${sidebarOpen ? 'hidden' : 'inline-flex'} max-compact:inline-flex!`}
          type="button"
          title="打开会话栏"
          aria-label="打开会话栏"
          onClick={onOpenSidebar}
        >
          <Menu size={18} />
        </button>
        <div className="flex min-w-0 items-center gap-2 leading-[1.3]">
          <strong className="overflow-hidden max-w-[260px] text-[13px] font-medium text-primary text-ellipsis whitespace-nowrap max-narrow:max-w-[170px]">
            {snapshot.selectedSessionTitle || '新会话'}
          </strong>
          <span className="flex-none text-[12px] text-ghost max-compact:hidden" aria-hidden="true">
            /
          </span>
          <button
            type="button"
            className="overflow-hidden max-w-[200px] rounded-[6px] border-0 bg-transparent px-1.5 py-0.5 text-[12px] text-dim text-ellipsis whitespace-nowrap cursor-pointer transition-colors hover:bg-glass-hover hover:text-primary max-narrow:max-w-[120px] max-compact:hidden"
            title={workspaceFullPath}
            onClick={() => controller.setView('projects')}
          >
            {workspaceShortName}
          </button>
        </div>
        {isSilentConnected ? (
          <span
            className="ml-0.5 inline-block h-[7px] w-[7px] flex-none rounded-full bg-success"
            title="Pi 运行时已就绪"
            aria-label="Pi 已连接"
          />
        ) : (
          <div
            className="ml-1 inline-flex items-center gap-1.5 rounded-full border border-divider bg-panel px-2 py-0.5 max-narrow:hidden"
            title={snapshot.connection === 'idle' ? '打开一个项目以启动 Pi' : 'Pi 连接状态'}
          >
            <span
              className={`h-[6px] w-[6px] rounded-full border-0 ${
                snapshot.isStreaming || snapshot.connection === 'connecting'
                  ? 'bg-accent animate-[workbenchPulse_1.4s_ease-in-out_infinite]'
                  : snapshot.connection === 'disconnected'
                    ? 'bg-error'
                    : 'bg-ghost'
              }`}
            />
            <span className="whitespace-nowrap text-[11px] text-dim">{connectionText}</span>
          </div>
        )}
      </div>

      <div className="flex flex-none min-w-0 items-center gap-1">
        {!snapshot.currentModelId && (snapshot.models || []).length === 0 && !hasConfiguredAccount ? (
          <button
            className="inline-flex h-[30px] items-center gap-1.5 rounded-[7px] border border-accent bg-accent-subtle px-2.5 text-[12px] font-medium text-accent-text cursor-pointer transition-[background-color,transform] duration-[var(--duration-fast)] hover:bg-glass-active active:scale-[0.985]"
            type="button"
            onClick={() => controller.openLoginPicker()}
          >
            <LogIn size={13} />
            <span>登录账号</span>
          </button>
        ) : null}

        <div className="relative" ref={metricsRef}>
          <button
            className="inline-flex h-8 items-center gap-1.5 rounded-[7px] border border-transparent px-2 text-[12px] text-secondary cursor-pointer transition-[color,background-color] duration-[var(--duration-fast)] hover:bg-glass-hover hover:text-primary active:bg-muted max-compact:w-8 max-compact:justify-center max-compact:p-0"
            type="button"
            title="查看会话上下文与预算"
            aria-label="会话上下文与费用"
            onClick={() => setMetricsOpen((value) => !value)}
          >
            <ChartNoAxesColumn size={16} />
            {contextKnown && used > 0 ? (
              <span
                className={`font-mono text-[12px] leading-none whitespace-nowrap max-compact:hidden! ${
                  percent >= 80 ? 'text-error' : percent >= 60 ? 'text-warning' : ''
                }`}
              >
                {total ? (percent === 0 ? '<1%' : `${percent}%`) : formatTokens(used)}
              </span>
            ) : null}
            {snapshot.sessionTotalCost > 0 ? (
              <span
                className={`font-mono text-[12px] leading-none whitespace-nowrap max-compact:hidden! ${
                  costBudgetState === 'exceeded'
                    ? 'text-error'
                    : costBudgetState === 'warning'
                      ? 'text-warning'
                      : ''
                }`}
              >
                ${snapshot.sessionTotalCost.toFixed(4)}
              </span>
            ) : null}
          </button>
          {metricsOpen ? (
            <div className="absolute right-0 top-[calc(100%_+_8px)] z-[1001] w-[340px] max-w-[calc(100vw_-_24px)] rounded-[12px] border border-line-hover bg-elevated p-[15px] [box-shadow:var(--shadow-inset),var(--shadow-lg)]">
              <div className="mb-[11px] text-[12px] font-medium text-primary">会话上下文</div>
              {segments.length ? (
                <>
                  <div className="mb-[11px] flex h-5 overflow-hidden rounded-[6px] border border-line bg-muted">
                    {segments
                      .filter((segment) => segment.tokens > 0)
                      .map((segment) => (
                        <div
                          className={`h-full min-w-[2px] transition-[width] duration-[var(--duration-slow)] ease-[var(--ease)] ${
                            CONTEXT_SEGMENT_COLORS[segment.key] || 'bg-transparent'
                          }`}
                          style={{ width: `${Math.min(100, (segment.tokens / total) * 100)}%` }}
                          title={`${segment.label}: ${formatTokens(segment.tokens)}`}
                          key={segment.key}
                        />
                      ))}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {segments.map((segment) => (
                      <div
                        className="flex items-center justify-between text-[12px] text-secondary"
                        key={segment.key}
                      >
                        <span className="flex items-center gap-1.5">
                          <span
                            className={`h-[7px] w-[7px] flex-none rounded-[6px] ${
                              CONTEXT_DOT_COLORS[segment.key] || ''
                            }`}
                          />
                          {segment.label}
                        </span>
                        <span className="font-mono text-[12px] leading-[1.4] text-dim tabular-nums">
                          {formatTokens(segment.tokens)}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2.5 flex items-center justify-between border-t border-divider pt-[9px] font-mono text-[12px] leading-[1.4] text-dim">
                    <span>已使用 {percent}%</span>
                    <span>
                      {formatTokens(used)} / {formatTokens(total)}
                    </span>
                  </div>
                  {percent >= 80 ? (
                    <button
                      className="compact-btn mt-3 w-full"
                      type="button"
                      onClick={() => void controller.compact()}
                    >
                      压缩上下文
                    </button>
                  ) : null}
                </>
              ) : (
                <div className="mt-2.5 flex items-center justify-between border-t border-divider pt-[9px] font-mono text-[12px] leading-[1.4] text-dim">
                  <span>
                    {hasReportedContext && reportedTokens == null
                      ? '压缩后等待下一次回复确认'
                      : '尚无用量数据'}
                  </span>
                </div>
              )}
              <div className="mt-3 border-t border-divider pt-2.5">
                <div className="mb-[11px] text-[12px] font-medium text-primary">用量与成本</div>
                {usageRows.length ? (
                  <>
                    <table className="my-1.5 w-full border-collapse text-[12px] tabular-nums">
                      <thead>
                        <tr>
                          <th className="px-1 py-0.5 text-left font-medium text-dim">模型</th>
                          <th className="px-1 py-0.5 text-right font-medium text-dim">回复</th>
                          <th className="px-1 py-0.5 text-right font-medium text-dim">输入</th>
                          <th className="px-1 py-0.5 text-right font-medium text-dim">输出</th>
                          <th className="px-1 py-0.5 text-right font-medium text-dim">费用</th>
                        </tr>
                      </thead>
                      <tbody>
                        {usageRows.map((row) => (
                          <tr key={row.model}>
                            <td
                              className="max-w-[110px] overflow-hidden border-t border-divider px-1 py-[3px] text-left text-primary text-ellipsis whitespace-nowrap"
                              title={row.model}
                            >
                              {shortModelName(row.model) || row.model}
                            </td>
                            <td className="border-t border-divider px-1 py-[3px] text-right text-secondary">
                              {row.messages}
                            </td>
                            <td className="border-t border-divider px-1 py-[3px] text-right text-secondary">
                              {formatTokens(row.input + row.cacheRead)}
                            </td>
                            <td className="border-t border-divider px-1 py-[3px] text-right text-secondary">
                              {formatTokens(row.output)}
                            </td>
                            <td className="border-t border-divider px-1 py-[3px] text-right text-secondary">
                              {row.cost ? `$${row.cost.toFixed(4)}` : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="mt-2.5 flex items-center justify-between border-t border-divider pt-[9px] font-mono text-[12px] leading-[1.4] text-dim">
                      <span>
                        会话累计{' '}
                        {snapshot.sessionTotalCost ? `$${snapshot.sessionTotalCost.toFixed(4)}` : '$0.0000'}
                      </span>
                      <button
                        className="rounded-[var(--radius-pill)] border border-line px-2 py-0.5 text-[12px] text-secondary hover:border-accent hover:text-accent-text"
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(usageCsv(usageRows));
                          window.dispatchEvent(
                            new CustomEvent('pi-studio:toast', {
                              detail: { title: '用量已复制', message: 'CSV 已写入剪贴板', type: 'success' },
                            }),
                          );
                        }}
                      >
                        导出 CSV
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="mt-2.5 flex items-center justify-between border-t border-divider pt-[9px] font-mono text-[12px] leading-[1.4] text-dim">
                    <span>本会话还没有产生用量记录</span>
                  </div>
                )}
              </div>
              <div className="mt-3 border-t border-divider pt-2.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-primary">单会话费用预警</span>
                  {budgetLimit ? (
                    <span
                      className={`font-mono text-[12px] tabular-nums ${
                        costBudgetState === 'exceeded'
                          ? 'text-error'
                          : costBudgetState === 'warning'
                            ? 'text-warning'
                            : 'text-dim'
                      }`}
                    >
                      ${(snapshot.sessionTotalCost || 0).toFixed(2)} / ${budgetLimit}
                    </span>
                  ) : (
                    <span className="text-[12px] text-dim">未设置</span>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {BUDGET_PRESETS.map((preset) => {
                    const active = budgetLimit === preset.value;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        className={`h-7 rounded-[6px] border text-[12px] font-medium cursor-pointer transition-colors duration-[var(--duration-fast)] ${
                          active
                            ? 'border-accent bg-accent-subtle text-accent-text'
                            : 'border-line bg-muted text-secondary hover:border-line-hover hover:text-primary'
                        }`}
                        onClick={() => {
                          setBudgetLimit(preset.value);
                          writeSessionBudget(preset.value);
                        }}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}
        </div>

        <button
          className={`icon-btn relative${
            snapshot.view === 'command-center' ? ' border-line! bg-muted! text-primary!' : ''
          }`}
          type="button"
          title={snapshot.view === 'command-center' ? '返回聊天' : '打开任务指挥台'}
          aria-label="任务指挥台"
          onClick={() =>
            snapshot.view === 'command-center'
              ? controller.returnToChat()
              : controller.setView('command-center')
          }
        >
          <Activity size={16} />
          {pendingBadgeCount > 0 ? (
            <span
              className={`absolute right-1 top-1 h-2 w-2 rounded-full ${
                snapshot.extensionUiRequest || failedAutomations.length
                  ? 'bg-warning'
                  : 'bg-accent'
              }`}
              aria-hidden="true"
            />
          ) : null}
        </button>

        <button
          id="file-sidebar-toggle"
          className={`icon-btn${fileOpen ? ' border-line! bg-muted! text-primary!' : ''}`}
          type="button"
          title={fileOpen ? '收起工作区面板' : '打开工作区面板'}
          aria-label="切换工作区面板"
          aria-expanded={fileOpen}
          onClick={onToggleFiles}
        >
          <PanelRight size={16} />
        </button>
      </div>
    </header>
  );
}
