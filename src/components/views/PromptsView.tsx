import { useState } from 'react';
import { RotateCw, Search } from 'lucide-react';
import { controller } from '../../app/controller';
import { DEFAULT_OPTIMIZE_INSTRUCTION, readOptimizeTemplatePref } from '../../lib/prompt-optimizer';
import type { AppSnapshot, PiPromptTemplate } from '../../lib/types';
import { confirmDialog } from '../ConfirmDialog';
import { Select } from '../Select';

const emptyPromptDraft = {
  scope: 'user' as 'user' | 'project',
  name: '',
  description: '',
  argumentHint: '',
  body: '',
  optimize: false,
  originalPath: '',
};

function scopeLabel(scope: string): string {
  return ({ user: '全局', project: '项目', package: '软件包' } as Record<string, string>)[scope] || scope;
}

function PromptRow({
  template,
  busy,
  inUse,
  onEdit,
  onDelete,
}: {
  template: PiPromptTemplate;
  busy: boolean;
  inUse?: boolean;
  onEdit(): void;
  onDelete(): void;
}) {
  return (
    <div className="catalog-row">
      <div className="catalog-main">
        <div className="catalog-title-row">
          <div className="catalog-name font-mono text-[12px]">/{template.name}</div>
          {inUse ? <span className="flex-none font-mono text-[12px] text-accent-text">使用中</span> : null}
          {template.argumentHint ? (
            <span className="flex-none font-mono text-[12px] text-accent-text">{template.argumentHint}</span>
          ) : null}
          <span className={`catalog-tag${template.editable ? '' : ' warn'}`}>
            {scopeLabel(template.scope)}
          </span>
        </div>
        <div className="catalog-description">{template.description || '该模板没有提供描述。'}</div>
        <div className="catalog-meta">
          <span className="catalog-meta-item" title={template.filePath}>
            {template.filePath}
          </span>
          {template.scope === 'package' ? (
            <span className="catalog-meta-item">{template.origin}</span>
          ) : null}
        </div>
      </div>
      <div className="catalog-actions">
        <button className="catalog-action" type="button" onClick={onEdit}>
          {template.editable ? '编辑' : '查看'}
        </button>
        {template.editable ? (
          <button
            className="catalog-action danger"
            type="button"
            disabled={busy}
            onClick={() => {
              void confirmDialog({
                title: `删除提示模板 /${template.name}？`,
                detail: template.filePath,
              }).then((ok) => {
                if (ok) onDelete();
              });
            }}
          >
            删除
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function PromptsView({
  snapshot,
  mode = 'prompts',
}: {
  snapshot: AppSnapshot;
  mode?: 'prompts' | 'optimize';
}) {
  const [draft, setDraft] = useState<typeof emptyPromptDraft | null>(null);
  const [readOnlyPath, setReadOnlyPath] = useState('');
  const [query, setQuery] = useState('');
  const templates = snapshot.prompts?.templates || [];
  const projectDir = snapshot.prompts?.projectDir;
  const optimizeCount = templates.filter((template) => template.optimize).length;
  const ownTemplates =
    mode === 'optimize'
      ? templates.filter((template) => template.optimize)
      : templates.filter((template) => !template.optimize);
  const visible = ownTemplates.filter((template) => {
    const needle = query.trim().toLowerCase();
    return !needle || `${template.name} ${template.description}`.toLowerCase().includes(needle);
  });
  const activeOptimizer = mode === 'optimize' ? readOptimizeTemplatePref() : '';
  const promptSummary = [
    snapshot.prompts
      ? `显示 ${visible.length} / ${ownTemplates.length} 个${mode === 'optimize' ? '优化模板' : '提示模板'}`
      : '正在加载提示模板…',
    mode === 'prompts' && optimizeCount ? `${optimizeCount} 个输入优化模板在「输入优化」页管理` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const openEditor = (template?: PiPromptTemplate) => {
    setReadOnlyPath(template && !template.editable ? template.filePath : '');
    setDraft(
      template
        ? {
            scope: template.scope === 'project' ? 'project' : 'user',
            name: template.name,
            description: template.description,
            argumentHint: template.argumentHint || '',
            body: template.body,
            optimize: template.optimize === true,
            originalPath: template.editable ? template.filePath : '',
          }
        : { ...emptyPromptDraft, optimize: mode === 'optimize' },
    );
  };

  const save = async () => {
    if (!draft) return;
    const saved = await controller.savePrompt({
      scope: draft.scope,
      name: draft.name,
      description: draft.description,
      argumentHint: draft.argumentHint,
      body: draft.body,
      optimize: mode === 'optimize' || draft.optimize,
      originalPath: draft.originalPath,
    });
    if (saved) setDraft(null);
  };

  if (draft) {
    const readOnly = Boolean(readOnlyPath);
    return (
      <section className="pane-section">
        <div className="pane-section-head">
          <div>
            <div className="pane-section-title">
              {readOnly
                ? `查看 /${draft.name}`
                : draft.originalPath
                  ? `编辑 /${draft.name}`
                  : mode === 'optimize'
                    ? '新建输入优化模板'
                    : '新建提示模板'}
            </div>
            <p className="pane-section-note">
              {readOnly
                ? `该模板来自${scopeLabel(
                    templates.find((item) => item.filePath === readOnlyPath)?.scope || 'package',
                  )}，只能查看。`
                : mode === 'optimize'
                  ? '正文即改写指令：正文中的 {{input}} 会被替换为输入框当前内容，未使用时输入会自动附在正文之后。'
                  : '文件名即命令名。正文支持 $1、$@/$ARGUMENTS、${1:-默认值} 与 ${@:2} 等参数占位符。'}
            </p>
          </div>
          <button className="settings-action-btn" type="button" onClick={() => setDraft(null)}>
            返回列表
          </button>
        </div>
        <div className="prompt-editor">
          <label className="prompt-field">
            <span>命令名</span>
            <input
              className="settings-text-input font-mono"
              value={draft.name}
              disabled={readOnly}
              placeholder="review"
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            />
            <small>调用方式：/{draft.name.trim().replace(/^\//, '') || 'name'}</small>
          </label>
          <div className="prompt-field">
            <span>保存位置</span>
            <Select
              ariaLabel="保存位置"
              value={draft.scope}
              disabled={readOnly}
              options={[
                { value: 'user', label: `全局 · ${snapshot.prompts?.userDir || '~/.pi/agent/prompts'}` },
                {
                  value: 'project',
                  disabled: !projectDir || !snapshot.prompts?.projectTrusted,
                  label: `项目 · ${
                    projectDir
                      ? snapshot.prompts?.projectTrusted
                        ? projectDir
                        : `${projectDir}（项目尚未信任）`
                      : '需要先打开一个项目'
                  }`,
                },
              ]}
              onChange={(value) => setDraft({ ...draft, scope: value as 'user' | 'project' })}
            />
          </div>
          <label className="prompt-field">
            <span>描述</span>
            <input
              className="settings-text-input disabled:cursor-default disabled:opacity-[0.68]"
              value={draft.description}
              disabled={readOnly}
              placeholder="留空时 Pi 会取正文第一行"
              onChange={(event) => setDraft({ ...draft, description: event.target.value })}
            />
          </label>
          {mode === 'prompts' ? (
            <label className="prompt-field">
              <span>参数提示</span>
              <input
                className="settings-text-input font-mono disabled:cursor-default disabled:opacity-[0.68]"
                value={draft.argumentHint}
                disabled={readOnly}
                placeholder="<必填参数> [可选参数]"
                onChange={(event) => setDraft({ ...draft, argumentHint: event.target.value })}
              />
              <small>显示在斜杠命令补全里，尖括号表示必填、方括号表示可选。</small>
            </label>
          ) : null}
          <label className="prompt-field wide">
            <span>正文</span>
            <textarea
              className="settings-text-input min-h-[220px] resize-y px-[11px] py-2.5 leading-[1.65] font-mono disabled:cursor-default disabled:opacity-[0.68]"
              value={draft.body}
              disabled={readOnly}
              rows={14}
              placeholder={
                mode === 'optimize'
                  ? '精简改写下述输入，保持原意、不要扩写：\n{{input}}'
                  : '审查已暂存的改动（`git diff --cached`），重点关注：\n- 逻辑错误\n- 安全问题'
              }
              onChange={(event) => setDraft({ ...draft, body: event.target.value })}
            />
          </label>
        </div>
        {snapshot.promptError ? (
          <div className="catalog-status border-[color-mix(in_srgb,var(--error)_28%,var(--border))]! text-error! whitespace-normal!">
            {snapshot.promptError}
          </div>
        ) : null}
        {!readOnly ? (
          <div className="mt-[13px] flex justify-end">
            <button
              className="settings-action-btn primary"
              type="button"
              disabled={!draft.name.trim() || !draft.body.trim() || snapshot.promptSaving}
              onClick={() => void save()}
            >
              {snapshot.promptSaving
                ? '正在保存…'
                : mode === 'optimize'
                  ? '保存优化模板'
                  : '保存模板'}
            </button>
          </div>
        ) : null}
      </section>
    );
  }

  return (
    <>
      <section className="pane-section flush">
        <div className="catalog-toolbar">
          <div className="catalog-search-wrap">
            <Search size={14} />
            <input
              type="search"
              className="catalog-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={mode === 'optimize' ? '搜索优化模板' : '搜索提示模板'}
              aria-label={mode === 'optimize' ? '搜索优化模板' : '搜索提示模板'}
            />
          </div>
          <button
            className="catalog-icon-btn"
            type="button"
            title="刷新模板"
            aria-label="刷新模板"
            disabled={snapshot.promptsLoading}
            onClick={() => void controller.loadPrompts(true)}
          >
            <RotateCw size={14} />
          </button>
          <button
            className="catalog-action primary"
            type="button"
            onClick={() => openEditor()}
          >
            {mode === 'optimize' ? '新建优化模板' : '新建模板'}
          </button>
        </div>
        <div className={`catalog-status${snapshot.promptError ? ' error' : ''}`}>
          {snapshot.promptError ||
            (snapshot.promptsLoading ? '正在加载提示模板…' : promptSummary)}
        </div>
        <div className="catalog-list">
          {mode === 'optimize' ? (
            <div className="catalog-row">
              <div className="catalog-main">
                <div className="catalog-title-row">
                  <div className="catalog-name font-mono text-[12px]">默认优化</div>
                  {!activeOptimizer ? (
                    <span className="flex-none font-mono text-[12px] text-accent-text">使用中</span>
                  ) : null}
                  <span className="catalog-tag warn">内置</span>
                </div>
                <div className="catalog-description">{DEFAULT_OPTIMIZE_INSTRUCTION}</div>
                <div className="catalog-meta">
                  <span className="catalog-meta-item">
                    未选择自定义模板时使用；内置指令随应用提供，不可编辑或删除。
                  </span>
                </div>
              </div>
            </div>
          ) : null}
          {visible.map((template) => (
            <PromptRow
              key={template.filePath}
              template={template}
              busy={snapshot.promptSaving}
              inUse={activeOptimizer === template.name}
              onEdit={() => openEditor(template)}
              onDelete={() => void controller.deletePrompt(template.filePath)}
            />
          ))}
          {!snapshot.promptsLoading && visible.length === 0 ? (
            <div className="catalog-empty">
              {query.trim()
                ? mode === 'optimize'
                  ? '没有匹配的优化模板。'
                  : '没有匹配的提示模板。'
                : mode === 'optimize'
                  ? '还没有自定义优化模板。新建一个，之后在输入框「优化」按钮旁的菜单中选择。'
                  : '还没有提示模板。新建一个，之后在输入框里用 /名称 调用。'}
            </div>
          ) : null}
        </div>
      </section>

      <section className="pane-section">
        <div className="pane-section-head">
          <div>
            <div className="pane-section-title">Pi 从哪里加载模板</div>
            <p className="pane-section-note">
              目录扫描不递归，只读取 <code>.md</code> 文件。
            </p>
          </div>
        </div>
        <ul className="m-0 list-none p-0">
          <li className="grid grid-cols-[56px_minmax(0,1fr)] items-baseline gap-2.5 border-b border-b-line py-1.5 last:border-b-0">
            <span className="text-[12px] text-dim">全局</span>
            <code className="overflow-hidden font-mono text-[12px] leading-[1.6] text-secondary text-ellipsis whitespace-nowrap">
              {snapshot.prompts?.userDir || '~/.pi/agent/prompts'}
            </code>
          </li>
          <li className="grid grid-cols-[56px_minmax(0,1fr)] items-baseline gap-2.5 border-b border-b-line py-1.5 last:border-b-0">
            <span className="text-[12px] text-dim">项目</span>
            <code className="overflow-hidden font-mono text-[12px] leading-[1.6] text-secondary text-ellipsis whitespace-nowrap">
              {projectDir || '<项目>/.pi/prompts'}
              {snapshot.prompts && !snapshot.prompts.projectTrusted
                ? '（项目尚未信任，Pi 不会加载）'
                : ''}
            </code>
          </li>
          <li className="grid grid-cols-[56px_minmax(0,1fr)] items-baseline gap-2.5 border-b border-b-line py-1.5 last:border-b-0">
            <span className="text-[12px] text-dim">软件包</span>
            <code className="overflow-hidden font-mono text-[12px] leading-[1.6] text-secondary text-ellipsis whitespace-nowrap">
              settings.json 里 packages 声明的包：pi.prompts 或 prompts/ 目录
            </code>
          </li>
        </ul>
        <p className="pane-section-note">
          settings.json 的 <code>prompts</code> 数组不是额外来源，而是对上面前两项的启用/禁用过滤器（只有{' '}
          <code>!</code>、<code>+</code>、<code>-</code> 前缀的条目生效）。
        </p>
      </section>
    </>
  );
}
