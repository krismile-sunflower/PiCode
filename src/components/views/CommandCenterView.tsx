import { useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Bot,
  Clock,
  Eye,
  FolderPlus,
  KeyRound,
  MessageSquarePlus,
  Play,
  Plug,
  Sparkles,
  X,
} from 'lucide-react';
import { controller } from '../../app/controller';
import {
  applyToolOutcome,
  isSubagentTool,
  parseSubagentRun,
  subagentModeLabel,
  subagentStatusLabel,
} from '../../lib/subagents';
import type { AppSnapshot, Automation, ToolExecution } from '../../lib/types';
import { basename, formatRelativeTime } from '../../lib/utils';
import { Toggle } from './shared';

export function CommandCenterView({ snapshot }: { snapshot: AppSnapshot }) {
  const [runningAutoId, setRunningAutoId] = useState<string | null>(null);

  const subagentTools = useMemo(() => {
    const items: ToolExecution[] = [];
    for (const entry of snapshot.timeline) {
      if (entry.kind === 'tool' && isSubagentTool(entry.tool.toolName)) {
        items.push(entry.tool);
      }
    }
    return items.slice(-6).reverse();
  }, [snapshot.timeline]);

  const connectedMcpTools = useMemo(
    () =>
      snapshot.mcpRuntimeStatus
        .filter((server) => server.status === 'connected')
        .reduce((sum, server) => sum + (server.toolCount || 0), 0),
    [snapshot.mcpRuntimeStatus],
  );

  const enabledAutomations = useMemo(
    () => snapshot.automations.filter((item) => item.enabled).length,
    [snapshot.automations],
  );

  const hasConfiguredModel = useMemo(
    () =>
      snapshot.authProviders.some((provider) => provider.configured) ||
      Object.keys(snapshot.modelsConfig?.providers || {}).length > 0,
    [snapshot.authProviders, snapshot.modelsConfig],
  );

  const pendingActionCount =
    (snapshot.extensionUiRequest ? 1 : 0) +
    (snapshot.plan.phase === 'review' ? 1 : 0) +
    (!hasConfiguredModel ? 1 : 0);

  const activeProjectPath = snapshot.workspace.noFolder ? '' : snapshot.workspace.path;

  const toggleAutomationEnabled = async (target: Automation) => {
    const next = snapshot.automations.map((item) =>
      item.id === target.id ? { ...item, enabled: !item.enabled } : item,
    );
    await controller.saveAutomations(next);
  };

  const triggerAutomation = async (id: string) => {
    setRunningAutoId(id);
    try {
      await controller.runAutomation(id);
    } finally {
      setRunningAutoId(null);
    }
  };

  return (
    <section
      className="absolute inset-x-0 top-(--header-height) bottom-0 z-20 overflow-auto bg-canvas bg-[image:var(--canvas-aura)] pt-[26px] pb-12 px-[clamp(16px,3vw,36px)] max-compact:pt-[30px] max-compact:pb-[50px] max-compact:px-[14px]"
      aria-label="指挥台"
    >
      <div className="mx-auto w-full max-w-[1120px]">
        <div className="pane-header">
          <div className="pane-header-copy">
            <span className="eyebrow">AI Agent Work</span>
            <h2>任务指挥台</h2>
            <p className="pane-header-subtitle">
              统一监控运行中的 Pi 工作台、子代理协同、待确认授权、MCP 工具连接与自动化任务。
            </p>
          </div>
          <div className="pane-header-actions">
            {snapshot.hasActivePiSession ? (
              <button
                className="pane-close"
                type="button"
                title="返回对话"
                aria-label="返回对话"
                onClick={() => controller.returnToChat()}
              >
                <X size={16} />
              </button>
            ) : null}
          </div>
        </div>

        {/* KPI Strip */}
        <div className="mb-5 grid grid-cols-4 gap-3 max-narrow:grid-cols-2 max-compact:grid-cols-1">
          <div className="rounded-[12px] border border-line bg-panel p-4 [box-shadow:var(--shadow-inset),var(--shadow-sm)]">
            <div className="flex items-center justify-between text-[12px] text-dim">
              <span>运行中工作台</span>
              <Activity size={14} className="text-accent-text" />
            </div>
            <div className="mt-2 font-mono text-[24px] font-semibold tracking-tight text-primary tabular-nums">
              {snapshot.liveInstances.length}
            </div>
          </div>
          <div className="rounded-[12px] border border-line bg-panel p-4 [box-shadow:var(--shadow-inset),var(--shadow-sm)]">
            <div className="flex items-center justify-between text-[12px] text-dim">
              <span>待处理事项</span>
              <AlertCircle
                size={14}
                className={pendingActionCount > 0 ? 'text-warning' : 'text-dim'}
              />
            </div>
            <div className="mt-2 font-mono text-[24px] font-semibold tracking-tight text-primary tabular-nums">
              {pendingActionCount}
            </div>
          </div>
          <div className="rounded-[12px] border border-line bg-panel p-4 [box-shadow:var(--shadow-inset),var(--shadow-sm)]">
            <div className="flex items-center justify-between text-[12px] text-dim">
              <span>MCP 已接入工具</span>
              <Plug size={14} className="text-success" />
            </div>
            <div className="mt-2 font-mono text-[24px] font-semibold tracking-tight text-primary tabular-nums">
              {connectedMcpTools}
            </div>
          </div>
          <div className="rounded-[12px] border border-line bg-panel p-4 [box-shadow:var(--shadow-inset),var(--shadow-sm)]">
            <div className="flex items-center justify-between text-[12px] text-dim">
              <span>已启用定时任务</span>
              <Clock size={14} className="text-thinking-accent-text" />
            </div>
            <div className="mt-2 font-mono text-[24px] font-semibold tracking-tight text-primary tabular-nums">
              {enabledAutomations}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-4 max-narrow:grid-cols-1">
          <div className="flex flex-col gap-4">
            {/* Action Needed */}
            <div className="pane-section">
              <div className="pane-section-head">
                <div>
                  <div className="pane-section-title">待处理（{pendingActionCount}）</div>
                  <p className="pane-section-note">需要人工确认、审批或补齐账号配置的项目。</p>
                </div>
              </div>
              {pendingActionCount > 0 ? (
                <div className="flex flex-col gap-2.5">
                  {snapshot.extensionUiRequest ? (
                    <div className="flex items-start justify-between gap-3 rounded-[10px] border border-[color-mix(in_srgb,var(--warning)_38%,var(--border))] bg-muted p-3">
                      <div className="min-w-0">
                        <strong className="block text-[13px] font-medium text-warning">
                          {snapshot.extensionUiRequest.title || '扩展请求等待确认'}
                        </strong>
                        <p className="mt-1 mb-0 text-[12px] leading-[1.5] text-secondary">
                          {snapshot.extensionUiRequest.message ||
                            snapshot.extensionUiRequest.prompt ||
                            '当前会话中有交互请求尚未响应。'}
                        </p>
                      </div>
                      <button
                        className="settings-action-btn primary flex-none"
                        type="button"
                        onClick={() => controller.returnToChat()}
                      >
                        前往处理
                      </button>
                    </div>
                  ) : null}

                  {snapshot.plan.phase === 'review' ? (
                    <div className="flex items-start justify-between gap-3 rounded-[10px] border border-line bg-muted p-3">
                      <div className="min-w-0">
                        <strong className="block text-[13px] font-medium text-primary">
                          执行计划等待审阅批准
                        </strong>
                        <p className="mt-1 mb-0 text-[12px] leading-[1.5] text-secondary">
                          {snapshot.plan.steps.length} 个步骤已规划完成，等待确认后开始实施。
                        </p>
                      </div>
                      <div className="flex flex-none items-center gap-1.5">
                        <button
                          className="settings-action-btn"
                          type="button"
                          onClick={() => controller.returnToChat()}
                        >
                          查看计划
                        </button>
                        <button
                          className="settings-action-btn primary"
                          type="button"
                          onClick={() => void controller.executePlan()}
                        >
                          执行计划
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {!hasConfiguredModel ? (
                    <div className="flex items-start justify-between gap-3 rounded-[10px] border border-line bg-muted p-3">
                      <div className="min-w-0">
                        <strong className="flex items-center gap-1.5 text-[13px] font-medium text-primary">
                          <KeyRound size={14} className="text-accent-text" />
                          <span>尚未登录 AI 账号或配置模型</span>
                        </strong>
                        <p className="mt-1 mb-0 text-[12px] leading-[1.5] text-secondary">
                          使用 GitHub Copilot、OpenAI Codex、Anthropic OAuth 或配置 API Key 开始工作。
                        </p>
                      </div>
                      <div className="flex flex-none items-center gap-1.5">
                        <button
                          className="settings-action-btn primary"
                          type="button"
                          onClick={() => controller.openLoginPicker()}
                        >
                          立即登录
                        </button>
                        <button
                          className="settings-action-btn"
                          type="button"
                          onClick={() => controller.setView('settings')}
                        >
                          模型设置
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="rounded-[10px] border border-dashed border-line px-4 py-5 text-center text-[12px] text-dim">
                  当前没有阻塞中的审批或异常，所有 Agent 可随时响应新任务。
                </div>
              )}
            </div>

            {/* Live Instances & Subagents */}
            <div className="pane-section">
              <div className="pane-section-head">
                <div>
                  <div className="pane-section-title">运行中工作台与子代理协同</div>
                  <p className="pane-section-note">跨项目并行运行时及当前会话的子代理执行明细。</p>
                </div>
              </div>

              {snapshot.liveInstances.length > 0 ? (
                <div className="mb-3 flex flex-col gap-2">
                  {snapshot.liveInstances.map((instance) => {
                    const instPath = instance.projectPath || instance.project_path || '';
                    const isCurrent = instPath === activeProjectPath;
                    const label =
                      instance.noFolder || instance.no_folder
                        ? '通用无文件夹工作区'
                        : basename(instPath) || '当前工作区';
                    return (
                      <div
                        className="flex items-center justify-between gap-3 rounded-[10px] border border-line bg-muted px-3.5 py-2.5"
                        key={`${instance.pid || 0}-${instPath}`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${
                                isCurrent ? 'bg-accent' : 'bg-success'
                              }`}
                            />
                            <strong className="truncate text-[13px] font-medium text-primary">
                              {label}
                            </strong>
                            <span className="catalog-tag">
                              {isCurrent
                                ? snapshot.isStreaming
                                  ? '生成中'
                                  : '当前窗口'
                                : '运行中'}
                            </span>
                          </div>
                          {instPath ? (
                            <div className="mt-0.5 truncate font-mono text-[11px] text-dim">
                              {instPath}
                            </div>
                          ) : null}
                        </div>
                        {isCurrent ? (
                          <button
                            className="settings-action-btn"
                            type="button"
                            onClick={() => controller.returnToChat()}
                          >
                            进入对话
                          </button>
                        ) : instance.pid ? (
                          <button
                            className="settings-action-btn"
                            type="button"
                            onClick={() => void controller.switchToInstance(instance.pid!)}
                          >
                            切换窗口
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="mb-3 rounded-[10px] border border-dashed border-line px-4 py-4 text-center text-[12px] text-dim">
                  暂无活跃中的 Pi 进程，发起新对话时将自动启动。
                </div>
              )}

              {subagentTools.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {subagentTools.map((tool) => {
                    const run = applyToolOutcome(
                      parseSubagentRun(tool.args, tool.resultDetails, tool.toolName),
                      tool.status,
                    );
                    return (
                      <div
                        className="rounded-[10px] border border-line bg-muted px-3.5 py-2.5"
                        key={tool.toolCallId}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-primary">
                            <Bot size={13} className="text-accent-text" />
                            <span>{subagentModeLabel(run)}</span>
                          </span>
                          <span className="font-mono text-[11px] text-dim">
                            {tool.status === 'streaming'
                              ? '协同运行中'
                              : tool.isError
                                ? '存在失败'
                                : '已完成'}
                          </span>
                        </div>
                        {run.children.length > 0 ? (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {run.children.map((child) => (
                              <span className="catalog-tag font-mono text-[11px]" key={child.index}>
                                {child.agent}: {subagentStatusLabel(child.status)}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col gap-4">
            {/* Quick Launch */}
            <div className="pane-section">
              <div className="pane-section-head">
                <div>
                  <div className="pane-section-title">快速发起任务</div>
                  <p className="pane-section-note">支持代码仓库协作或无仓库通用 AI Work 模式。</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 max-compact:grid-cols-1">
                <button
                  className="flex items-center gap-2 rounded-[10px] border border-line bg-muted px-3 py-2.5 text-left text-[12px] font-medium text-primary transition-colors hover:border-line-hover hover:bg-glass-hover"
                  type="button"
                  onClick={() => {
                    controller.returnToChat();
                    void controller.newSession();
                  }}
                >
                  <MessageSquarePlus size={14} className="text-accent-text" />
                  <span>新建任务对话</span>
                </button>
                <button
                  className="flex items-center gap-2 rounded-[10px] border border-line bg-muted px-3 py-2.5 text-left text-[12px] font-medium text-primary transition-colors hover:border-line-hover hover:bg-glass-hover"
                  type="button"
                  onClick={() => {
                    controller.returnToChat();
                    void controller.newResearchSession();
                  }}
                >
                  <Eye size={14} className="text-thinking-accent-text" />
                  <span>只读调研模式</span>
                </button>
                <button
                  className="flex items-center gap-2 rounded-[10px] border border-line bg-muted px-3 py-2.5 text-left text-[12px] font-medium text-primary transition-colors hover:border-line-hover hover:bg-glass-hover"
                  type="button"
                  onClick={() => void controller.launchChat()}
                >
                  <Sparkles size={14} className="text-success" />
                  <span>通用无文件夹模式</span>
                </button>
                <button
                  className="flex items-center gap-2 rounded-[10px] border border-line bg-muted px-3 py-2.5 text-left text-[12px] font-medium text-primary transition-colors hover:border-line-hover hover:bg-glass-hover"
                  type="button"
                  onClick={() => void controller.addProject()}
                >
                  <FolderPlus size={14} className="text-warning" />
                  <span>打开工作区目录</span>
                </button>
              </div>
            </div>

            {/* Automations Quick Controls */}
            <div className="pane-section">
              <div className="pane-section-head">
                <div>
                  <div className="pane-section-title">自动化日程（{snapshot.automations.length}）</div>
                  <p className="pane-section-note">随时启停定时作业或手动触发一次执行。</p>
                </div>
                <button
                  className="settings-action-btn"
                  type="button"
                  onClick={() => {
                    controller.openCustomizationTab('automations');
                  }}
                >
                  管理日程
                </button>
              </div>
              {snapshot.automations.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {snapshot.automations.map((item) => (
                    <div
                      className="flex items-center justify-between gap-2 rounded-[10px] border border-line bg-muted px-3 py-2.5"
                      key={item.id}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-medium text-primary">
                          {item.name}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-dim">
                          {item.kind === 'daily' ? `每天 ${item.time}` : `每 ${item.minutes} 分钟`}
                          {item.lastRunAt ? ` · 上次 ${formatRelativeTime(item.lastRunAt)}` : ' · 尚未运行'}
                        </div>
                      </div>
                      <div className="flex flex-none items-center gap-2">
                        <Toggle
                          enabled={item.enabled}
                          label={`启用自动化 ${item.name}`}
                          onChange={() => void toggleAutomationEnabled(item)}
                        />
                        <button
                          className="settings-action-btn min-h-[28px]! px-2! text-[12px]!"
                          type="button"
                          disabled={runningAutoId === item.id}
                          onClick={() => void triggerAutomation(item.id)}
                        >
                          <Play size={11} />
                          <span>{runningAutoId === item.id ? '运行中' : '立即运行'}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-[10px] border border-dashed border-line px-4 py-5 text-center text-[12px] text-dim">
                  还没有配置定时自动化任务，点击右上角「管理日程」新建。
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
