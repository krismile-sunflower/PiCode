export type MemoryScope = 'global' | 'project';

export interface MemoryEntry {
  id: string;
  title: string;
  content: string;
  scope: MemoryScope;
  projectPath?: string;
  enabled: boolean;
  updatedAt: number;
}

const STORAGE_KEY = 'pi-studio:work-memories';
const CHANGE_EVENT = 'pi-studio:memories-changed';

function normalizePath(path?: string): string {
  return (path || '').replace(/[\\/]+$/, '').toLowerCase();
}

export function loadMemories(): MemoryEntry[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is MemoryEntry =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        typeof item.content === 'string',
    );
  } catch {
    return [];
  }
}

export function saveMemories(entries: MemoryEntry[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota or restricted-environment errors.
  }
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
}

export function subscribeMemories(listener: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, listener);
  return () => window.removeEventListener(CHANGE_EVENT, listener);
}

export function upsertMemory(
  draft: Omit<MemoryEntry, 'id' | 'updatedAt'> & { id?: string },
): MemoryEntry[] {
  const current = loadMemories();
  const now = Date.now();
  const nextEntry: MemoryEntry = {
    id: draft.id || `mem-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title: draft.title.trim(),
    content: draft.content.trim(),
    scope: draft.scope,
    projectPath: draft.scope === 'project' ? draft.projectPath : undefined,
    enabled: draft.enabled,
    updatedAt: now,
  };
  const exists = current.some((item) => item.id === nextEntry.id);
  const next = exists
    ? current.map((item) => (item.id === nextEntry.id ? nextEntry : item))
    : [nextEntry, ...current];
  saveMemories(next);
  return next;
}

export function deleteMemory(id: string): MemoryEntry[] {
  const next = loadMemories().filter((item) => item.id !== id);
  saveMemories(next);
  return next;
}

export function toggleMemory(id: string): MemoryEntry[] {
  const next = loadMemories().map((item) =>
    item.id === id ? { ...item, enabled: !item.enabled, updatedAt: Date.now() } : item,
  );
  saveMemories(next);
  return next;
}

export function activeMemoriesForWorkspace(
  entries: readonly MemoryEntry[],
  projectPath?: string,
): MemoryEntry[] {
  const target = normalizePath(projectPath);
  return entries.filter((item) => {
    if (!item.enabled || !item.content.trim()) return false;
    if (item.scope === 'global') return true;
    return Boolean(target) && normalizePath(item.projectPath) === target;
  });
}

export function formatMemoriesForPrompt(entries: readonly MemoryEntry[]): string {
  if (!entries.length) return '';
  const lines = entries.map((item) => {
    const tag = item.scope === 'project' ? '项目记忆' : '全局记忆';
    return `- [${tag}] ${item.title}：${item.content}`;
  });
  return `[工作记忆参考]\n${lines.join('\n')}\n\n`;
}
