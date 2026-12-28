import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { X } from 'lucide-react';
import { controller } from '../../app/controller';
import { notify } from '../../app/controller-contracts';
import { availableThinkingLevels } from '../../lib/reasoning';
import { applyTheme, getCurrentTheme, themes } from '../../lib/theme';
import { thinkingLevelLabel } from '../../lib/thinking';
import type { AppSnapshot, ThemeId } from '../../lib/types';
import { basename } from '../../lib/utils';
import { confirmDialog } from '../ConfirmDialog';
import { Select } from '../Select';
import { AuthProvidersSection } from '../auth/AuthProvidersSection';
import { ModelRoutingSection, ModelsProvidersSection } from './ModelsSettingsSection';
import { WorkMemorySection } from './WorkMemorySection';
import { runtimeSource, SETTINGS_SECTIONS, Toggle } from './shared';

function AppUpdateSection({ snapshot }: { snapshot: AppSnapshot }) {
  const update = snapshot.appUpdate;
  const [endpoint, setEndpoint] = useState('');
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (window.tauDesktop.isTauri && !snapshot.appUpdate) void controller.checkAppUpdate(true);
  }, [snapshot.appUpdate]);

  useEffect(() => {
    if (!editing) setEndpoint(String(snapshot.settings?.updateEndpoint || update?.endpoint || ''));
  }, [editing, snapshot.settings?.updateEndpoint, update?.endpoint]);

  return (
    <div className="pane-section">
      <div className="pane-section-head">
        <div>
          <div className="pane-section-title">PiCode 应用更新</div>
          <p className="pane-section-note">
            安装包会用内置公钥校验签名后再执行；未通过校验的更新不会被安装。
          </p>
        </div>
        <div className="pane-section-actions">
          <button
            className="settings-action-btn"
            type="button"
            disabled={!window.tauDesktop.isTauri || snapshot.appUpdateChecking}
            onClick={() => void controller.checkAppUpdate()}
          >
            {snapshot.appUpdateChecking ? '检查中…' : '检查更新'}
          </button>
          <button
            className="settings-action-btn primary"
            type="button"
            disabled={!window.tauDesktop.isTauri || snapshot.appUpdateChecking || !update?.available}
            onClick={() =>
              void confirmDialog({
                title: `安装 PiCode ${update?.newVersion}？`,
                message: 'Windows 会在安装后自动重启；macOS / Linux 需要手动重新打开。',
                confirmLabel: '下载并安装',
              }).then((ok) => {
                if (ok) void controller.installAppUpdate();
              })
            }
          >
            安装更新
          </button>
        </div>
      </div>

      <div className="settings-kv-grid">
        <div className="settings-kv">
          <span className="settings-kv-label">当前版本</span>
          <span className="settings-kv-value">{update?.currentVersion || '未知'}</span>
        </div>
        <div className="settings-kv">
          <span className="settings-kv-label">可用版本</span>
          <span
            className={`settings-kv-value ${
              update?.available ? 'text-warning!' : update?.configured ? 'text-success!' : ''
            }`}
          >
            {update?.available
              ? `${update.newVersion} · 可更新`
              : update?.configured
                ? '已是最新'
                : '未配置更新通道'}
          </span>
        </div>
      </div>
      {update?.notes ? (
        <div className="mt-0.5 overflow-hidden rounded-lg border border-line bg-muted px-2.5 py-[9px] font-mono text-[12px] leading-[1.5] text-dim text-ellipsis whitespace-nowrap">
          {update.notes}
        </div>
      ) : null}
      {update?.error ? (
        <div className="mt-[9px] rounded-lg border border-[color-mix(in_srgb,var(--warning)_28%,var(--border))] bg-[color-mix(in_srgb,var(--warning)_7%,transparent)] px-2.5 py-2 text-[12px] text-warning">
          {update.error}
        </div>
      ) : null}

      <div className="settings-endpoint-row">
        <input
          className="settings-text-input"
          value={endpoint}
          placeholder="发布源地址，例如 https://example.com/picode/{{target}}/{{arch}}/{{current_version}}"
          aria-label="应用更新发布源地址"
          onFocus={() => setEditing(true)}
          onChange={(event) => setEndpoint(event.target.value)}
        />
        <button
          className="settings-action-btn"
          type="button"
          disabled={!window.tauDesktop.isTauri}
          onClick={() => {
            setEditing(false);
            void controller.setUpdateEndpoint(endpoint);
          }}
        >
          保存
        </button>
      </div>
      <p className="settings-help">
        地址需返回 Tauri updater 的 JSON 清单。签名公钥在 tauri.conf.json 的 plugins.updater.pubkey 中配置，留空则无法安装更新。
      </p>
    </div>
  );
}

function WorktreeSection({ snapshot }: { snapshot: AppSnapshot }) {
  const projectPath = snapshot.workspace.noFolder ? '' : snapshot.workspace.path;

  useEffect(() => {
    if (projectPath) void controller.loadWorktrees();
  }, [projectPath]);

  if (!projectPath) return null;

  return (
    <div className="pane-section">
      <div className="pane-section-head">
        <div>
          <div className="pane-section-title">隔离副本（worktree）</div>
          <p className="pane-section-note">
            每个副本是仓库的独立检出，用于并行任务；审阅后再把改动合并回主检出。
          </p>
        </div>
        <div className="pane-section-actions">
          <button
            className="settings-action-btn"
            type="button"
            onClick={() => void controller.loadWorktrees()}
          >
            刷新
          </button>
        </div>
      </div>
      {snapshot.worktrees.length ? (
        snapshot.worktrees.map((worktree) => (
          <div
            className="flex items-center justify-between gap-3 border-b border-b-line py-2 last:border-b-0"
            key={worktree.path}
          >
            <div className="flex min-w-0 flex-col">
              <strong className="text-[12px] text-primary">
                {worktree.name}
                {worktree.hasChanges ? (
                  <span className="text-[12px] text-warning"> · 有未提交改动</span>
                ) : null}
              </strong>
              <span
                className="overflow-hidden text-[12px] text-dim text-ellipsis whitespace-nowrap"
                title={worktree.path}
              >
                {worktree.path}
              </span>
            </div>
            <div className="pane-section-actions">
              <button
                className="settings-action-btn"
                type="button"
                onClick={() => void controller.launchProject(worktree.path)}
              >
                打开
              </button>
              <button
                className="settings-action-btn danger"
                type="button"
                onClick={() =>
                  void confirmDialog({
                    title: `移除隔离副本 ${worktree.name}？`,
                    message: worktree.hasChanges
                      ? '该副本仍有未提交改动，移除会一并丢弃。'
                      : '副本目录会被删除，仓库主检出不受影响。',
                    detail: worktree.path,
                    confirmLabel: worktree.hasChanges ? '丢弃并移除' : '移除',
                  }).then((ok) => {
                    if (ok) void controller.removeWorktree(worktree.path, worktree.hasChanges);
                  })
                }
              >
                移除
              </button>
            </div>
          </div>
        ))
      ) : (
        <div className="settings-help">
          还没有隔离副本。在会话栏「+」旁的菜单里选择「独立副本」即可创建。
        </div>
      )}
    </div>
  );
}

function ProjectInstructionsSection({ snapshot }: { snapshot: AppSnapshot }) {
  const [content, setContent] = useState('');
  const [loaded, setLoaded] = useState('');
  const [path, setPath] = useState('');
  const [state, setState] = useState<'idle' | 'loading' | 'saving'>('idle');
  const [error, setError] = useState('');
  const projectPath = snapshot.workspace.noFolder ? '' : snapshot.workspace.path;

  useEffect(() => {
    if (!projectPath || !window.tauDesktop.isTauri) {
      setContent('');
      setLoaded('');
      setPath('');
      return;
    }
    let cancelled = false;
    setState('loading');
    void invoke<{ path: string; exists: boolean; content: string }>('read_project_instructions', {
      path: projectPath,
    })
      .then((result) => {
        if (cancelled) return;
        setContent(result.content);
        setLoaded(result.content);
        setPath(result.path);
        setError('');
      })
      .catch((cause) => !cancelled && setError(String(cause)))
      .finally(() => !cancelled && setState('idle'));
    return () => {
      cancelled = true;
    };
  }, [projectPath]);

  const save = async () => {
    if (!projectPath) return;
    setState('saving');
    try {
      const result = await invoke<{ path: string; content: string }>('write_project_instructions', {
        request: { path: projectPath, content },
      });
      setLoaded(result.content);
      setPath(result.path);
      setError('');
      notify('已保存 AGENTS.md', result.path, 'success');
    } catch (cause) {
      setError(String(cause));
      notify('保存失败', String(cause), 'error');
    } finally {
      setState('idle');
    }
  };

  if (!projectPath) {
    return (
      <div className="pane-section">
        <div className="pane-section-head">
          <div>
            <div className="pane-section-title">项目指令</div>
            <p className="pane-section-note">打开一个本地项目后，可以在这里维护随仓库走的 AGENTS.md。</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pane-section">
      <div className="pane-section-head">
        <div>
          <div className="pane-section-title">项目指令 · AGENTS.md</div>
          <p className="pane-section-note">
            写给在这个仓库工作的所有 Agent：约定、禁区、验证方式。保存后对新一轮任务生效。
          </p>
        </div>
        <div className="pane-section-actions">
          <button
            className="settings-action-btn primary"
            type="button"
            disabled={state !== 'idle' || content === loaded}
            onClick={() => void save()}
          >
            {state === 'saving' ? '保存中…' : content === loaded ? '已保存' : '保存'}
          </button>
        </div>
      </div>
      {path ? (
        <div className="settings-meta-chip" title={path}>
          <span className="flex-none text-[12px] font-medium text-dim">文件</span>
          <span className="min-w-0 overflow-hidden font-mono text-[12px] leading-[1.4] text-secondary text-ellipsis whitespace-nowrap">
            {path}
          </span>
        </div>
      ) : null}
      {error ? (
        <div className="mt-[9px] rounded-lg border border-[color-mix(in_srgb,var(--warning)_28%,var(--border))] bg-[color-mix(in_srgb,var(--warning)_7%,transparent)] px-2.5 py-2 text-[12px] text-warning">
          {error}
        </div>
      ) : null}
      <textarea
        className="mt-2 min-h-[260px] w-full resize-y rounded-[8px] border border-line bg-[var(--code-bg)] p-3 text-[12px] leading-[1.65] text-[var(--code-fg)] outline-0 [font-family:var(--app-font-mono)] [tab-size:2] focus:border-accent"
        value={content}
        spellCheck={false}
        disabled={state === 'loading'}
        placeholder={'# 项目约定\n\n- 运行测试：pnpm test\n- 不要修改 dist/\n'}
        onChange={(event) => setContent(event.target.value)}
      />
    </div>
  );
}

type SettingsSection = (typeof SETTINGS_SECTIONS)[number][0];
const SETTINGS_SECTION_KEY = 'pi-studio:settings-section';

function initialSettingsSection(): SettingsSection {
  const saved = localStorage.getItem(SETTINGS_SECTION_KEY);
  return SETTINGS_SECTIONS.some(([id]) => id === saved) ? (saved as SettingsSection) : 'appearance';
}

export function SettingsView({ snapshot }: { snapshot: AppSnapshot }) {
  const [theme, setTheme] = useState<ThemeId>(() => getCurrentTheme());
  const [section, setSection] = useState<SettingsSection>(initialSettingsSection);
  const info = snapshot.runtimeInfo;
  const canUpdate = Boolean(info?.canUpdateSystem || info?.canUpdateBundled);
  const current = SETTINGS_SECTIONS.find(([id]) => id === section) || SETTINGS_SECTIONS[0];

  const selectSection = (next: SettingsSection) => {
    setSection(next);
    localStorage.setItem(SETTINGS_SECTION_KEY, next);
  };

  return (
    <section className="absolute inset-x-0 top-(--header-height) bottom-0 z-20 overflow-auto bg-canvas bg-[image:var(--canvas-aura)] pt-[26px] pb-12 px-[clamp(16px,3vw,36px)] max-compact:pt-[30px] max-compact:pb-[50px] max-compact:px-[14px]">
      <div className="pane-layout">
        <nav className="pane-nav" aria-label="设置分类">
          <div className="pane-nav-title">设置</div>
          {SETTINGS_SECTIONS.map(([id, label, , SectionIcon]) => (
            <button
              className={`pane-nav-item justify-start!${
                section === id
                  ? ' bg-accent-subtle! text-accent-text! [font-weight:500]! before:absolute! before:inset-y-[7px]! before:left-0! before:w-0.5! before:rounded-r-[2px]! before:bg-accent! before:content-[""] max-narrow:border-[color-mix(in_srgb,var(--accent)_38%,var(--border))]! max-narrow:before:hidden!'
                  : ''
              }`}
              type="button"
              key={id}
              aria-current={section === id ? 'page' : undefined}
              onClick={() => selectSection(id)}
            >
              <SectionIcon
                size={14}
                className={`flex-none ${section === id ? 'text-accent-text' : 'text-dim'}`}
                aria-hidden="true"
              />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="pane-content">
          <div className="pane-header">
            <div className="pane-header-copy">
              <h2>{current[1]}</h2>
              <p className="pane-header-subtitle">{current[2]}</p>
            </div>
            <div className="pane-header-actions">
              <button
                className="pane-close"
                type="button"
                aria-label="关闭设置"
                title="关闭设置"
                onClick={() => controller.returnToChat()}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {section === 'appearance' ? (
            <div className="pane-section">
              <div className="flex items-start justify-between gap-6 max-wide:flex-col max-wide:gap-3.5">
                <div className="w-[240px] flex-none max-wide:w-full">
                  <div className="pane-section-title">主题</div>
                  <p className="pane-section-note">切换后立即生效，并同步桌面端窗口标题栏。</p>
                </div>
                <div className="theme-grid">
                  {(Object.entries(themes) as Array<[ThemeId, (typeof themes)[ThemeId]]>).map(
                    ([id, value]) => (
                      <button
                        className={`theme-swatch${theme === id ? ' active' : ''}`}
                        data-label={`${value.name} · ${value.description}`}
                        aria-label={`切换为${value.name}主题`}
                        aria-pressed={theme === id}
                        type="button"
                        key={id}
                        onClick={() => {
                          setTheme(applyTheme(id));
                        }}
                      >
                        <span
                          className="theme-preview"
                          style={{ background: value.colors[0] }}
                          aria-hidden="true"
                        >
                          <span className="theme-preview-chrome" style={{ background: value.colors[1] }}>
                            <i />
                            <i />
                            <i />
                          </span>
                          <span className="theme-preview-body">
                            <span className="theme-preview-side" style={{ background: value.colors[1] }} />
                            <span className="theme-preview-main">
                              <span
                                className="theme-preview-line"
                                style={{ background: value.colors[2], width: '46%' }}
                              />
                              <span
                                className="theme-preview-line"
                                style={{
                                  background: `color-mix(in srgb, ${value.colors[2]} 26%, transparent)`,
                                  width: '78%',
                                }}
                              />
                              <span
                                className="theme-preview-line"
                                style={{
                                  background: `color-mix(in srgb, ${value.colors[3]} 55%, transparent)`,
                                  width: '30%',
                                }}
                              />
                            </span>
                          </span>
                        </span>
                      </button>
                    ),
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {section === 'agent' ? (
            <div className="pane-section">
              <div className="pane-section-head">
                <div>
                  <div className="pane-section-title">对话行为</div>
                  <p className="pane-section-note">这些设置立即应用到当前会话。</p>
                </div>
              </div>
              <div className="settings-row">
                <span className="settings-label">自动压缩上下文</span>
                <Toggle
                  enabled={snapshot.autoCompactionEnabled}
                  label="自动压缩上下文"
                  onChange={(enabled) => void controller.setAutoCompaction(enabled)}
                />
              </div>
              <div className="settings-row">
                <span className="settings-label">思考级别</span>
                <Select
                  variant="compact"
                  className="w-[110px] font-mono"
                  ariaLabel="思考级别"
                  value={snapshot.thinkingLevel}
                  options={availableThinkingLevels(
                    snapshot.currentModelProvider !== 'unknown'
                      ? snapshot.currentModelProvider
                      : snapshot.defaultProvider,
                    snapshot.currentModelId,
                    snapshot.modelsConfig,
                  ).map((level) => ({ value: level, label: thinkingLevelLabel(level) }))}
                  onChange={(level) => void controller.setThinkingLevel(level)}
                />
              </div>
              <div className="settings-row">
                <span className="settings-label">显示思考过程</span>
                <Toggle
                  enabled={snapshot.showThinking}
                  label="显示思考过程"
                  onChange={(enabled) => controller.setShowThinking(enabled)}
                />
              </div>
            </div>
          ) : null}

          {section === 'memory' ? <WorkMemorySection snapshot={snapshot} /> : null}
          {section === 'instructions' ? <ProjectInstructionsSection snapshot={snapshot} /> : null}
          {section === 'instructions' ? <WorktreeSection snapshot={snapshot} /> : null}

          {section === 'permissions' ? (
            <div className="pane-section">
              <div className="pane-section-head">
                <div>
                  <div className="pane-section-title">工具执行权限</div>
                  <p className="pane-section-note">
                    控制 Pi 读取、修改文件和运行命令时的授权方式；变更会立即应用到当前会话。串联命令、高危操作与敏感文件修改不会加入会话级自动放行。
                  </p>
                </div>
              </div>
              <div className="permission-mode-grid" role="radiogroup" aria-label="Pi 工具执行权限">
                {(
                  [
                    ['ask', '请求确认', '读取和搜索自动允许；修改文件或执行命令前询问。'],
                    ['read-only', '只读', '仅允许读取、搜索和列出文件；阻止修改及命令执行。'],
                    ['full-access', '完全访问', '不显示确认，直接执行 Pi 的全部工具操作。'],
                  ] as const
                ).map(([mode, title, description]) => {
                  const active = (snapshot.settings?.permissionMode || 'ask') === mode;
                  return (
                    <button
                      className={`permission-mode-card${active ? ' active' : ''}${
                        mode === 'full-access' ? ' caution' : ''
                      }`}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      key={mode}
                      disabled={!window.tauDesktop.isTauri || !snapshot.settings}
                      onClick={() => {
                        if (mode === 'full-access' && !active) {
                          void confirmDialog({
                            title: '切换到「完全访问」权限？',
                            message:
                              '开启后，Pi 修改文件和执行终端命令时将不再弹窗确认，请确保当前工作区可信。',
                            confirmLabel: '启用完全访问',
                          }).then((ok) => {
                            if (ok) void controller.setPermissionMode(mode);
                          });
                          return;
                        }
                        void controller.setPermissionMode(mode);
                      }}
                    >
                      <span className="permission-mode-title">{title}</span>
                      <span className="permission-mode-description">{description}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-4 flex items-center justify-between gap-[18px] border-t border-t-line pt-[15px] max-compact:flex-col max-compact:items-start">
                <div className="flex min-w-0 flex-col gap-1">
                  <strong className="text-[12px] text-primary">当前项目可信任</strong>
                  <span
                    className="overflow-hidden text-[12px] leading-[1.45] text-dim text-ellipsis whitespace-nowrap"
                    title={snapshot.workspace.path || undefined}
                  >
                    {snapshot.workspace.noFolder || !snapshot.workspace.path
                      ? '无文件夹会话不加载项目级 .pi 资源。'
                      : '可信任后，Pi 可加载此项目中的 .pi 设置、扩展与技能。'}
                  </span>
                </div>
                {snapshot.workspace.noFolder || !snapshot.workspace.path ? null : (() => {
                  const trusted = (snapshot.settings?.trustedProjectPaths || []).includes(
                    snapshot.workspace.path,
                  );
                  return (
                    <button
                      className={`settings-action-btn${trusted ? ' danger' : ' primary'}`}
                      type="button"
                      onClick={() =>
                        void controller.setProjectTrusted(snapshot.workspace.path, !trusted)
                      }
                    >
                      {trusted ? '撤销可信任' : '信任此项目'}
                    </button>
                  );
                })()}
              </div>
              {!snapshot.workspace.noFolder && snapshot.workspace.path ? (
                <p className="settings-help">项目可信任变更会在下次启动该项目的 Pi 会话时生效。</p>
              ) : null}
              <div className="mt-4 border-t border-t-line pt-[15px]">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <strong className="text-[12px] text-primary">
                    已信任项目列表（{(snapshot.settings?.trustedProjectPaths || []).length}）
                  </strong>
                  <span className="text-[12px] text-dim">
                    可随时撤销任意历史项目的 .pi 自动加载权限
                  </span>
                </div>
                {(snapshot.settings?.trustedProjectPaths || []).length ? (
                  <div className="flex flex-col gap-1.5">
                    {(snapshot.settings?.trustedProjectPaths || []).map((projectPath) => {
                      const isCurrent =
                        !snapshot.workspace.noFolder && snapshot.workspace.path === projectPath;
                      return (
                        <div
                          className="flex items-center justify-between gap-3 rounded-[8px] border border-line bg-muted px-3 py-2"
                          key={projectPath}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <strong className="truncate text-[12px] font-medium text-primary">
                                {basename(projectPath) || projectPath}
                              </strong>
                              {isCurrent ? <span className="catalog-tag ok">当前项目</span> : null}
                            </div>
                            <div
                              className="mt-0.5 truncate font-mono text-[12px] text-dim"
                              title={projectPath}
                            >
                              {projectPath}
                            </div>
                          </div>
                          <button
                            className="settings-action-btn danger min-h-[28px]! px-2.5! text-[12px]!"
                            type="button"
                            onClick={() => void controller.setProjectTrusted(projectPath, false)}
                          >
                            撤销
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-[8px] border border-dashed border-line px-3 py-2.5 text-[12px] text-dim">
                    还没有已信任的项目。所有项目默认忽略仓库内的 .pi 扩展与脚本。
                  </div>
                )}
              </div>
              <div className="mt-4 flex items-center justify-between gap-[18px] border-t border-t-line pt-[15px] max-compact:flex-col max-compact:items-start">
                <div className="flex min-w-0 flex-col gap-1">
                  <strong className="text-[12px] text-primary">操作审计日志</strong>
                  <span className="overflow-hidden text-[12px] leading-[1.45] text-dim text-ellipsis whitespace-nowrap">
                    记录每一次工具授权、会话删除、Git 写入与运行时更新，便于事后核查。
                  </span>
                </div>
                <button
                  className="settings-action-btn"
                  type="button"
                  onClick={() => void controller.openAuditLog()}
                >
                  打开日志
                </button>
              </div>
            </div>
          ) : null}

          {section === 'models' ? <AuthProvidersSection snapshot={snapshot} /> : null}
          {section === 'models' ? <ModelRoutingSection snapshot={snapshot} /> : null}
          {section === 'models' ? <ModelsProvidersSection snapshot={snapshot} /> : null}

          {section === 'runtime' ? (
            <>
              <AppUpdateSection snapshot={snapshot} />
              <div className="pane-section">
                <div className="pane-section-head">
                  <div>
                    <div className="pane-section-title">Pi 运行时</div>
                    <p className="pane-section-note">检测版本、更新系统安装或内置 sidecar。</p>
                  </div>
                  <div className="pane-section-actions">
                    <button
                      className="settings-action-btn"
                      type="button"
                      disabled={!window.tauDesktop.isTauri || snapshot.piUpdating}
                      onClick={() => void controller.checkPiUpdate()}
                    >
                      检查更新
                    </button>
                    <button
                      className="settings-action-btn primary"
                      type="button"
                      disabled={!window.tauDesktop.isTauri || snapshot.piUpdating || !canUpdate}
                      onClick={() => void controller.updatePiRuntime()}
                    >
                      {snapshot.piUpdating ? '正在更新…' : '更新 Pi'}
                    </button>
                  </div>
                </div>

                <div className="settings-kv-grid">
                  <div className="settings-kv">
                    <span className="settings-kv-label">来源</span>
                    <span
                      className={`settings-kv-value ${
                        info?.bundled || ['system', 'override'].includes(info?.source || '')
                          ? 'text-success!'
                          : 'text-warning!'
                      }`}
                    >
                      {runtimeSource(snapshot)}
                    </span>
                  </div>
                  <div className="settings-kv">
                    <span className="settings-kv-label">当前版本</span>
                    <span className="settings-kv-value">{info?.piVersion || '不可用'}</span>
                  </div>
                  <div className="settings-kv">
                    <span className="settings-kv-label">最新版本</span>
                    <span
                      className={`settings-kv-value ${
                        info?.updateAvailable
                          ? 'text-warning!'
                          : info?.latestVersion
                            ? 'text-success!'
                            : ''
                      }`}
                    >
                      {info?.latestVersion || '未检查'}
                      {info?.updateAvailable
                        ? ' · 可更新'
                        : info?.latestVersion
                          ? ' · 已是最新'
                          : ''}
                    </span>
                  </div>
                  <div className="settings-kv">
                    <span className="settings-kv-label">Node</span>
                    <span className="settings-kv-value">{info?.nodeVersion || '不可用'}</span>
                  </div>
                  <div className="settings-kv">
                    <span className="settings-kv-label">平台</span>
                    <span className="settings-kv-value">{info?.platform || '未知'}</span>
                  </div>
                </div>

                {info?.command ? (
                  <div
                    className="mt-0.5 overflow-hidden rounded-lg border border-line bg-muted px-2.5 py-[9px] font-mono text-[12px] leading-[1.5] text-dim text-ellipsis whitespace-nowrap"
                    title={info.command}
                  >
                    {info.command}
                  </div>
                ) : null}
                {info?.error ? (
                  <div className="mt-[9px] rounded-lg border border-[color-mix(in_srgb,var(--warning)_28%,var(--border))] bg-[color-mix(in_srgb,var(--warning)_7%,transparent)] px-2.5 py-2 text-[12px] text-warning">
                    {info.error}
                  </div>
                ) : null}
                {snapshot.piUpdateMessage ? (
                  <div className="mt-[9px] rounded-lg border border-[color-mix(in_srgb,var(--warning)_28%,var(--border))] bg-[color-mix(in_srgb,var(--warning)_7%,transparent)] px-2.5 py-2 text-[12px] text-warning">
                    {snapshot.piUpdateMessage}
                  </div>
                ) : null}
                <p className="settings-help">
                  更新会停止当前 Pi 会话。系统安装走 npm 全局更新；内置版本会替换 binaries 中的 pi-package。
                </p>
              </div>

              <div className="pane-section">
                <div className="pane-section-head">
                  <div>
                    <div className="pane-section-title">桌面端</div>
                    <p className="pane-section-note">仅在桌面应用中可用。</p>
                  </div>
                </div>
                <div className="settings-row">
                  <span className="settings-label">开机自动启动</span>
                  <Toggle
                    enabled={snapshot.autostartEnabled}
                    label="开机自动启动"
                    disabled={!window.tauDesktop.isTauri}
                    onChange={(enabled) => void controller.setAutostart(enabled)}
                  />
                </div>
                <div className="settings-row">
                  <span className="settings-label">连接方式</span>
                  <button
                    className="settings-value-btn min-h-[30px] rounded-lg border border-line bg-muted px-[9px] font-mono text-[12px] leading-none text-primary cursor-pointer enabled:hover:border-line-hover enabled:hover:bg-elevated disabled:text-dim disabled:cursor-not-allowed disabled:opacity-[0.62]"
                    type="button"
                    disabled
                  >
                    {!window.tauDesktop.isTauri
                      ? 'Web 模式'
                      : window.tauDesktop.transport === 'mirror'
                        ? String(snapshot.settings?.tauPort || 3001)
                        : '原生 RPC'}
                  </button>
                </div>
                {snapshot.authConfigured ? (
                  <div className="settings-row">
                    <span className="settings-label">需要登录</span>
                    <Toggle
                      enabled={snapshot.authEnabled}
                      label="需要登录"
                      onChange={(enabled) => void controller.setAuth(enabled)}
                    />
                  </div>
                ) : null}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}
