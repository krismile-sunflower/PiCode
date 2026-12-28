import { invoke } from '@tauri-apps/api/core';
import { useCallback, useEffect, useState } from 'react';
import { controller } from '../../app/controller';
import { notify } from '../../app/controller-contracts';
import {
  SKILL_PRESETS,
  formatSkillMarkdown,
  loadAgentSkills,
} from '../../lib/mcp-skills';
import type { AppSnapshot } from '../../lib/types';
import { Select } from '../Select';
import { Toggle } from './shared';

interface PiSkillEntry {
  id: string;
  name: string;
  description: string;
  body: string;
  filePath: string;
  scope: 'user' | 'project' | string;
  origin: string;
  enabled: boolean;
}

interface PiSkillCatalog {
  userDir: string;
  projectDir: string | null;
  projectTrusted: boolean;
  skills: PiSkillEntry[];
}

const SKILLS_MIGRATION_KEY = 'pi-studio:skills-migrated-v1';
const SKILLS_CHANGE_EVENT = 'pi-studio:skills-changed';
const isDesktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export function AgentSkillsView({ snapshot }: { snapshot?: AppSnapshot }) {
  const projectPath = snapshot && !snapshot.workspace.noFolder ? snapshot.workspace.path : '';
  const [catalog, setCatalog] = useState<PiSkillCatalog | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [body, setBody] = useState('');
  const [scope, setScope] = useState<'user' | 'project'>('user');

  const notifySkillsCount = useCallback((count: number) => {
    window.dispatchEvent(new CustomEvent(SKILLS_CHANGE_EVENT, { detail: { count } }));
  }, []);

  const loadCatalog = useCallback(async () => {
    if (!isDesktop) {
      const legacy = loadAgentSkills().map((skill) => ({
        id: skill.id,
        name: skill.name,
        description: skill.description,
        body: skill.body,
        filePath: '',
        scope: 'user',
        origin: '本地',
        enabled: skill.enabled,
      }));
      setCatalog({
        userDir: '~/.pi/agent/skills',
        projectDir: null,
        projectTrusted: false,
        skills: legacy,
      });
      notifySkillsCount(legacy.length);
      return;
    }

    setLoading(true);
    try {
      let next = await invoke<PiSkillCatalog>('list_pi_skills', {
        request: { projectPath: projectPath || null },
      });

      const migrated = window.localStorage.getItem(SKILLS_MIGRATION_KEY);
      const legacy = loadAgentSkills();
      if (!migrated && legacy.length > 0) {
        for (const item of legacy) {
          const exists = next.skills.some((s) => s.name === item.name && s.scope === 'user');
          if (!exists) {
            next = await invoke<PiSkillCatalog>('save_pi_skill', {
              request: {
                scope: 'user',
                name: item.name,
                description: item.description,
                body: item.body,
                enabled: item.enabled,
                projectPath: projectPath || null,
              },
            });
          }
        }
        window.localStorage.setItem(SKILLS_MIGRATION_KEY, '1');
      }

      setCatalog(next);
      notifySkillsCount(next.skills.length);
    } catch (error) {
      notify('加载工作技能失败', String(error), 'error');
    } finally {
      setLoading(false);
    }
  }, [notifySkillsCount, projectPath]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const skills = catalog?.skills ?? [];

  const handleSave = async (input: {
    name: string;
    description: string;
    body: string;
    scope?: 'user' | 'project';
    enabled?: boolean;
  }) => {
    if (!input.name.trim() || !input.body.trim() || saving) return false;
    if (!isDesktop) return false;
    setSaving(true);
    try {
      const next = await invoke<PiSkillCatalog>('save_pi_skill', {
        request: {
          scope: input.scope ?? scope,
          name: input.name,
          description: input.description || input.name,
          body: input.body,
          enabled: input.enabled ?? true,
          projectPath: projectPath || null,
        },
      });
      setCatalog(next);
      notifySkillsCount(next.skills.length);
      await controller.refreshSkillsCommands();
      return true;
    } catch (error) {
      notify('保存技能失败', String(error), 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const add = async () => {
    const ok = await handleSave({ name, description: description || name, body, scope });
    if (!ok) return;
    setName('');
    setDescription('');
    setBody('');
    notify('已保存工作技能', '已写入 ~/.pi/agent/skills 或项目 .pi/skills 目录并刷新命令。', 'success');
  };

  const handleToggle = async (skill: PiSkillEntry) => {
    if (!isDesktop || !skill.filePath) return;
    try {
      const next = await invoke<PiSkillCatalog>('toggle_pi_skill', {
        request: {
          path: skill.filePath,
          enabled: !skill.enabled,
          projectPath: projectPath || null,
        },
      });
      setCatalog(next);
      notifySkillsCount(next.skills.length);
      await controller.refreshSkillsCommands();
    } catch (error) {
      notify('切换技能状态失败', String(error), 'error');
    }
  };

  const handleDelete = async (skill: PiSkillEntry) => {
    if (!isDesktop || !skill.filePath) return;
    try {
      const next = await invoke<PiSkillCatalog>('delete_pi_skill', {
        request: {
          path: skill.filePath,
          projectPath: projectPath || null,
        },
      });
      setCatalog(next);
      notifySkillsCount(next.skills.length);
      await controller.refreshSkillsCommands();
      notify('已删除技能', `${skill.name}/SKILL.md 已移除。`, 'info');
    } catch (error) {
      notify('删除技能失败', String(error), 'error');
    }
  };

  return (
    <>
      <div className="pane-section">
        <div className="pane-section-head">
          <div>
            <div className="pane-section-title">工作 Agent 技能模板（SKILL.md）</div>
            <p className="pane-section-note">
              按标准 YAML Frontmatter 写入 {catalog?.userDir || '~/.pi/agent/skills'} 与项目 .pi/skills，Pi 运行时可直接发现并调用。
            </p>
          </div>
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-2">
          {SKILL_PRESETS.map((preset) => {
            const added = skills.some((item) => item.name === preset.name);
            return (
              <div
                className="flex flex-col justify-between gap-2 rounded-[10px] border border-line bg-muted p-3"
                key={preset.name}
              >
                <div>
                  <strong className="font-mono text-[12px] font-medium text-primary">
                    {preset.name}
                  </strong>
                  <p className="mt-1 mb-0 text-[12px] leading-[1.45] text-dim">
                    {preset.description}
                  </p>
                </div>
                <button
                  className={`settings-action-btn min-h-[28px]! text-[12px]! ${added ? '' : 'primary'}`}
                  type="button"
                  disabled={added || saving}
                  onClick={async () => {
                    const ok = await handleSave({ ...preset, scope: 'user', enabled: true });
                    if (ok) {
                      notify('已导入技能模板', `已写入 ${preset.name}/SKILL.md。`, 'success');
                    }
                  }}
                >
                  {added ? '已添加' : '一键导入'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="pane-section">
        <div className="pane-section-head">
          <div>
            <div className="pane-section-title">新建技能（SKILL.md）</div>
          </div>
        </div>
        <div className="grid gap-2.5">
          <div className="grid grid-cols-[180px_140px_minmax(0,1fr)] gap-2 max-compact:grid-cols-1">
            <input
              className="settings-text-input font-mono"
              value={name}
              placeholder="标识，如 release-check"
              onChange={(event) => setName(event.target.value)}
            />
            <Select
              ariaLabel="技能作用域"
              value={scope}
              options={[
                { value: 'user', label: '全局 (~/.pi)' },
                {
                  value: 'project',
                  label: projectPath ? '当前项目' : '当前项目（未打开）',
                  disabled: !projectPath,
                },
              ]}
              onChange={(value) => setScope(value as 'user' | 'project')}
            />
            <input
              className="settings-text-input"
              value={description}
              placeholder="触发条件与能力简介"
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <textarea
            className="settings-text-input min-h-[120px] resize-y py-2 font-mono leading-[1.55]"
            value={body}
            placeholder="# 执行步骤\n\n1. ..."
            onChange={(event) => setBody(event.target.value)}
          />
          <div className="flex justify-end">
            <button
              className="settings-action-btn primary"
              type="button"
              disabled={!name.trim() || !body.trim() || saving}
              onClick={() => void add()}
            >
              {saving ? '保存中…' : '保存技能'}
            </button>
          </div>
        </div>
      </div>

      <div className="pane-section">
        <div className="pane-section-head">
          <div>
            <div className="pane-section-title">已保存技能（{skills.length}）</div>
            {loading ? <p className="pane-section-note">正在扫描磁盘技能目录…</p> : null}
          </div>
        </div>
        {skills.length ? (
          <div className="flex flex-col gap-2">
            {skills.map((skill) => (
              <div
                className="flex items-start justify-between gap-3 rounded-[10px] border border-line bg-muted px-3.5 py-2.5"
                key={skill.id}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong
                      className={`font-mono text-[13px] font-medium ${
                        skill.enabled ? 'text-primary' : 'text-dim line-through'
                      }`}
                    >
                      {skill.name}
                    </strong>
                    <span className="catalog-tag">{skill.origin}</span>
                    <span className="catalog-tag">SKILL.md</span>
                  </div>
                  <p className="mt-1 mb-0 text-[12px] leading-[1.5] text-secondary">
                    {skill.description}
                  </p>
                  {skill.filePath ? (
                    <div className="mt-1 truncate font-mono text-[11px] text-dim" title={skill.filePath}>
                      {skill.filePath}
                    </div>
                  ) : null}
                </div>
                <div className="flex flex-none flex-wrap items-center gap-1.5">
                  <button
                    className="settings-action-btn min-h-[28px]! px-2! text-[12px]!"
                    type="button"
                    onClick={() => {
                      controller.returnToChat();
                      window.setTimeout(() => {
                        window.dispatchEvent(
                          new CustomEvent('pi-studio:prefill-composer', {
                            detail: {
                              prompt: `[使用技能: ${skill.name}]\n${skill.body}\n\n请按上述流程开始执行：`,
                            },
                          }),
                        );
                      }, 30);
                    }}
                  >
                    带入聊天
                  </button>
                  <button
                    className="settings-action-btn min-h-[28px]! px-2! text-[12px]!"
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(
                        formatSkillMarkdown({
                          name: skill.name,
                          description: skill.description,
                          body: skill.body,
                        }),
                      );
                      notify('已复制 SKILL.md', `${skill.name}/SKILL.md 已写入剪贴板。`, 'success');
                    }}
                  >
                    复制 MD
                  </button>
                  <Toggle
                    enabled={skill.enabled}
                    label={`启用技能 ${skill.name}`}
                    onChange={() => void handleToggle(skill)}
                  />
                  <button
                    className="settings-action-btn danger min-h-[28px]! px-2! text-[12px]!"
                    type="button"
                    onClick={() => void handleDelete(skill)}
                  >
                    删除
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="settings-empty-state">
            <strong>还没有自定义技能</strong>
            <p>可以从上方导入内置工作流手册，或编写符合 SKILL.md 规范的新技能。</p>
          </div>
        )}
      </div>
    </>
  );
}
