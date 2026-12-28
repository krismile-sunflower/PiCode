import { useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, Plus, X } from 'lucide-react';
import { controller } from '../../app/controller';
import type { AppSnapshot, GitChange, GitChangeArea, GitReviewScope } from '../../lib/types';
import { DiffView } from '../DiffView';
import { Select } from '../Select';

function gitChangeLabel(indexStatus: string, worktreeStatus: string): string {
  const status = `${indexStatus}${worktreeStatus}`;
  if (status.includes('A') || status === '??') return '新增';
  if (status.includes('D')) return '删除';
  if (status.includes('R')) return '重命名';
  return '修改';
}

function isStagedGitChange(change: GitChange): boolean {
  return change.indexStatus !== ' ' && change.indexStatus !== '?';
}

function isUnstagedGitChange(change: GitChange): boolean {
  return (change.indexStatus === '?' && change.worktreeStatus === '?') || change.worktreeStatus !== ' ';
}

function gitChangePaths(change: GitChange): string[] {
  return change.originalPath ? [change.originalPath, change.path] : [change.path];
}

function gitAreaChangeLabel(change: GitChange, area: GitChangeArea): string {
  if (area === 'unstaged' && change.indexStatus === '?' && change.worktreeStatus === '?') return '新增';
  return area === 'staged'
    ? gitChangeLabel(change.indexStatus, ' ')
    : gitChangeLabel(' ', change.worktreeStatus);
}

const SCOPES: Array<[GitReviewScope, string, string]> = [
  ['unstaged', '未暂存', '工作区里尚未暂存的改动'],
  ['staged', '已暂存', '暂存区中等待提交的改动'],
  ['head', '未提交', '相对上一次提交的全部改动'],
  ['base', '与基线分支比', '相对所选分支的全部改动'],
  ['turn', '本轮改动', '相对本轮任务开始时的快照'],
];

function reviewScopeLabel(scope: GitReviewScope, area: GitChangeArea | null, baseRef: string): string {
  if (scope === 'head') return '相对 HEAD';
  if (scope === 'base') return `相对 ${baseRef || '基线分支'}`;
  if (scope === 'turn') return '本轮改动';
  return area === 'staged' ? '暂存区' : '工作区';
}

export function ChangesView({ snapshot }: { snapshot: AppSnapshot }) {
  const git = snapshot.gitStatus;
  const selected = snapshot.selectedGitPath;
  const selectedArea = snapshot.selectedGitArea;
  const changeCount = git?.changes.length || 0;
  const stagedChanges = (git?.changes || []).filter(isStagedGitChange);
  const unstagedChanges = (git?.changes || []).filter(isUnstagedGitChange);
  const [commitMessage, setCommitMessage] = useState('');
  const [gitAction, setGitAction] = useState<'pull' | 'commit' | 'push' | 'stage' | 'unstage' | null>(null);
  const busy = snapshot.gitLoading || Boolean(gitAction);
  const rangeScope = snapshot.gitReviewScope === 'base' || snapshot.gitReviewScope === 'turn';
  const hunkActions = rangeScope
    ? []
    : [
        ...(selectedArea === 'staged'
          ? [
              {
                label: '取消暂存',
                title: '把这一段从暂存区移除',
                run: (patch: string) => void controller.applyGitPatch(patch, { cached: true, reverse: true }),
              },
            ]
          : [
              {
                label: '暂存',
                title: '只暂存这一段',
                run: (patch: string) => void controller.applyGitPatch(patch, { cached: true }),
              },
              {
                label: '撤销',
                title: '丢弃这一段改动（不可恢复）',
                run: (patch: string) => void controller.applyGitPatch(patch, { reverse: true }),
              },
            ]),
      ];

  const runGitAction = async (
    action: 'pull' | 'commit' | 'push' | 'stage' | 'unstage',
    operation: () => Promise<boolean>,
  ) => {
    setGitAction(action);
    try {
      const completed = await operation();
      if (completed && action === 'commit') setCommitMessage('');
    } finally {
      setGitAction(null);
    }
  };

  const renderChange = (change: GitChange, area: GitChangeArea) => {
    const label = gitAreaChangeLabel(change, area);
    const active = selected === change.path && selectedArea === area;
    const actionLabel = area === 'staged' ? `取消暂存 ${change.path}` : `暂存 ${change.path}`;
    return (
      <div
        className={`group flex items-center border-b border-b-[color-mix(in_srgb,var(--border)_72%,transparent)] bg-transparent hover:bg-glass-hover${
          active ? ' bg-glass-hover' : ''
        }`}
        key={`${area}:${change.path}`}
      >
        <button
          className="flex min-w-0 flex-1 items-start gap-2.5 border-0 bg-transparent py-[11px] pl-[13px] pr-2 text-left text-secondary cursor-pointer group-hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
          type="button"
          onClick={() => void controller.selectGitChange(change.path, area)}
        >
          <span
            className={`min-w-[30px] flex-none pt-px text-[12px] font-medium ${
              label === '新增'
                ? 'text-success'
                : label === '删除'
                  ? 'text-error'
                  : label === '重命名'
                    ? 'text-accent'
                    : 'text-warning'
            }`}
          >
            {label}
          </span>
          <span className="flex min-w-0 flex-col gap-[3px]">
            <strong className="overflow-hidden font-mono text-[12px] leading-[1.35] text-ellipsis whitespace-nowrap">
              {change.path}
            </strong>
            {change.originalPath ? (
              <small className="overflow-hidden text-[12px] text-dim text-ellipsis whitespace-nowrap">
                {change.originalPath}
                <ArrowRight size={10} className="mx-1 inline-block align-[-1px]" aria-hidden="true" />
                {change.path}
              </small>
            ) : null}
          </span>
        </button>
        <button
          className="mr-2 grid h-7 w-7 flex-none place-items-center rounded-md border border-transparent bg-transparent p-0 text-dim opacity-70 cursor-pointer enabled:hover:border-line-hover enabled:hover:bg-elevated enabled:hover:text-accent-text enabled:hover:opacity-100 disabled:cursor-not-allowed disabled:opacity-30"
          type="button"
          aria-label={actionLabel}
          title={actionLabel}
          disabled={busy}
          onClick={() =>
            void runGitAction(area === 'staged' ? 'unstage' : 'stage', () =>
              area === 'staged'
                ? controller.unstageGit(gitChangePaths(change))
                : controller.stageGit(gitChangePaths(change)),
            )
          }
        >
          {area === 'staged' ? <X size={13} /> : <Plus size={13} />}
        </button>
      </div>
    );
  };

  return (
    <section className="absolute inset-x-0 top-(--header-height) bottom-0 z-20 overflow-auto bg-canvas pt-[26px] pb-12 px-[clamp(16px,3vw,36px)] max-compact:pt-[30px] max-compact:pb-[50px] max-compact:px-[14px]">
      <div className="pane-header gap-[18px]">
        <div className="pane-header-copy">
          <span className="eyebrow">工作区</span>
          <h2>变更审阅</h2>
          <p className="pane-header-subtitle">
            按范围审阅改动，可逐段暂存/撤销，也可逐行留下意见后交给 Pi 修改。
          </p>
        </div>
        <div className="pane-header-actions">
          <div className="review-scope inline-flex overflow-hidden rounded-[8px] border border-line" role="group" aria-label="查看范围">
            {SCOPES.map(([scope, label, hint]) => (
              <button
                className={`border-0 border-r border-r-line bg-transparent px-2.5 py-[5px] text-[12px] text-dim last:border-r-0 enabled:hover:bg-glass-hover enabled:hover:text-primary disabled:opacity-40${
                  snapshot.gitReviewScope === scope ? ' bg-accent-subtle text-accent-text' : ''
                }`}
                type="button"
                key={scope}
                title={hint}
                disabled={scope === 'turn' && !snapshot.gitTurnBaseline}
                onClick={() => void controller.setGitReviewScope(scope)}
              >
                {label}
              </button>
            ))}
          </div>
          {snapshot.gitReviewScope === 'base' ? (
            <Select
              variant="compact"
              className="w-[160px]"
              ariaLabel="比较基线分支"
              value={snapshot.gitBaseRef}
              options={(snapshot.gitBranches.length
                ? snapshot.gitBranches
                : [snapshot.gitBaseRef].filter(Boolean)
              ).map((branch) => ({ value: branch, label: branch }))}
              onChange={(branch) => void controller.setGitReviewScope('base', branch)}
            />
          ) : null}
          <button
            className="settings-action-btn"
            type="button"
            onClick={() => void controller.loadGitStatus()}
            disabled={busy}
          >
            {snapshot.gitLoading ? '刷新中…' : '刷新'}
          </button>
          <button
            className="pane-close"
            type="button"
            aria-label="关闭变更中心"
            title="关闭变更中心"
            onClick={() => controller.returnToChat()}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {snapshot.gitError ? (
        <div className="mx-[clamp(20px,4vw,56px)] mt-6 rounded-[8px] border border-[color-mix(in_srgb,var(--error)_38%,var(--border))] bg-muted px-[15px] py-[13px] text-[12px] text-error">
          {snapshot.gitError}
        </div>
      ) : null}
      {!snapshot.gitLoading && !snapshot.gitError && git && !git.isRepository ? (
        <div className="mx-[clamp(20px,4vw,56px)] mt-6 rounded-[8px] border border-line bg-muted px-[15px] py-[13px] text-[12px] text-secondary">
          当前文件夹不是 Git 仓库。
        </div>
      ) : null}
      {git?.isRepository ? (
        <>
          <div className="mt-6 grid gap-2.5 rounded-xl border border-line bg-panel p-[13px]">
            <div className="flex min-w-0 items-center justify-between gap-3 max-compact:flex-col max-compact:items-stretch">
              <div className="flex min-w-0 flex-col gap-[3px]">
                <strong className="overflow-hidden font-mono text-[12px] leading-[1.3] font-medium text-primary text-ellipsis whitespace-nowrap">
                  {git.branch || 'HEAD'}
                </strong>
                <span className="overflow-hidden font-mono text-[12px] leading-[1.3] text-dim text-ellipsis whitespace-nowrap">
                  {git.upstream ? (
                    <>
                      {git.upstream} · <ArrowUp size={11} className="inline-block align-[-1px]" /> {git.ahead} ·{' '}
                      <ArrowDown size={11} className="inline-block align-[-1px]" /> {git.behind}
                    </>
                  ) : (
                    '尚未设置上游分支'
                  )}
                </span>
              </div>
              <div className="flex flex-none gap-[7px] max-compact:w-full max-compact:[&>button]:flex-1">
                <button
                  type="button"
                  className="min-h-8 rounded-[6px] border border-line-hover bg-elevated px-3 text-[12px] font-medium text-secondary cursor-pointer enabled:hover:border-accent enabled:hover:text-primary disabled:cursor-not-allowed disabled:opacity-45"
                  disabled={busy || !git.upstream}
                  title={git.upstream ? '仅快进拉取上游分支' : '需要先设置上游分支'}
                  onClick={() => void runGitAction('pull', () => controller.pullGit())}
                >
                  {gitAction === 'pull' ? '拉取中…' : '拉取'}
                </button>
                <button
                  type="button"
                  className="min-h-8 rounded-[6px] border border-line-hover bg-elevated px-3 text-[12px] font-medium text-secondary cursor-pointer enabled:hover:border-accent enabled:hover:text-primary disabled:cursor-not-allowed disabled:opacity-45"
                  disabled={busy}
                  onClick={() => void runGitAction('push', () => controller.pushGit())}
                >
                  {gitAction === 'push' ? '推送中…' : '推送'}
                </button>
              </div>
            </div>
            <div className="flex min-w-0 items-center justify-between gap-3 border-t border-t-line pt-2.5 max-compact:flex-col max-compact:items-stretch">
              <span className="text-[12px] text-dim">
                {stagedChanges.length} 个已暂存 · {unstagedChanges.length} 个未暂存
              </span>
              <div className="flex gap-[7px] max-compact:w-full max-compact:[&>button]:flex-1">
                <button
                  type="button"
                  className="min-h-[29px] rounded-[6px] border border-line bg-transparent px-2.5 text-[12px] text-secondary cursor-pointer enabled:hover:border-accent enabled:hover:text-primary disabled:cursor-not-allowed disabled:opacity-[0.42]"
                  disabled={busy || !unstagedChanges.length}
                  onClick={() => void runGitAction('stage', () => controller.stageAllGit())}
                >
                  全部暂存
                </button>
                <button
                  type="button"
                  className="min-h-[29px] rounded-[6px] border border-line bg-transparent px-2.5 text-[12px] text-secondary cursor-pointer enabled:hover:border-accent enabled:hover:text-primary disabled:cursor-not-allowed disabled:opacity-[0.42]"
                  disabled={busy || !stagedChanges.length}
                  onClick={() => void runGitAction('unstage', () => controller.unstageAllGit())}
                >
                  取消全部暂存
                </button>
              </div>
            </div>
            <form
              className="flex min-w-0 items-center justify-between gap-3 max-compact:flex-col max-compact:items-stretch"
              onSubmit={(event) => {
                event.preventDefault();
                if (!commitMessage.trim() || !stagedChanges.length || busy) return;
                void runGitAction('commit', () => controller.commitGit(commitMessage));
              }}
            >
              <input
                className="min-h-[34px] min-w-0 flex-1 rounded-[6px] border border-line bg-muted px-2.5 text-[12px] text-primary outline-none focus:border-accent focus:shadow-[0_0_0_3px_var(--accent-subtle)]"
                value={commitMessage}
                maxLength={500}
                disabled={busy || !stagedChanges.length}
                onChange={(event) => setCommitMessage(event.target.value)}
                placeholder={stagedChanges.length ? '输入提交说明' : '请先暂存需要提交的改动'}
                aria-label="Git 提交说明"
              />
              <button
                type="submit"
                className="flex-none min-h-8 rounded-[6px] border border-[color-mix(in_srgb,var(--accent)_48%,var(--border))] bg-accent-subtle px-3 text-[12px] font-medium text-accent-text cursor-pointer enabled:hover:border-accent enabled:hover:text-primary disabled:cursor-not-allowed disabled:opacity-45 max-compact:flex-1"
                disabled={busy || !stagedChanges.length || !commitMessage.trim()}
              >
                {gitAction === 'commit' ? '提交中…' : `提交暂存 (${stagedChanges.length})`}
              </button>
            </form>
          </div>
          <div className="mt-6 grid min-h-[min(620px,calc(100vh_-_230px))] grid-cols-[minmax(230px,31%)_minmax(0,1fr)] overflow-hidden rounded-xl border border-line bg-muted max-compact:mt-3 max-compact:grid-cols-1">
            <aside className="min-w-0 overflow-auto border-r border-r-divider bg-sidebar max-compact:max-h-[260px] max-compact:border-r-0 max-compact:border-b max-compact:border-b-divider">
              <div className="flex items-center justify-between gap-2 border-b border-b-line px-[13px] py-[13px] text-[12px] text-dim">
                <span className="overflow-hidden font-mono font-medium text-primary text-ellipsis whitespace-nowrap">
                  {git.branch || 'HEAD'}
                </span>
                <span>{changeCount ? `${changeCount} 个文件有改动` : '工作区干净'}</span>
              </div>
              <div className="flex min-h-8 items-center justify-between gap-2 border-b border-b-line bg-panel px-[13px] py-[7px] text-[12px] font-medium text-dim">
                <span>暂存的更改</span>
                <strong className="font-mono text-[12px] leading-none text-secondary">
                  {stagedChanges.length}
                </strong>
              </div>
              {stagedChanges.length ? (
                stagedChanges.map((change) => renderChange(change, 'staged'))
              ) : (
                <div className="p-[13px] text-[12px] text-dim">还没有暂存的改动。</div>
              )}
              <div className="flex min-h-8 items-center justify-between gap-2 border-b border-b-line bg-panel px-[13px] py-[7px] text-[12px] font-medium text-dim">
                <span>更改</span>
                <strong className="font-mono text-[12px] leading-none text-secondary">
                  {unstagedChanges.length}
                </strong>
              </div>
              {unstagedChanges.length ? (
                unstagedChanges.map((change) => renderChange(change, 'unstaged'))
              ) : (
                <div className="p-[13px] text-[12px] text-dim">没有未暂存的改动。</div>
              )}
            </aside>
            <article className="flex min-w-0 flex-col bg-muted">
              {!selected ? (
                <div className="p-[22px] text-[12px] text-dim">选择左侧文件以查看 diff。</div>
              ) : null}
              {snapshot.gitDiffLoading ? (
                <div className="p-[22px] text-[12px] text-dim">正在读取 diff…</div>
              ) : null}
              {selected && !snapshot.gitDiffLoading && snapshot.gitDiff ? (
                <>
                  <div className="flex justify-between gap-3 border-b border-b-line px-4 py-[13px] text-[12px] text-dim">
                    <strong className="overflow-hidden font-mono text-primary text-ellipsis whitespace-nowrap">
                      {snapshot.gitDiff.path}
                    </strong>
                    <span>
                      {reviewScopeLabel(snapshot.gitReviewScope, selectedArea, snapshot.gitBaseRef)}
                    </span>
                  </div>
                  {snapshot.gitDiff.diff ? (
                    <DiffView
                      diff={snapshot.gitDiff.diff}
                      className="m-0 flex-1 overflow-auto p-4 font-mono text-[12px] leading-[1.6] text-secondary whitespace-pre-wrap"
                      hunkActions={hunkActions}
                      onComment={(line, text) =>
                        controller.addReviewComment({
                          path: snapshot.gitDiff?.path || selected,
                          line: line.line,
                          side: line.side,
                          code: line.code,
                          text,
                        })
                      }
                    />
                  ) : (
                    <div className="p-[22px] text-[12px] text-dim">
                      新建的未跟踪文件或二进制文件没有可展示的文本 diff。
                    </div>
                  )}
                </>
              ) : null}
              {snapshot.reviewComments.length ? (
                <div className="shrink-0 border-t border-line bg-panel px-3.5 py-2.5" aria-label="审阅意见">
                  <div className="mb-2 flex items-center justify-between gap-2 text-[12px] text-primary">
                    <strong>审阅意见 {snapshot.reviewComments.length}</strong>
                    <div className="flex gap-2">
                      <button
                        className="settings-action-btn"
                        type="button"
                        onClick={() => controller.clearReviewComments()}
                      >
                        清空
                      </button>
                      <button
                        className="settings-action-btn primary"
                        type="button"
                        onClick={() => controller.sendReviewComments()}
                      >
                        交给 Pi 修改
                      </button>
                    </div>
                  </div>
                  {snapshot.reviewComments.map((comment) => (
                    <div className="flex items-start gap-2 py-1 text-[12px] text-secondary" key={comment.id}>
                      <span className="shrink-0 font-mono text-[12px] text-dim">
                        {comment.path}:{comment.line}
                      </span>
                      <span className="min-w-0 flex-1">{comment.text}</span>
                      <button
                        className="icon-btn"
                        type="button"
                        aria-label="删除这条意见"
                        onClick={() => controller.removeReviewComment(comment.id)}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </article>
          </div>
        </>
      ) : null}
    </section>
  );
}
