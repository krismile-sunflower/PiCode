import { useMemo, useState } from 'react';
import { ExternalLink, Eye, Folder, Search, X } from 'lucide-react';
import { controller } from '../../app/controller';
import type { AppSnapshot, ProjectInfo } from '../../lib/types';
import { basename, formatRelativeTime } from '../../lib/utils';
import { LiveBadge, normalizeProjectPath } from './shared';

export function ProjectsView({ snapshot }: { snapshot: AppSnapshot }) {
  const [query, setQuery] = useState('');
  const runningPaths = useMemo(
    () =>
      new Set(
        snapshot.liveInstances
          .map((instance) =>
            normalizeProjectPath(instance.projectPath || instance.project_path || ''),
          )
          .filter(Boolean),
      ),
    [snapshot.liveInstances],
  );
  const projects = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return [...snapshot.projects]
      .sort((left, right) => {
        if (left.active !== right.active) return left.active ? -1 : 1;
        return Number(right.lastActive || 0) - Number(left.lastActive || 0);
      })
      .filter(
        (project) =>
          !normalized || `${project.name || ''} ${project.path}`.toLowerCase().includes(normalized),
      );
  }, [query, snapshot.projects]);

  const openProject = (project: ProjectInfo) => {
    if (project.active) controller.returnToChat();
    else void controller.launchProject(project.path);
  };

  return (
    <section
      className="absolute inset-x-0 top-(--header-height) bottom-0 z-20 overflow-auto bg-canvas pt-[26px] pb-12 px-[clamp(16px,3vw,36px)] max-compact:pt-[30px] max-compact:pb-[50px] max-compact:px-[14px]"
      aria-label="项目"
    >
      <div className="mx-auto w-full max-w-[1120px]">
        <div className="pane-header">
          <div className="pane-header-copy">
            <span className="eyebrow">工作区</span>
            <h2>项目与对话</h2>
            <p className="pane-header-subtitle">
              项目绑定一个目录或仓库；通用工作空间不绑定仓库，支持直接读写交付物或以只读调研开始。
            </p>
          </div>
          <div className="pane-header-actions">
            <button
              className="inline-flex h-8 flex-1 items-center rounded-lg border border-line px-3 text-[12px] font-medium text-secondary transition-colors duration-[var(--duration-fast)] hover:border-line-hover hover:bg-elevated hover:text-primary"
              type="button"
              onClick={() =>
                snapshot.noFolderActive ? controller.returnToChat() : void controller.launchChat()
              }
            >
              新建对话
            </button>
            <button
              className="settings-action-btn primary flex-1"
              type="button"
              onClick={() => void controller.addProject()}
            >
              添加工作区
            </button>
            {snapshot.hasActivePiSession ? (
              <button
                className="pane-close"
                type="button"
                title="返回聊天"
                aria-label="返回聊天"
                onClick={() => controller.returnToChat()}
              >
                <X size={16} />
              </button>
            ) : null}
          </div>
        </div>
        {snapshot.projectError ? (
          <div className="mb-3.5 rounded-[8px] border border-[color-mix(in_srgb,var(--error)_35%,var(--border))] bg-[color-mix(in_srgb,var(--error)_7%,transparent)] px-2.5 py-[9px] text-[12px] text-error">
            {snapshot.projectError}
          </div>
        ) : null}
        <label className="mb-4 flex h-9 w-full max-w-[420px] items-center gap-2 rounded-[8px] border border-line bg-panel px-[11px] text-dim transition-[border-color,box-shadow] duration-[var(--duration-fast)] focus-within:border-accent focus-within:shadow-[0_0_0_2px_var(--accent-subtle)]">
          <Search size={15} />
          <input
            type="search"
            placeholder="搜索工作区名称或路径"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-full w-full min-w-0 border-0 bg-transparent text-[13px] text-primary outline-none"
          />
        </label>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-2.5 max-compact:grid-cols-1">
          {!query || '对话 chat 无文件夹 通用 工作空间 no folder'.includes(query.toLowerCase()) ? (
            <article
              className={`group grid cursor-pointer grid-cols-[36px_minmax(0,1fr)_auto] items-start gap-x-[11px] rounded-[12px] border border-transparent bg-panel p-3.5 text-primary transition-[border-color,background-color] duration-[var(--duration-fast)] hover:border-line-hover hover:bg-elevated${
                snapshot.noFolderActive ? ' border-[color-mix(in_srgb,var(--accent)_38%,transparent)]' : ''
              }`}
            >
              <div className="grid h-9 w-9 place-items-center rounded-[8px] bg-muted text-secondary">
                <Eye size={19} />
              </div>
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-[7px] overflow-hidden text-[13px] text-primary [font-weight:500] text-ellipsis whitespace-nowrap">
                  通用工作空间 {snapshot.noFolderActive ? <LiveBadge state="current" /> : null}
                </div>
                <div className="mt-[3px] overflow-hidden font-mono text-[12px] leading-[1.4] text-dim text-ellipsis whitespace-nowrap">
                  不绑定仓库，支持生成文档/报告/网页交付物
                </div>
                <div className="mt-1.5 flex gap-2.5 text-[12px] text-dim">
                  <span>适合调研、文档撰写、数据分析和临时任务</span>
                </div>
              </div>
              <div className="flex flex-none flex-col items-end gap-1">
                <button
                  className="inline-flex h-7 flex-none items-center justify-center rounded-[6px] border border-line px-[11px] text-[12px] font-medium text-secondary transition-colors duration-[var(--duration-fast)] hover:border-accent-strong hover:bg-accent-strong hover:text-white group-hover:border-accent-strong group-hover:bg-accent-strong group-hover:text-white disabled:opacity-50"
                  type="button"
                  disabled={Boolean(snapshot.projectBusyPath)}
                  onClick={() =>
                    snapshot.noFolderActive
                      ? controller.returnToChat()
                      : void controller.launchNoFolder()
                  }
                >
                  {snapshot.projectBusyPath === '__no_folder__'
                    ? '正在启动…'
                    : snapshot.noFolderActive
                      ? '返回会话'
                      : '开始工作'}
                </button>
                {!snapshot.noFolderActive ? (
                  <button
                    className="border-0 bg-transparent px-1 py-0.5 text-[12px] text-dim hover:text-primary"
                    type="button"
                    disabled={Boolean(snapshot.projectBusyPath)}
                    onClick={() => void controller.launchChat()}
                  >
                    只读调研
                  </button>
                ) : null}
              </div>
            </article>
          ) : null}
          {projects.map((project) => {
            const isCurrent = project.active;
            const isRunning = runningPaths.has(normalizeProjectPath(project.path));
            return (
              <article
                className={`group grid cursor-pointer grid-cols-[36px_minmax(0,1fr)_auto] items-start gap-x-[11px] rounded-[12px] border border-transparent bg-panel p-3.5 text-primary transition-[border-color,background-color,box-shadow] duration-[var(--duration-fast)] hover:border-line-hover hover:bg-elevated hover:shadow-md${
                  isCurrent
                    ? ' border-[color-mix(in_srgb,var(--accent)_38%,transparent)]'
                    : isRunning
                      ? ' border-[color-mix(in_srgb,var(--success)_38%,transparent)]'
                      : ''
                }`}
                key={project.path}
                onClick={() => openProject(project)}
              >
                <div className="grid h-9 w-9 place-items-center rounded-[8px] bg-accent-subtle text-accent-text">
                  <Folder size={19} />
                </div>
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-[7px] overflow-hidden text-[13px] text-primary [font-weight:500] text-ellipsis whitespace-nowrap">
                    {project.name || basename(project.path) || '未命名项目'}{' '}
                    {isCurrent ? (
                      <LiveBadge state="current" />
                    ) : isRunning ? (
                      <LiveBadge state="running" />
                    ) : null}
                  </div>
                  <div
                    className="mt-[3px] overflow-hidden font-mono text-[12px] leading-[1.4] text-dim text-ellipsis whitespace-nowrap"
                    title={project.path}
                  >
                    {project.path}
                  </div>
                  <div className="mt-1.5 flex gap-2.5 text-[12px] text-dim">
                    <span>{Number(project.sessionCount || 0)} 个会话</span>
                    <span>{formatRelativeTime(project.lastActive) || '尚未使用'}</span>
                  </div>
                </div>
                <div className="flex flex-none items-center gap-1.5">
                  <button
                    className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] border border-line p-0 text-secondary transition-colors duration-[var(--duration-fast)] hover:border-line-hover hover:text-primary disabled:opacity-50"
                    type="button"
                    title="在新窗口打开"
                    disabled={Boolean(snapshot.projectBusyPath)}
                    onClick={(event) => {
                      event.stopPropagation();
                      void controller.openProjectWindow(project.path);
                    }}
                  >
                    <ExternalLink size={13} />
                  </button>
                  <button
                    className="inline-flex h-7 items-center justify-center rounded-[6px] border border-line px-[11px] text-[12px] font-medium text-secondary transition-colors duration-[var(--duration-fast)] hover:border-accent-strong hover:bg-accent-strong hover:text-white group-hover:border-accent-strong group-hover:bg-accent-strong group-hover:text-white disabled:opacity-50"
                    type="button"
                    disabled={Boolean(snapshot.projectBusyPath)}
                    onClick={(event) => {
                      event.stopPropagation();
                      openProject(project);
                    }}
                  >
                    {snapshot.projectBusyPath === project.path
                      ? '正在启动…'
                      : project.active
                        ? '返回会话'
                        : '打开'}
                  </button>
                </div>
              </article>
            );
          })}
          {!snapshot.projectsLoading && projects.length === 0 && query ? (
            <div className="mx-auto mt-20 max-w-[520px] rounded-2xl border border-dashed border-line-hover bg-panel p-10">
              <strong className="text-primary">没有匹配的工作区</strong>
              <p className="hint mt-2 text-[12px] text-dim">尝试搜索其他名称或路径。</p>
            </div>
          ) : null}
          {snapshot.projectsLoading ? (
            <div className="grid min-h-[50vh] place-items-center text-[13px] text-dim">
              正在加载项目…
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
