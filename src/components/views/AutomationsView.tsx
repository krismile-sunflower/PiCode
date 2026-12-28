import { useEffect, useState } from 'react';
import { controller } from '../../app/controller';
import type { AppSnapshot, Automation } from '../../lib/types';
import { formatRelativeTime } from '../../lib/utils';
import { Select } from '../Select';

function newAutomation(projectPath: string): Automation {
  return {
    id: `auto-${Date.now().toString(36)}`,
    name: '每日代码简报',
    prompt: '总结这个项目今天的改动，指出值得注意的风险。',
    projectPath,
    kind: 'daily',
    minutes: 60,
    time: '09:30',
    enabled: true,
    lastRunAt: 0,
    lastStatus: '',
  };
}

function automationStatus(item: Automation): string {
  if (!item.lastRunAt) return '尚未运行';
  const when = formatRelativeTime(item.lastRunAt);
  return item.lastStatus.startsWith('error') ? `${when} · ${item.lastStatus}` : `${when} · 成功`;
}

export function AutomationsView({ snapshot }: { snapshot: AppSnapshot }) {
  const [draft, setDraft] = useState<Automation[]>(snapshot.automations);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!dirty) setDraft(snapshot.automations);
  }, [dirty, snapshot.automations]);

  const update = (id: string, patch: Partial<Automation>) => {
    setDraft((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
    setDirty(true);
  };

  const save = async () => {
    if (await controller.saveAutomations(draft)) setDirty(false);
  };

  return (
    <div className="catalog">
      <div className="catalog-toolbar">
        <button
          className="settings-action-btn"
          type="button"
          onClick={() => {
            setDraft((current) => [
              ...current,
              newAutomation(snapshot.workspace.noFolder ? '' : snapshot.workspace.path),
            ]);
            setDirty(true);
          }}
        >
          新建任务
        </button>
        <button
          className="settings-action-btn primary"
          type="button"
          disabled={!dirty}
          onClick={() => void save()}
        >
          {dirty ? '保存' : '已保存'}
        </button>
      </div>

      {draft.length ? (
        draft.map((item) => (
          <div
            className="mb-3 flex flex-col gap-2 rounded-[12px] border border-line bg-panel p-3"
            key={item.id}
          >
            <div className="flex flex-wrap items-center gap-2">
              <input
                className="settings-text-input min-w-[180px] flex-1"
                value={item.name}
                aria-label="任务名称"
                onChange={(event) => update(item.id, { name: event.target.value })}
              />
              <label className="flex items-center gap-1.5 text-[12px] text-secondary">
                <input
                  type="checkbox"
                  checked={item.enabled}
                  onChange={(event) => update(item.id, { enabled: event.target.checked })}
                />
                启用
              </label>
              <button
                className="settings-action-btn"
                type="button"
                onClick={() => void controller.runAutomation(item.id)}
              >
                立即运行
              </button>
              <button
                className="settings-action-btn danger"
                type="button"
                onClick={() => {
                  setDraft((current) => current.filter((entry) => entry.id !== item.id));
                  setDirty(true);
                }}
              >
                删除
              </button>
            </div>

            <textarea
              className="w-full resize-y rounded-[8px] border border-line bg-muted p-2 text-[12px] text-primary outline-0 [font-family:inherit]"
              rows={3}
              value={item.prompt}
              aria-label="任务提示词"
              placeholder="发给 Pi 的提示词"
              onChange={(event) => update(item.id, { prompt: event.target.value })}
            />

            <div className="flex flex-wrap items-center gap-2">
              <Select
                variant="compact"
                className="w-[96px]"
                ariaLabel="调度方式"
                value={item.kind}
                options={[
                  { value: 'daily', label: '每天' },
                  { value: 'interval', label: '每隔' },
                ]}
                onChange={(value) => update(item.id, { kind: value as Automation['kind'] })}
              />
              {item.kind === 'daily' ? (
                <input
                  className="settings-text-input w-[96px] shrink-0"
                  value={item.time}
                  aria-label="运行时间"
                  placeholder="09:30"
                  onChange={(event) => update(item.id, { time: event.target.value })}
                />
              ) : (
                <input
                  className="settings-text-input w-[96px] shrink-0"
                  type="number"
                  min={1}
                  value={item.minutes}
                  aria-label="间隔分钟数"
                  onChange={(event) =>
                    update(item.id, { minutes: Number(event.target.value) || 1 })
                  }
                />
              )}
              {item.kind === 'interval' ? (
                <span className="text-[12px] text-dim">分钟</span>
              ) : null}
              <input
                className="settings-text-input min-w-[200px] flex-1"
                value={item.projectPath}
                aria-label="项目路径"
                placeholder="项目路径（留空表示当前项目）"
                onChange={(event) => update(item.id, { projectPath: event.target.value })}
              />
            </div>
            <div className="text-[12px] text-dim">{automationStatus(item)}</div>
          </div>
        ))
      ) : (
        <div className="settings-help">还没有定时任务。新建一个，让 Pi 每天早上先把简报准备好。</div>
      )}
      <p className="settings-help">
        任务会启动（或复用）对应项目的 Pi 进程并发送提示词；PiCode 关闭时不会执行。
      </p>
    </div>
  );
}
