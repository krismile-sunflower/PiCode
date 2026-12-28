import { invoke } from '@tauri-apps/api/core';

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

export interface WorkMemoriesPayload {
  autoInject: boolean;
  entries: MemoryEntry[];
}

const STORAGE_KEY = 'pi-studio:work-memories';
const AUTO_INJECT_KEY = 'pi-studio:work-memories-auto-inject';
const CHANGE_EVENT = 'pi-studio:memories-changed';

const isDesktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

function getStorage(): Storage | null {
  try {
    if (
      typeof window !== 'undefined' &&
      window.localStorage &&
      typeof window.localStorage.getItem === 'function'
    ) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access errors in restricted environments.
  }
  return null;
}

function normalizePath(path?: string): string {
  return (path || '').replace(/[\\/]+$/, '').toLowerCase();
}

function sanitizeEntries(raw: unknown): MemoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is MemoryEntry =>
      Boolean(item) &&
      typeof item.id === 'string' &&
      typeof item.title === 'string' &&
      typeof item.content === 'string',
  );
}

let diskHydrated = false;
let hydratingPromise: Promise<WorkMemoriesPayload> | null = null;
let cachedAutoInject: boolean | null = null;

export function loadMemoryAutoInject(): boolean {
  if (cachedAutoInject !== null) return cachedAutoInject;
  const storage = getStorage();
  if (!storage) return true;
  const raw = storage.getItem(AUTO_INJECT_KEY);
  cachedAutoInject = raw === null ? true : raw !== 'false';
  return cachedAutoInject;
}

export function loadMemories(): MemoryEntry[] {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return sanitizeEntries(JSON.parse(raw));
  } catch {
    return [];
  }
}

function writeLocalCache(entries: MemoryEntry[], autoInject: boolean): void {
  cachedAutoInject = autoInject;
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(entries));
      storage.setItem(AUTO_INJECT_KEY, String(autoInject));
    } catch {
      // Ignore storage quota or restricted-environment errors.
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
  }
}

async function persistToDisk(entries: MemoryEntry[], autoInject: boolean): Promise<void> {
  if (!isDesktop) return;
  try {
    await invoke<WorkMemoriesPayload>('save_work_memories', {
      request: { autoInject, entries },
    });
  } catch {
    // Preserve local cache even if disk persistence fails transiently.
  }
}

export async function hydrateMemoriesFromDisk(force = false): Promise<WorkMemoriesPayload> {
  if (!isDesktop) {
    return { autoInject: loadMemoryAutoInject(), entries: loadMemories() };
  }
  if (diskHydrated && !force) {
    return { autoInject: loadMemoryAutoInject(), entries: loadMemories() };
  }
  if (hydratingPromise && !force) {
    return hydratingPromise;
  }

  hydratingPromise = (async () => {
    try {
      const disk = await invoke<WorkMemoriesPayload>('get_work_memories');
      const diskEntries = sanitizeEntries(disk?.entries);
      const diskAutoInject = disk?.autoInject ?? true;
      const legacy = loadMemories();

      if (diskEntries.length === 0 && legacy.length > 0) {
        const migrated = await invoke<WorkMemoriesPayload>('save_work_memories', {
          request: { autoInject: loadMemoryAutoInject(), entries: legacy },
        });
        diskHydrated = true;
        writeLocalCache(migrated.entries, migrated.autoInject);
        return migrated;
      }

      diskHydrated = true;
      writeLocalCache(diskEntries, diskAutoInject);
      return { autoInject: diskAutoInject, entries: diskEntries };
    } catch {
      return { autoInject: loadMemoryAutoInject(), entries: loadMemories() };
    } finally {
      hydratingPromise = null;
    }
  })();

  return hydratingPromise;
}

export function setMemoryAutoInject(enabled: boolean): boolean {
  const entries = loadMemories();
  writeLocalCache(entries, enabled);
  void persistToDisk(entries, enabled);
  return enabled;
}

export function saveMemories(entries: MemoryEntry[]): void {
  const autoInject = loadMemoryAutoInject();
  writeLocalCache(entries, autoInject);
  void persistToDisk(entries, autoInject);
}

export function subscribeMemories(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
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
