import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppSnapshot, ModelInfo } from '../lib/types';
import { controller } from '../app/controller';
import { Composer } from './WorkbenchChrome';

beforeAll(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => (store.has(key) ? (store.get(key) as string) : null),
      setItem: (key: string, value: string) => { store.set(key, String(value)); },
      removeItem: (key: string) => { store.delete(key); },
      clear: () => store.clear(),
      key: (index: number) => Array.from(store.keys())[index] ?? null,
      get length() { return store.size; },
    },
  });
});

vi.mock('../app/controller', () => ({
  controller: {
    setModel: vi.fn().mockResolvedValue(undefined),
    setThinkingLevel: vi.fn(),
    enterPlan: vi.fn().mockResolvedValue(undefined),
    enterBuild: vi.fn().mockResolvedValue(undefined),
    setPermissionMode: vi.fn().mockResolvedValue(undefined),
    loadPrompts: vi.fn(),
    setView: vi.fn(),
    openOptimizeTemplates: vi.fn(),
    openLoginPicker: vi.fn(),
  },
}));

function snapshot(overrides: Partial<AppSnapshot> = {}): AppSnapshot {
  return {
    slashCommands: [],
    queue: [],
    plan: { phase: 'build', goal: '', steps: [], updatedAt: '' },
    workspace: { path: '', noFolder: true },
    thinkingLevel: 'off',
    isStreaming: false,
    timeline: [],
    models: [],
    currentModelId: '',
    currentModelProvider: '',
    defaultProvider: '',
    defaultModel: '',
    ...overrides,
  } as unknown as AppSnapshot;
}

const openai: ModelInfo[] = [
  { id: 'gpt-4.1', name: 'GPT-4.1', provider: 'openai', contextWindow: 128000 },
];
const deepseek: ModelInfo[] = [
  { id: 'deepseek-chat', name: 'DeepSeek Chat', provider: 'deepseek', contextWindow: 64000 },
];

function renderComposer(overrides: Partial<AppSnapshot> = {}) {
  return render(
    <Composer
      snapshot={snapshot(overrides)}
      pendingFiles={[]}
      editingMessage={null}
      onRemoveFile={vi.fn()}
      onCancelEditing={vi.fn()}
      onOpenCommands={vi.fn()}
    />,
  );
}

describe('Composer 模型选择器与快捷键收口', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it('keeps listing the active provider models on open', () => {
    renderComposer({
      models: [...openai, ...deepseek],
      currentModelId: 'gpt-4.1',
      currentModelProvider: 'openai',
    });
    fireEvent.click(screen.getByTitle('切换模型'));
    expect(screen.getByRole('option', { name: /gpt-4\.1/ })).toBeInTheDocument();
  });

  it('makes a newly added provider reachable from the picker', () => {
    renderComposer({
      models: [...openai, ...deepseek],
      currentModelId: 'gpt-4.1',
      currentModelProvider: 'openai',
    });
    fireEvent.click(screen.getByTitle('切换模型'));

    expect(screen.getByRole('option', { name: /deepseek-chat/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('option', { name: /deepseek-chat/ }));
    expect(controller.setModel).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'deepseek-chat', provider: 'deepseek' }),
    );
  });

  it('still offers models that only exist in models.json when the runtime list lags', () => {
    renderComposer({
      models: [...openai],
      currentModelId: 'gpt-4.1',
      currentModelProvider: 'openai',
      modelsConfig: { providers: { deepseek: { models: [{ id: 'deepseek-reasoner', name: 'DeepSeek Reasoner' }] } } },
    } as Partial<AppSnapshot>);
    fireEvent.click(screen.getByTitle('切换模型'));
    expect(screen.getByRole('option', { name: /deepseek-reasoner/ })).toBeInTheDocument();
  });

  it('narrows the list when searching across providers', () => {
    renderComposer({
      models: [...openai, ...deepseek],
      currentModelId: 'gpt-4.1',
      currentModelProvider: 'openai',
    });
    fireEvent.click(screen.getByTitle('切换模型'));
    fireEvent.change(screen.getByLabelText('搜索模型'), { target: { value: 'deepseek' } });
    expect(screen.getByRole('option', { name: /deepseek-chat/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /gpt-4\.1/ })).not.toBeInTheDocument();
  });

  it('toggles plan mode with Shift+Tab inside the composer textarea', () => {
    renderComposer();
    const textarea = screen.getByPlaceholderText('向 Pi 描述你想做的事… 输入 / 查看命令');
    fireEvent.keyDown(textarea, { key: 'Tab', shiftKey: true });
    expect(controller.enterPlan).toHaveBeenCalledTimes(1);
  });

  it('renders execution mode segmented switch and permission mode selector in the composer tray', () => {
    renderComposer();
    const modeGroup = screen.getByRole('group', { name: '执行模式' });
    expect(modeGroup).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '计划' }));
    expect(controller.enterPlan).toHaveBeenCalledTimes(1);

    const permissionTrigger = screen.getByRole('button', { name: /工具执行权限：请求确认/ });
    expect(permissionTrigger).toBeInTheDocument();
    fireEvent.click(permissionTrigger);

    expect(screen.getByRole('menuitemradio', { name: /请求确认/ })).toBeInTheDocument();
    expect(screen.getByRole('menuitemradio', { name: /只读模式/ })).toBeInTheDocument();
    expect(screen.getByRole('menuitemradio', { name: /完全访问/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('menuitemradio', { name: /只读模式/ }));
    expect(controller.setPermissionMode).toHaveBeenCalledWith('read-only');
  });
});
