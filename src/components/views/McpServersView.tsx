import { invoke } from '@tauri-apps/api/core';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { controller } from '../../app/controller';
import { notify } from '../../app/controller-contracts';
import {
  MCP_PRESETS,
  exportMcpJson,
  loadMcpServers,
  type McpServerConfig,
  type McpTransport,
} from '../../lib/mcp-skills';
import type { AppSnapshot, McpRuntimeServerStatus } from '../../lib/types';
import { Select } from '../Select';
import { Toggle } from './shared';

interface McpServerItem {
  id: string;
  name: string;
  transport: McpTransport;
  command?: string;
  args?: string[];
  url?: string;
  env?: Record<string, string>;
  headers?: Record<string, string>;
  description?: string;
  enabled: boolean;
  scope: 'user' | 'project' | string;
}

interface McpConfigPayload {
  userPath: string;
  projectPath: string | null;
  projectTrusted: boolean;
  servers: McpServerItem[];
}

const MCP_MIGRATION_KEY = 'pi-studio:mcp-migrated-v1';
const MCP_CHANGE_EVENT = 'pi-studio:mcp-changed';
const isDesktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export function McpServersView({ snapshot }: { snapshot?: AppSnapshot }) {
  const projectPath = snapshot && !snapshot.workspace.noFolder ? snapshot.workspace.path : '';
  const [config, setConfig] = useState<McpConfigPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [name, setName] = useState('');
  const [scope, setScope] = useState<'user' | 'project'>('user');
  const [transport, setTransport] = useState<McpTransport>('stdio');
  const [command, setCommand] = useState('npx');
  const [argsText, setArgsText] = useState('');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');

  const notifyMcpCount = useCallback((count: number) => {
    window.dispatchEvent(new CustomEvent(MCP_CHANGE_EVENT, { detail: { count } }));
  }, []);

  const loadConfig = useCallback(async () => {
    if (!isDesktop) {
      const legacy = loadMcpServers().map((item) => ({ ...item, scope: 'user' as const }));
      setConfig({
        userPath: '~/.pi/agent/mcp.json',
        projectPath: null,
        projectTrusted: false,
        servers: legacy,
      });
      notifyMcpCount(legacy.length);
      return;
    }

    setLoading(true);
    try {
      let next = await invoke<McpConfigPayload>('get_mcp_config', {
        request: { projectPath: projectPath || null },
      });

      const migrated = window.localStorage.getItem(MCP_MIGRATION_KEY);
      const legacy = loadMcpServers();
      if (!migrated && legacy.length > 0 && next.servers.length === 0) {
        const items: McpServerItem[] = legacy.map((item) => ({
          ...item,
          scope: 'user',
        }));
        next = await invoke<McpConfigPayload>('save_mcp_config', {
          request: {
            scope: 'user',
            projectPath: projectPath || null,
            servers: items,
          },
        });
        window.localStorage.setItem(MCP_MIGRATION_KEY, '1');
      } else if (!migrated) {
        window.localStorage.setItem(MCP_MIGRATION_KEY, '1');
      }

      setConfig(next);
      notifyMcpCount(next.servers.length);
    } catch (error) {
      notify('读取 MCP 配置失败', String(error), 'error');
    } finally {
      setLoading(false);
    }
  }, [notifyMcpCount, projectPath]);

  useEffect(() => {
    void loadConfig();
    if (isDesktop) {
      void controller.refreshMcpStatus();
    }
  }, [loadConfig]);

  const servers = config?.servers ?? [];

  const runtimeByName = useMemo(() => {
    const map = new Map<string, McpRuntimeServerStatus>();
    for (const item of snapshot?.mcpRuntimeStatus ?? []) {
      map.set(item.name.toLowerCase(), item);
    }
    return map;
  }, [snapshot?.mcpRuntimeStatus]);

  const persistScope = async (
    targetScope: 'user' | 'project',
    nextScopedServers: McpServerItem[],
    reloadRuntime = true,
  ) => {
    if (!isDesktop || saving) return false;
    setSaving(true);
    try {
      const next = await invoke<McpConfigPayload>('save_mcp_config', {
        request: {
          scope: targetScope,
          projectPath: projectPath || null,
          servers: nextScopedServers,
        },
      });
      setConfig(next);
      notifyMcpCount(next.servers.length);
      if (reloadRuntime) {
        await controller.reloadMcpRuntime();
      }
      return true;
    } catch (error) {
      notify('保存 MCP 配置失败', String(error), 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const addServerItem = async (
    draft: Omit<McpServerConfig, 'id' | 'updatedAt'> & { scope?: 'user' | 'project' },
  ) => {
    const targetScope = draft.scope ?? scope;
    const cleanedName = draft.name.trim();
    const id = `${targetScope}:${cleanedName}`;
    const nextItem: McpServerItem = {
      id,
      name: cleanedName,
      transport: draft.transport,
      command: draft.transport === 'stdio' ? draft.command?.trim() : undefined,
      args: draft.transport === 'stdio' ? draft.args?.filter(Boolean) : undefined,
      url: draft.transport !== 'stdio' ? draft.url?.trim() : undefined,
      description: draft.description?.trim() || undefined,
      enabled: draft.enabled,
      scope: targetScope,
    };

    const currentInScope = servers.filter((s) => s.scope === targetScope);
    const exists = currentInScope.some(
      (s) => s.name.toLowerCase() === cleanedName.toLowerCase(),
    );
    const updatedInScope = exists
      ? currentInScope.map((s) =>
          s.name.toLowerCase() === cleanedName.toLowerCase() ? nextItem : s,
        )
      : [...currentInScope, nextItem];
    return persistScope(targetScope, updatedInScope);
  };

  const add = async () => {
    if (!name.trim()) return;
    if (transport === 'stdio' && !command.trim()) return;
    if (transport !== 'stdio' && !url.trim()) return;
    const ok = await addServerItem({
      name,
      scope,
      transport,
      command: transport === 'stdio' ? command : undefined,
      args: transport === 'stdio' ? argsText.trim().split(/\s+/).filter(Boolean) : undefined,
      url: transport !== 'stdio' ? url : undefined,
      description,
      enabled: true,
    });
    if (!ok) return;
    setName('');
    setArgsText('');
    setUrl('');
    setDescription('');
    notify('已保存 MCP 服务器', '已写入 mcp.json 并触发 Pi 运行时重连。', 'success');
  };

  const toggleItem = async (item: McpServerItem) => {
    const targetScope = item.scope === 'project' ? 'project' : 'user';
    const updated = servers
      .filter((s) => s.scope === targetScope)
      .map((s) => (s.id === item.id ? { ...s, enabled: !s.enabled } : s));
    await persistScope(targetScope, updated);
  };

  const deleteItem = async (item: McpServerItem) => {
    const targetScope = item.scope === 'project' ? 'project' : 'user';
    const updated = servers
      .filter((s) => s.scope === targetScope && s.id !== item.id);
    const ok = await persistScope(targetScope, updated);
    if (ok) {
      notify('已删除 MCP 服务器', `${item.name} 已从配置移除。`, 'info');
    }
  };

  const handleManualReload = async () => {
    if (reloading) return;
    setReloading(true);
    try {
      await controller.reloadMcpRuntime();
      notify('已触发 MCP 重连', 'Pi 正在重新连接所有已启用的 MCP 服务器。', 'info');
    } finally {
      window.setTimeout(() => setReloading(false), 600);
    }
  };

  return (
    <>
      <div className="pane-section">
        <div className="pane-section-head">
          <div>
            <div className="pane-section-title">常用 MCP 快捷模板</div>
            <p className="pane-section-note">
              配置持久化于 {config?.userPath || '~/.pi/agent/mcp.json'}，运行时会自动桥接工具为 Pi Tool。
            </p>
          </div>
          <div className="pane-section-actions flex items-center gap-2">
            <button
              className="settings-action-btn"
              type="button"
              disabled={reloading}
              onClick={() => void handleManualReload()}
            >
              {reloading ? '重连中…' : '重新连接 MCP'}
            </button>
            <button
              className="settings-action-btn"
              type="button"
              disabled={!servers.some((item) => item.enabled)}
              onClick={() => {
                void navigator.clipboard.writeText(
                  exportMcpJson(servers.map((item) => ({ ...item, updatedAt: 0 }))),
                );
                notify('已复制 mcp.json', '已写入剪贴板，可直接粘贴至兼容 MCP 客户端。', 'success');
              }}
            >
              复制 mcp.json
            </button>
          </div>
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2">
          {MCP_PRESETS.map((preset) => {
            const added = servers.some(
              (item) => item.name.toLowerCase() === preset.name.toLowerCase(),
            );
            return (
              <div
                className="flex flex-col justify-between gap-2 rounded-[10px] border border-line bg-muted p-3"
                key={preset.name}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <strong className="font-mono text-[12px] font-medium text-primary">
                      {preset.name}
                    </strong>
                    <span className="catalog-tag">{preset.transport}</span>
                  </div>
                  <p className="mt-1 mb-0 text-[12px] leading-[1.45] text-dim">
                    {preset.description}
                  </p>
                </div>
                <button
                  className={`settings-action-btn min-h-[28px]! text-[12px]! ${added ? '' : 'primary'}`}
                  type="button"
                  disabled={added || saving}
                  onClick={async () => {
                    const ok = await addServerItem({
                      ...preset,
                      scope: 'user',
                      enabled: true,
                    });
                    if (ok) {
                      notify('已添加 MCP 模板', `已启用 ${preset.name} 连接器并重连运行时。`, 'success');
                    }
                  }}
                >
                  {added ? '已添加' : '一键添加'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="pane-section">
        <div className="pane-section-head">
          <div>
            <div className="pane-section-title">添加自定义 MCP 服务器</div>
            <p className="pane-section-note">支持本地 stdio 命令或远程 SSE / Streamable HTTP 端点。</p>
          </div>
        </div>
        <div className="grid gap-2.5">
          <div className="grid grid-cols-[minmax(0,1fr)_130px_110px] gap-2 max-compact:grid-cols-1">
            <input
              className="settings-text-input font-mono"
              value={name}
              placeholder="服务器名称，例如 notion / linear"
              onChange={(event) => setName(event.target.value)}
            />
            <Select
              ariaLabel="配置作用域"
              value={scope}
              options={[
                { value: 'user', label: '全局 (~/.pi)' },
                {
                  value: 'project',
                  label: projectPath ? '当前项目' : '项目（未打开）',
                  disabled: !projectPath,
                },
              ]}
              onChange={(value) => setScope(value as 'user' | 'project')}
            />
            <Select
              ariaLabel="传输协议"
              value={transport}
              options={[
                { value: 'stdio', label: 'stdio' },
                { value: 'sse', label: 'sse' },
                { value: 'http', label: 'http' },
              ]}
              onChange={(value) => setTransport(value as McpTransport)}
            />
          </div>
          {transport === 'stdio' ? (
            <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-2 max-compact:grid-cols-1">
              <input
                className="settings-text-input font-mono"
                value={command}
                placeholder="命令，例如 npx"
                onChange={(event) => setCommand(event.target.value)}
              />
              <input
                className="settings-text-input font-mono"
                value={argsText}
                placeholder="参数（空格分隔），例如 -y @modelcontextprotocol/server-github"
                onChange={(event) => setArgsText(event.target.value)}
              />
            </div>
          ) : (
            <input
              className="settings-text-input font-mono"
              value={url}
              placeholder="https://mcp.example.com/sse"
              onChange={(event) => setUrl(event.target.value)}
            />
          )}
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 max-compact:grid-cols-1">
            <input
              className="settings-text-input"
              value={description}
              placeholder="用途说明（可选）"
              onChange={(event) => setDescription(event.target.value)}
            />
            <button
              className="settings-action-btn primary"
              type="button"
              disabled={saving || !name.trim() || (transport === 'stdio' ? !command.trim() : !url.trim())}
              onClick={() => void add()}
            >
              {saving ? '保存中…' : '添加服务器'}
            </button>
          </div>
        </div>
      </div>

      <div className="pane-section">
        <div className="pane-section-head">
          <div>
            <div className="pane-section-title">已配置 MCP 服务器（{servers.length}）</div>
            {loading ? <p className="pane-section-note">正在读取 mcp.json…</p> : null}
          </div>
        </div>
        {servers.length ? (
          <div className="flex flex-col gap-2">
            {servers.map((item) => {
              const runtime = runtimeByName.get(item.name.toLowerCase());
              const statusLabel = !item.enabled
                ? '已停用'
                : runtime?.status === 'connected'
                  ? `已连接 · ${runtime.toolCount} 工具`
                  : runtime?.status === 'connecting'
                    ? '连接中…'
                    : runtime?.status === 'error'
                      ? '连接失败'
                      : '待同步';
              const statusClass = !item.enabled
                ? 'text-dim'
                : runtime?.status === 'connected'
                  ? 'text-success'
                  : runtime?.status === 'error'
                    ? 'text-error'
                    : 'text-secondary';

              return (
                <div
                  className="flex items-start justify-between gap-3 rounded-[10px] border border-line bg-muted px-3.5 py-2.5"
                  key={item.id}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong
                        className={`font-mono text-[13px] font-medium ${
                          item.enabled ? 'text-primary' : 'text-dim line-through'
                        }`}
                      >
                        {item.name}
                      </strong>
                      <span className="catalog-tag">{item.scope === 'project' ? '项目' : '全局'}</span>
                      <span className="catalog-tag">{item.transport}</span>
                      <span className={`font-mono text-[11px] font-medium ${statusClass}`}>
                        {statusLabel}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[12px] text-dim">
                      {item.transport === 'stdio'
                        ? `${item.command || ''} ${(item.args || []).join(' ')}`.trim()
                        : item.url}
                    </div>
                    {item.description ? (
                      <div className="mt-0.5 text-[12px] text-secondary">{item.description}</div>
                    ) : null}
                    {runtime?.error ? (
                      <div className="mt-1 rounded-[6px] border border-[color-mix(in_srgb,var(--error)_28%,var(--border))] bg-panel px-2 py-1 font-mono text-[11px] text-error">
                        {runtime.error}
                      </div>
                    ) : null}
                    {runtime?.tools?.length ? (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {runtime.tools.slice(0, 8).map((tool) => (
                          <span
                            className="catalog-tag font-mono text-[11px]"
                            key={tool.registeredName}
                            title={tool.description || tool.registeredName}
                          >
                            {tool.registeredName}
                          </span>
                        ))}
                        {runtime.tools.length > 8 ? (
                          <span className="catalog-tag font-mono text-[11px]">
                            +{runtime.tools.length - 8}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  <div className="flex flex-none items-center gap-2">
                    <Toggle
                      enabled={item.enabled}
                      label={`启用 MCP ${item.name}`}
                      onChange={() => void toggleItem(item)}
                    />
                    <button
                      className="settings-action-btn danger min-h-[28px]! px-2! text-[12px]!"
                      type="button"
                      disabled={saving}
                      onClick={() => void deleteItem(item)}
                    >
                      删除
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="settings-empty-state">
            <strong>还没有配置 MCP 服务器</strong>
            <p>可以从上方一键导入常用连接器，或添加自定义 stdio / SSE / HTTP 服务器。</p>
          </div>
        )}
      </div>
    </>
  );
}
