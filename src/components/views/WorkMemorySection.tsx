import { useEffect, useState } from 'react';
import { notify } from '../../app/controller-contracts';
import {
  deleteMemory,
  hydrateMemoriesFromDisk,
  loadMemories,
  loadMemoryAutoInject,
  setMemoryAutoInject,
  subscribeMemories,
  toggleMemory,
  upsertMemory,
  type MemoryEntry,
  type MemoryScope,
} from '../../lib/memory';
import type { AppSnapshot } from '../../lib/types';
import { basename } from '../../lib/utils';
import { Select } from '../Select';
import { Toggle } from './shared';

export function WorkMemorySection({ snapshot }: { snapshot: AppSnapshot }) {
  const [entries, setEntries] = useState<MemoryEntry[]>(() => loadMemories());
  const [autoInject, setAutoInject] = useState<boolean>(() => loadMemoryAutoInject());
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [scope, setScope] = useState<MemoryScope>('global');
  const [filter, setFilter] = useState<'all' | 'global' | 'project'>('all');
  const projectPath = snapshot.workspace.noFolder ? '' : snapshot.workspace.path;

  useEffect(() => {
    void hydrateMemoriesFromDisk();
    return subscribeMemories(() => {
      setEntries(loadMemories());
      setAutoInject(loadMemoryAutoInject());
    });
  }, []);

  const visible = entries.filter((item) => {
    if (filter === 'global') return item.scope === 'global';
    if (filter === 'project') {
      return item.scope === 'project' && (!projectPath || item.projectPath === projectPath);
    }
    return true;
  });

  const add = () => {
    if (!title.trim() || !content.trim()) return;
    setEntries(
      upsertMemory({
        title,
        content,
        scope: scope === 'project' && projectPath ? 'project' : 'global',
        projectPath: scope === 'project' ? projectPath : undefined,
        enabled: true,
      }),
    );
    setTitle('');
    setContent('');
    notify('已保存工作记忆', '可在聊天输入框点击书签图标一键注入。', 'success');
  };

  return (
    <>
      <div className="pane-section">
        <div className="pane-section-head">
          <div>
            <div className="pane-section-title">新增工作记忆</div>
            <p className="pane-section-note">
              记录常用命令、代码风格偏好、架构约定或踩坑结论，启用后可在输入框一键注入给 Agent。
            </p>
          </div>
        </div>
        <div className="grid gap-2.5">
          <div className="grid grid-cols-[minmax(0,1fr)_140px] gap-2 max-compact:grid-cols-1">
            <input
              className="settings-text-input"
              value={title}
              placeholder="标题，例如：前端代码规范 / 发布前必跑检查"
              onChange={(event) => setTitle(event.target.value)}
            />
            <Select
              ariaLabel="记忆作用域"
              value={scope}
              options={[
                { value: 'global', label: '全局记忆' },
                {
                  value: 'project',
                  label: projectPath ? '当前项目' : '当前项目（未打开）',
                  disabled: !projectPath,
                },
              ]}
              onChange={(value) => setScope(value as MemoryScope)}
            />
          </div>
          <textarea
            className="settings-text-input min-h-[84px] resize-y py-2 leading-[1.55]"
            value={content}
            placeholder="写下希望 Agent 记住的具体上下文或约束…"
            onChange={(event) => setContent(event.target.value)}
          />
          <div className="flex justify-end">
            <button
              className="settings-action-btn primary"
              type="button"
              disabled={!title.trim() || !content.trim()}
              onClick={add}
            >
              保存记忆
            </button>
          </div>
        </div>
      </div>
      <div className="pane-section">
        <div className="pane-section-head">
          <div>
            <div className="pane-section-title">每轮对话自动注入</div>
            <p className="pane-section-note">
              记忆已同步保存到 ~/.pi/agent/picode-memory.json；开启后 Pi 运行时会自动把生效中的工作记忆注入每轮对话上下文。
            </p>
          </div>
          <Toggle
            enabled={autoInject}
            label="开启工作记忆自动注入"
            onChange={(next) => setAutoInject(setMemoryAutoInject(next))}
          />
        </div>
      </div>

      <div className="pane-section">
        <div className="pane-section-head">
          <div>
            <div className="pane-section-title">已保存记忆（{visible.length}）</div>
            <p className="pane-section-note">仅处于开启状态的全局记忆与当前项目记忆会生效。</p>
          </div>
          <div className="inline-flex items-center gap-1">
            {(['all', 'global', 'project'] as const).map((key) => (
              <button
                key={key}
                type="button"
                className={`catalog-filter${
                  filter === key ? ' border-accent! bg-accent-subtle! text-accent-text!' : ''
                }`}
                onClick={() => setFilter(key)}
              >
                {{ all: '全部', global: '全局', project: '当前项目' }[key]}
              </button>
            ))}
          </div>
        </div>
        {visible.length ? (
          <div className="flex flex-col gap-2">
            {visible.map((item) => (
              <div
                className="flex items-start justify-between gap-3 rounded-[10px] border border-line bg-muted px-3.5 py-2.5"
                key={item.id}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong
                      className={`text-[13px] font-medium ${
                        item.enabled ? 'text-primary' : 'text-dim line-through'
                      }`}
                    >
                      {item.title}
                    </strong>
                    <span className="catalog-tag">{item.scope === 'project' ? '项目' : '全局'}</span>
                    {item.projectPath ? (
                      <span className="truncate font-mono text-[12px] text-dim" title={item.projectPath}>
                        {basename(item.projectPath)}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 mb-0 whitespace-pre-wrap text-[12px] leading-[1.55] text-secondary">
                    {item.content}
                  </p>
                </div>
                <div className="flex flex-none items-center gap-2">
                  <Toggle
                    enabled={item.enabled}
                    label={`启用记忆 ${item.title}`}
                    onChange={() => setEntries(toggleMemory(item.id))}
                  />
                  <button
                    className="settings-action-btn danger min-h-[28px]! px-2! text-[12px]!"
                    type="button"
                    onClick={() => setEntries(deleteMemory(item.id))}
                  >
                    删除
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="settings-empty-state">
            <strong>还没有工作记忆</strong>
            <p>在上方添加一条你的常用工作约束或项目背景，开启后可在输入框一键带入。</p>
          </div>
        )}
      </div>
    </>
  );
}
