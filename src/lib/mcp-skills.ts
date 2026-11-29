export type McpTransport = 'stdio' | 'sse' | 'http';

export interface McpServerConfig {
  id: string;
  name: string;
  transport: McpTransport;
  command?: string;
  args?: string[];
  url?: string;
  description?: string;
  enabled: boolean;
  updatedAt: number;
}

export interface AgentSkillConfig {
  id: string;
  name: string;
  description: string;
  body: string;
  enabled: boolean;
  updatedAt: number;
}

const MCP_KEY = 'pi-studio:mcp-servers';
const SKILLS_KEY = 'pi-studio:agent-skills';
const CHANGE_EVENT = 'pi-studio:mcp-skills-changed';

export const MCP_PRESETS: Array<Omit<McpServerConfig, 'id' | 'enabled' | 'updatedAt'>> = [
  {
    name: 'github',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-github'],
    description: '管理仓库 Issue、PR、代码检索与评论',
  },
  {
    name: 'filesystem',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-filesystem', '.'],
    description: '受控访问指定本地目录的读写能力',
  },
  {
    name: 'fetch',
    transport: 'stdio',
    command: 'uvx',
    args: ['mcp-server-fetch'],
    description: '抓取网页正文与接口文档并转为 Markdown',
  },
  {
    name: 'playwright',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@playwright/mcp@latest'],
    description: '驱动浏览器进行页面验证、截图与端到端排查',
  },
  {
    name: 'postgres',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-postgres', 'postgresql://localhost/mydb'],
    description: '只读查询数据库表结构与业务数据',
  },
];

export const SKILL_PRESETS: Array<Omit<AgentSkillConfig, 'id' | 'enabled' | 'updatedAt'>> = [
  {
    name: 'code-review',
    description: '在提交前审查当前分支改动，重点排查逻辑缺陷、边界条件与安全风险',
    body: '# 代码审查流程\n\n1. 先查看当前改动列表与核心 diff。\n2. 重点检查边界条件、错误处理、并发竞争与权限校验。\n3. 按严重程度（阻断 / 建议 / 细节）输出具体文件、行号与修复建议。',
  },
  {
    name: 'bug-triage',
    description: '定位线上或本地报错的根本原因，先复现与验证假设再提出最小修复方案',
    body: '# 故障定位手册\n\n1. 复述报错现象与复现步骤，优先定位最小触发路径。\n2. 检查相关日志、调用链与最近提交，列出 2-3 个可能根因并逐一排除。\n3. 给出最小范围修复补丁并补充回归测试用例。',
  },
  {
    name: 'daily-brief',
    description: '汇总当日仓库提交、未完成改动与待处理风险，输出简洁工作简报',
    body: '# 每日研发简报\n\n1. 汇总今天的主要提交与改动模块。\n2. 列出尚未提交的工作区变更与潜在阻塞项。\n3. 给出明天的 3 条优先推进建议。',
  },
];

function emitChange(): void {
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
}

export function subscribeMcpSkills(listener: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, listener);
  return () => window.removeEventListener(CHANGE_EVENT, listener);
}

export function loadMcpServers(): McpServerConfig[] {
  try {
    const raw = window.localStorage.getItem(MCP_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveMcpServers(list: McpServerConfig[]): void {
  try {
    window.localStorage.setItem(MCP_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage errors.
  }
  emitChange();
}

export function upsertMcpServer(
  draft: Omit<McpServerConfig, 'id' | 'updatedAt'> & { id?: string },
): McpServerConfig[] {
  const current = loadMcpServers();
  const now = Date.now();
  const entry: McpServerConfig = {
    id: draft.id || `mcp-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: draft.name.trim(),
    transport: draft.transport,
    command: draft.command?.trim() || undefined,
    args: draft.args?.filter(Boolean),
    url: draft.url?.trim() || undefined,
    description: draft.description?.trim() || undefined,
    enabled: draft.enabled,
    updatedAt: now,
  };
  const next = current.some((item) => item.id === entry.id)
    ? current.map((item) => (item.id === entry.id ? entry : item))
    : [entry, ...current];
  saveMcpServers(next);
  return next;
}

export function toggleMcpServer(id: string): McpServerConfig[] {
  const next = loadMcpServers().map((item) =>
    item.id === id ? { ...item, enabled: !item.enabled, updatedAt: Date.now() } : item,
  );
  saveMcpServers(next);
  return next;
}

export function deleteMcpServer(id: string): McpServerConfig[] {
  const next = loadMcpServers().filter((item) => item.id !== id);
  saveMcpServers(next);
  return next;
}

export function exportMcpJson(servers: readonly McpServerConfig[]): string {
  const mcpServers: Record<string, Record<string, unknown>> = {};
  for (const server of servers) {
    if (!server.enabled || !server.name) continue;
    if (server.transport === 'stdio') {
      mcpServers[server.name] = {
        command: server.command || '',
        ...(server.args?.length ? { args: server.args } : {}),
      };
    } else {
      mcpServers[server.name] = {
        type: server.transport,
        url: server.url || '',
      };
    }
  }
  return JSON.stringify({ mcpServers }, null, 2);
}

export function loadAgentSkills(): AgentSkillConfig[] {
  try {
    const raw = window.localStorage.getItem(SKILLS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAgentSkills(list: AgentSkillConfig[]): void {
  try {
    window.localStorage.setItem(SKILLS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage errors.
  }
  emitChange();
}

export function upsertAgentSkill(
  draft: Omit<AgentSkillConfig, 'id' | 'updatedAt'> & { id?: string },
): AgentSkillConfig[] {
  const current = loadAgentSkills();
  const now = Date.now();
  const entry: AgentSkillConfig = {
    id: draft.id || `skill-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: draft.name.trim().toLowerCase().replace(/\s+/g, '-'),
    description: draft.description.trim(),
    body: draft.body.trim(),
    enabled: draft.enabled,
    updatedAt: now,
  };
  const next = current.some((item) => item.id === entry.id)
    ? current.map((item) => (item.id === entry.id ? entry : item))
    : [entry, ...current];
  saveAgentSkills(next);
  return next;
}

export function toggleAgentSkill(id: string): AgentSkillConfig[] {
  const next = loadAgentSkills().map((item) =>
    item.id === id ? { ...item, enabled: !item.enabled, updatedAt: Date.now() } : item,
  );
  saveAgentSkills(next);
  return next;
}

export function deleteAgentSkill(id: string): AgentSkillConfig[] {
  const next = loadAgentSkills().filter((item) => item.id !== id);
  saveAgentSkills(next);
  return next;
}

export function formatSkillMarkdown(skill: Pick<AgentSkillConfig, 'name' | 'description' | 'body'>): string {
  return `---\nname: ${skill.name}\ndescription: ${skill.description}\n---\n\n${skill.body}\n`;
}
