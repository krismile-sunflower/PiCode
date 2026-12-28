import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Eye, EyeOff } from 'lucide-react';
import { controller } from '../../app/controller';
import { notify } from '../../app/controller-contracts';
import {
  DEFAULT_REASONING_PROFILE,
  migrateReasoningConfig,
  PI_REASONING_LEVELS,
  REASONING_UI_LABELS,
} from '../../lib/reasoning';
import { THINKING_LEVELS, thinkingLevelLabel } from '../../lib/thinking';
import type {
  AppSnapshot,
  ModelsConfig,
  ModelsProviderConfig,
  ModelsProviderModel,
} from '../../lib/types';
import { confirmDialog } from '../ConfirmDialog';
import { Select } from '../Select';
import {
  API_OPTIONS,
  cloneConfig,
  configSignature,
  emptyProvider,
  knownModelSetting,
  maskApiKey,
  MODEL_ROLES,
} from './shared';

/**
 * Model routing by task type.
 */
export function ModelRoutingSection({ snapshot }: { snapshot: AppSnapshot }) {
  const routes = snapshot.settings?.modelRoutes || {};
  const options = snapshot.models;

  return (
    <div className="pane-section">
      <div className="pane-section-head">
        <div>
          <div className="pane-section-title">模型路由</div>
          <p className="pane-section-note">
            按任务类型指定模型：规划用推理强的，编码用改代码稳的，检索用上下文长的。切换在对应动作发生时自动生效。
          </p>
        </div>
      </div>
      {options.length ? (
        MODEL_ROLES.map(([role, label, hint]) => {
          const current = routes[role];
          const value = current ? `${current.provider || ''}::${current.modelId}` : '';
          return (
            <div
              className="flex items-center justify-between gap-3 border-b border-b-line py-2 last:border-b-0"
              key={role}
            >
              <div className="flex min-w-0 flex-col">
                <strong className="text-[12px] text-primary">{label}</strong>
                <span className="overflow-hidden text-[12px] text-dim text-ellipsis whitespace-nowrap">
                  {hint}
                </span>
              </div>
              <Select
                variant="compact"
                className="w-[200px]"
                ariaLabel={`${label}任务使用的模型`}
                value={value}
                options={[
                  { value: '', label: '跟随当前模型' },
                  ...options.map((model) => ({
                    value: `${model.provider || ''}::${model.id}`,
                    label: model.provider ? `${model.provider} · ${model.id}` : model.id,
                  })),
                ]}
                onChange={(raw) => {
                  if (!raw) return void controller.setModelRoute(role, null);
                  const [provider = '', modelId = ''] = raw.split('::');
                  void controller.setModelRoute(role, { provider, modelId });
                }}
              />
            </div>
          );
        })
      ) : (
        <div className="settings-help">还没有加载到可用模型，请先在上方登录或配置供应商。</div>
      )}
    </div>
  );
}

export function ModelsProvidersSection({ snapshot }: { snapshot: AppSnapshot }) {
  const [draft, setDraft] = useState<ModelsConfig>(() =>
    cloneConfig(snapshot.modelsConfig, migrateReasoningConfig),
  );
  const [editing, setEditing] = useState<string | null>(null);
  const [newProviderName, setNewProviderName] = useState('');
  const [dirty, setDirty] = useState(false);
  const [scrollTarget, setScrollTarget] = useState<string | null>(null);
  const lastSynced = useRef(configSignature(snapshot.modelsConfig));
  const desktop = Boolean(window.tauDesktop.isTauri);
  const trimmedNewProviderName = newProviderName.trim();

  useEffect(() => {
    if (!scrollTarget) return;
    setScrollTarget(null);
    const card = document.querySelector(`[data-provider-name="${CSS.escape(scrollTarget)}"]`);
    card?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [scrollTarget]);

  useEffect(() => {
    const nextSignature = configSignature(snapshot.modelsConfig);
    if (nextSignature === lastSynced.current) return;
    if (dirty) return;
    lastSynced.current = nextSignature;
    setDraft(cloneConfig(snapshot.modelsConfig, migrateReasoningConfig));
  }, [snapshot.modelsConfig, dirty]);

  const providers = useMemo(
    () => Object.entries(draft.providers || {}).sort(([left], [right]) => left.localeCompare(right)),
    [draft.providers],
  );
  const allSelectableProviders = useMemo(() => {
    const ids = new Set<string>();
    for (const model of snapshot.models) {
      if (model.provider) ids.add(model.provider);
    }
    for (const [name] of providers) {
      ids.add(name);
    }
    if (snapshot.defaultProvider) ids.add(snapshot.defaultProvider);
    return [...ids].sort((left, right) => left.localeCompare(right));
  }, [providers, snapshot.defaultProvider, snapshot.models]);
  const currentModelId = knownModelSetting(snapshot.currentModelId) || snapshot.defaultModel;
  const storedCurrentProvider = knownModelSetting(snapshot.currentModelProvider);
  const currentModel = snapshot.models.find(
    (model) =>
      model.id === currentModelId &&
      (!storedCurrentProvider || model.provider === storedCurrentProvider),
  );
  const currentProvider = storedCurrentProvider || currentModel?.provider || snapshot.defaultProvider;
  const selectedProvider = snapshot.defaultProvider || currentProvider;
  const selectedProviderModels = useMemo(() => {
    const result = new Map<string, { id: string; name?: string }>();
    for (const model of snapshot.models.filter((item) => item.provider === selectedProvider)) {
      result.set(model.id, { id: model.id, name: model.name });
    }
    for (const model of draft.providers?.[selectedProvider]?.models || []) {
      if (model.id && !result.has(model.id)) result.set(model.id, { id: model.id, name: model.name });
    }
    return [...result.values()];
  }, [draft.providers, selectedProvider, snapshot.models]);

  const switchProvider = async (providerName: string) => {
    if (!providerName) return;
    const available = snapshot.models.find((model) => model.provider === providerName);
    const configured = draft.providers?.[providerName]?.models?.find((model) => model.id);
    const modelId =
      providerName === snapshot.defaultProvider && snapshot.defaultModel
        ? snapshot.defaultModel
        : available?.id || configured?.id || '';
    if (!modelId) {
      window.dispatchEvent(
        new CustomEvent('pi-studio:toast', {
          detail: {
            title: '无法切换供应商',
            message: '该供应商还没有可用模型，请先在下方添加或拉取模型并保存。',
            type: 'warning',
          },
        }),
      );
      return;
    }
    await controller.setDefaultModel(providerName, modelId);
  };

  if (!desktop) {
    return (
      <div className="pane-section">
        <div className="pane-section-title">模型供应商</div>
        <p className="pane-section-note">模型配置（~/.pi/agent/models.json）仅在桌面应用中可管理。</p>
      </div>
    );
  }

  const updateProvider = (name: string, next: ModelsProviderConfig) => {
    setDirty(true);
    setDraft((current) => ({
      ...current,
      providers: {
        ...(current.providers || {}),
        [name]: next,
      },
    }));
  };

  const removeProvider = (name: string) => {
    setDirty(true);
    setDraft((current) => {
      const nextProviders = { ...(current.providers || {}) };
      delete nextProviders[name];
      return { ...current, providers: nextProviders };
    });
    if (editing === name) setEditing(null);
  };

  const addProvider = () => {
    const name = trimmedNewProviderName;
    if (!name) return;
    if (draft.providers?.[name]) {
      notify('该供应商已存在', `已为你展开 ${name} 的配置。`, 'warning');
      setEditing(name);
      setNewProviderName('');
      setScrollTarget(name);
      return;
    }
    setDirty(true);
    setDraft((current) => ({
      ...current,
      providers: {
        ...(current.providers || {}),
        [name]: emptyProvider(),
      },
    }));
    setEditing(name);
    setNewProviderName('');
    setScrollTarget(name);
  };

  const save = async () => {
    const ok = await controller.saveModelsConfig(draft);
    if (ok) {
      setDirty(false);
      lastSynced.current = configSignature(draft);
    }
  };

  const refresh = async () => {
    await controller.loadModelsConfig({ silent: true });
  };

  return (
    <div className="pane-section flush">
      <div className="pane-section-head">
        <div>
          <div className="pane-section-title">
            模型供应商
            {dirty ? (
              <span
                className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-warning align-[1px]"
                title="有未保存更改"
              />
            ) : null}
          </div>
          <p className="pane-section-note max-w-[680px]">
            管理 API 连接、兼容性和模型能力。保存后自动刷新可用模型
            {dirty ? ' · 有未保存更改' : ''}
          </p>
        </div>
        <div className="pane-section-actions">
          <button
            className="settings-action-btn"
            type="button"
            onClick={() => void refresh()}
            disabled={snapshot.modelsConfigLoading || snapshot.modelsConfigSaving}
          >
            {snapshot.modelsConfigLoading ? '刷新中…' : '刷新'}
          </button>
          <button
            className="settings-action-btn"
            type="button"
            onClick={() => void controller.openModelsConfig()}
          >
            打开文件
          </button>
          <button
            className="settings-action-btn"
            type="button"
            title="恢复上次保存前的备份"
            onClick={() =>
              void confirmDialog({
                title: '恢复 models.json 备份？',
                message: '当前内容会被上次保存前的副本覆盖。',
                confirmLabel: '恢复',
              }).then((ok) => {
                if (ok) void controller.restoreModelsConfig();
              })
            }
          >
            恢复备份
          </button>
          <button
            className="settings-action-btn primary"
            type="button"
            onClick={() => void save()}
            disabled={snapshot.modelsConfigSaving}
          >
            {snapshot.modelsConfigSaving ? '保存中…' : '保存'}
          </button>
        </div>
      </div>

      {snapshot.modelsConfigPath ? (
        <div className="settings-meta-chip" title={snapshot.modelsConfigPath}>
          <span className="flex-none text-[12px] font-medium text-dim">配置文件</span>
          <span className="min-w-0 overflow-hidden font-mono text-[12px] leading-[1.4] text-secondary text-ellipsis whitespace-nowrap">
            {snapshot.modelsConfigPath}
          </span>
        </div>
      ) : null}
      {snapshot.modelsConfigError ? (
        <div className="mt-[9px] rounded-lg border border-[color-mix(in_srgb,var(--warning)_28%,var(--border))] bg-[color-mix(in_srgb,var(--warning)_7%,transparent)] px-2.5 py-2 text-[12px] text-warning">
          {snapshot.modelsConfigError}
        </div>
      ) : null}
      {snapshot.modelsConfigLoading && !snapshot.modelsConfig ? (
        <div className="settings-help">正在加载模型配置…</div>
      ) : null}

      <div className="mt-[18px] grid grid-cols-[minmax(0,1fr)_minmax(360px,500px)] items-center gap-[18px] rounded-[12px] border border-[color-mix(in_srgb,var(--accent)_28%,var(--border))] bg-[color-mix(in_srgb,var(--accent-subtle)_45%,var(--bg-panel))] px-4 py-3.5 [box-shadow:var(--shadow-inset),var(--shadow-sm)] max-narrow:grid-cols-1">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[12px] font-medium text-accent-text [font-weight:500]">
            PI 默认供应商
          </span>
          <strong className="overflow-hidden text-[13px] text-primary text-ellipsis whitespace-nowrap">
            {snapshot.defaultProvider || '尚未设置'}
          </strong>
          <span className="overflow-hidden text-[12px] text-dim text-ellipsis whitespace-nowrap">
            默认模型：{snapshot.defaultModel || '尚未设置'}
            {currentProvider && currentModelId ? ` · 当前会话：${currentProvider}/${currentModelId}` : ''}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 max-compact:grid-cols-1">
          <div className="flex flex-col gap-[5px] text-[12px] text-secondary">
            <span>默认供应商</span>
            <Select
              ariaLabel="默认供应商"
              value={selectedProvider}
              placeholder="选择供应商"
              disabled={!allSelectableProviders.length}
              options={allSelectableProviders.map((name) => ({ value: name, label: name }))}
              onChange={(value) => void switchProvider(value)}
            />
          </div>
          <div className="flex flex-col gap-[5px] text-[12px] text-secondary">
            <span>默认模型</span>
            <Select
              ariaLabel="默认模型"
              value={snapshot.defaultModel}
              placeholder="选择模型"
              disabled={!selectedProviderModels.length}
              options={[
                ...(snapshot.defaultModel &&
                !selectedProviderModels.some((model) => model.id === snapshot.defaultModel)
                  ? [{ value: snapshot.defaultModel, label: snapshot.defaultModel }]
                  : []),
                ...selectedProviderModels.map((model) => ({
                  value: model.id,
                  label: model.name || model.id,
                })),
              ]}
              onChange={(value) => void controller.setDefaultModel(selectedProvider, value)}
            />
          </div>
        </div>
      </div>

      <div className="my-[22px] mb-4 grid grid-cols-[minmax(0,1fr)_minmax(320px,460px)] items-center gap-6 rounded-[12px] border border-line bg-panel px-4 py-3 [box-shadow:var(--shadow-inset),var(--shadow-sm)] max-narrow:grid-cols-1">
        <div className="flex flex-col gap-0.5">
          <strong className="text-[13px]">自定义供应商列表（models.json）</strong>
          <span className="text-[12px] text-dim">
            {providers.length ? `${providers.length} 个已配置` : '添加一个自定义 API 供应商或本地代理'}
          </span>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 max-compact:grid-cols-1">
          <input
            className="settings-text-input"
            type="text"
            placeholder="输入名称，例如 ollama"
            value={newProviderName}
            onChange={(event) => setNewProviderName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addProvider();
              }
            }}
          />
          <button
            className="settings-action-btn primary"
            type="button"
            onClick={addProvider}
            disabled={!trimmedNewProviderName}
            title={trimmedNewProviderName ? undefined : '请先在左侧输入供应商名称'}
          >
            添加供应商
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-2.5">
        {providers.length === 0 ? (
          <div className="settings-empty-state">
            <strong>还没有自定义 provider</strong>
            <p>在上方输入名称添加，例如 ollama、openrouter。</p>
          </div>
        ) : null}
        {providers.map(([name, provider]) => (
          <ProviderCard
            key={name}
            name={name}
            provider={provider}
            thinkingLevel={snapshot.thinkingLevel || 'off'}
            expanded={editing === name}
            onToggle={() => setEditing((current) => (current === name ? null : name))}
            onChange={(next) => updateProvider(name, next)}
            onRemove={() => removeProvider(name)}
          />
        ))}
      </div>
      {dirty ? (
        <div
          className="sticky bottom-3 z-30 mt-4 flex items-center justify-between gap-3 rounded-[12px] border border-[color-mix(in_srgb,var(--accent)_36%,var(--border))] bg-elevated px-4 py-2.5 [box-shadow:var(--shadow-inset),var(--shadow-lg)] animate-[toastEnter_var(--duration)_var(--ease)] max-compact:flex-col max-compact:items-stretch"
          role="status"
        >
          <span className="inline-flex items-center gap-2 text-[13px] font-medium text-primary">
            <span className="h-2 w-2 flex-none rounded-full bg-warning" aria-hidden="true" />
            模型配置有未保存的更改
          </span>
          <div className="flex flex-none items-center gap-2 max-compact:justify-end">
            <button
              className="settings-action-btn"
              type="button"
              disabled={snapshot.modelsConfigSaving}
              onClick={() => {
                setDraft(cloneConfig(snapshot.modelsConfig, migrateReasoningConfig));
                setDirty(false);
              }}
            >
              放弃更改
            </button>
            <button
              className="settings-action-btn primary"
              type="button"
              disabled={snapshot.modelsConfigSaving}
              onClick={() => void save()}
            >
              {snapshot.modelsConfigSaving ? '保存中…' : '保存更改'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ProviderCard({
  name,
  provider,
  thinkingLevel,
  expanded,
  onToggle,
  onChange,
  onRemove,
}: {
  name: string;
  provider: ModelsProviderConfig;
  thinkingLevel: string;
  expanded: boolean;
  onToggle(): void;
  onChange(next: ModelsProviderConfig): void;
  onRemove(): void;
}) {
  const models = provider.models || [];
  const [fetchingModels, setFetchingModels] = useState(false);
  const [testingModelIndex, setTestingModelIndex] = useState<number | null>(null);
  const [testResults, setTestResults] = useState<
    Record<number, { output?: string; error?: string }>
  >({});
  const [showApiKey, setShowApiKey] = useState(false);

  const updateModel = (index: number, patch: Partial<ModelsProviderModel>) => {
    const nextModels = models.map((model, modelIndex) =>
      modelIndex === index ? { ...model, ...patch } : model,
    );
    onChange({ ...provider, models: nextModels });
  };
  const removeModel = (index: number) => {
    onChange({ ...provider, models: models.filter((_, modelIndex) => modelIndex !== index) });
  };
  const addModel = () => {
    onChange({
      ...provider,
      models: [...models, { id: '', name: '', reasoning: true }],
    });
  };
  const profiles = provider.reasoningProfiles || {};
  const addProfile = () => {
    let id = 'openai-standard';
    let suffix = 2;
    while (profiles[id]) id = `openai-standard-${suffix++}`;
    onChange({
      ...provider,
      compat: { ...(provider.compat || {}), supportsReasoningEffort: true },
      reasoningProfiles: { ...profiles, [id]: structuredClone(DEFAULT_REASONING_PROFILE) },
    });
  };
  const fetchModels = async () => {
    setFetchingModels(true);
    try {
      const fetched = await controller.fetchProviderModels(provider);
      if (!fetched.length) return;
      const existing = new Set(models.map((model) => model.id).filter(Boolean));
      const additions = fetched
        .filter((model) => model.id && !existing.has(model.id))
        .map((model) => ({
          id: model.id,
          name: model.name || model.id,
          reasoning: model.reasoning ?? true,
          contextWindow: model.contextWindow,
          maxTokens: model.maxTokens,
          input: model.input,
        }));
      if (additions.length) {
        onChange({
          ...provider,
          models: [...models, ...additions],
        });
      }
      window.dispatchEvent(
        new CustomEvent('pi-studio:toast', {
          detail: {
            title: additions.length ? '模型草稿已更新' : '模型列表已是最新',
            message: additions.length
              ? `已添加 ${additions.length} 个模型。请明确选择兼容性预设后保存。`
              : '没有发现新的模型。',
            type: 'success',
          },
        }),
      );
    } finally {
      setFetchingModels(false);
    }
  };
  const testModel = async (index: number, model: ModelsProviderModel) => {
    setTestingModelIndex(index);
    setTestResults((current) => ({ ...current, [index]: {} }));
    try {
      const output = await controller.testProviderModel(
        provider,
        model.id || '',
        model.reasoningProfile,
        thinkingLevel,
        model.thinkingLevelMap,
      );
      setTestResults((current) => ({ ...current, [index]: { output } }));
    } catch (error) {
      setTestResults((current) => ({ ...current, [index]: { error: String(error) } }));
    } finally {
      setTestingModelIndex(null);
    }
  };

  return (
    <article
      className={`overflow-hidden rounded-xl border bg-panel [box-shadow:var(--shadow-inset),var(--shadow-sm)] transition-[border-color,box-shadow] duration-[var(--duration)] hover:border-line-hover hover:[box-shadow:var(--shadow-inset),var(--shadow-md)]${
        expanded ? ' border-[color-mix(in_srgb,var(--accent)_42%,var(--border))]! bg-muted!' : ' border-line'
      }`}
      data-provider-name={name}
    >
      <button
        className="flex min-h-[72px] w-full items-center justify-between gap-[13px] border-0 bg-transparent px-[15px] py-[13px] text-left text-inherit cursor-pointer hover:bg-glass-hover max-compact:items-start"
        type="button"
        onClick={onToggle}
      >
        <span className="inline-flex h-[34px] w-[34px] flex-none items-center justify-center rounded-[8px] border border-[color-mix(in_srgb,var(--accent)_34%,var(--border))] bg-accent-subtle text-[13px] text-accent-text [font-weight:500]">
          {name.slice(0, 1).toUpperCase()}
        </span>
        <div className="flex min-w-0 flex-col gap-[5px]">
          <div className="flex min-w-0 flex-wrap items-center gap-[7px]">
            <strong className="text-[13px] text-primary">{name}</strong>
            <span className="inline-flex h-[18px] items-center rounded-full border border-line bg-panel px-1.5 text-[12px] font-medium text-secondary">
              {models.length} 个模型
            </span>
            <span className="inline-flex h-[18px] items-center rounded-full border border-line bg-panel px-1.5 text-[12px] font-medium text-dim">
              {provider.api || 'API 未设置'}
            </span>
          </div>
          <span className="overflow-hidden text-[12px] text-dim text-ellipsis whitespace-nowrap">
            {provider.baseUrl || '未设置 baseUrl'} · Key {maskApiKey(provider.apiKey)}
          </span>
        </div>
        <div
          className="ml-auto flex flex-none gap-[18px] border-r border-r-line px-4 max-compact:hidden"
          aria-hidden="true"
        >
          <span className="flex min-w-8 flex-col items-center gap-px">
            <strong className="text-[13px] leading-[1.1] text-primary">{models.length}</strong>
            <small className="text-[12px] text-dim">模型</small>
          </span>
          <span className="flex min-w-8 flex-col items-center gap-px">
            <strong className="text-[13px] leading-[1.1] text-primary">
              {Object.keys(provider.reasoningProfiles || {}).length}
            </strong>
            <small className="text-[12px] text-dim">预设</small>
          </span>
        </div>
        <span className="flex-none text-[12px] font-medium text-accent-text max-compact:ml-auto">
          {expanded ? '收起' : '配置'}{' '}
          {expanded ? (
            <ChevronUp size={12} className="ml-1 inline-block align-[-1px]" aria-hidden="true" />
          ) : (
            <ChevronDown size={12} className="ml-1 inline-block align-[-1px]" aria-hidden="true" />
          )}
        </span>
      </button>

      {expanded ? (
        <div className="border-t border-t-line px-[15px] pb-[18px]">
          <div className="mt-4">
            <div className="mb-[9px] flex items-baseline gap-2">
              <strong className="text-[12px]">连接配置</strong>
              <span className="text-[12px] text-dim">请求地址和鉴权信息</span>
            </div>
            <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2.5 max-narrow:grid-cols-1">
              <label className="flex flex-col gap-[5px] text-[12px] text-secondary">
                <span>Base URL</span>
                <input
                  className="settings-text-input"
                  value={provider.baseUrl || ''}
                  onChange={(event) => onChange({ ...provider, baseUrl: event.target.value })}
                  placeholder="https://api.example.com/v1"
                />
              </label>
              <div className="flex flex-col gap-[5px] text-[12px] text-secondary">
                <span>API 类型</span>
                <Select
                  ariaLabel="API 类型"
                  value={provider.api || 'openai-completions'}
                  options={API_OPTIONS.map((api) => ({ value: api, label: api }))}
                  onChange={(api) => onChange({ ...provider, api })}
                />
              </div>
              <label className="col-span-full flex flex-col gap-[5px] text-[12px] text-secondary">
                <span>API Key</span>
                <span className="relative flex items-center">
                  <input
                    className="settings-text-input pr-[58px]"
                    type={showApiKey ? 'text' : 'password'}
                    value={provider.apiKey || ''}
                    onChange={(event) => onChange({ ...provider, apiKey: event.target.value })}
                    placeholder={
                      provider.apiKey
                        ? maskApiKey(provider.apiKey)
                        : '可选，支持 $ENV 或 !command；留空保留原值'
                    }
                    autoComplete="off"
                  />
                  <button
                    className="absolute right-[5px] inline-flex h-[26px] min-w-12 items-center justify-center rounded-md border-0 bg-transparent px-[7px] text-[12px] font-medium text-accent-text cursor-pointer hover:bg-accent-subtle hover:text-accent-hover focus-visible:outline-offset-[-1px]"
                    type="button"
                    onClick={() => setShowApiKey((visible) => !visible)}
                    aria-label={showApiKey ? '隐藏 API Key' : '查看 API Key'}
                    title={showApiKey ? '隐藏 API Key' : '查看 API Key'}
                  >
                    {showApiKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </span>
              </label>
            </div>
          </div>

          <div className="mt-4">
            <div className="mb-[9px] flex items-baseline gap-2">
              <strong className="text-[12px]">兼容性设置</strong>
              <span className="text-[12px] text-dim">根据供应商 API 行为调整请求格式</span>
            </div>
            <div className="grid grid-cols-[repeat(3,minmax(150px,1fr))_repeat(2,minmax(145px,1fr))] gap-2.5 rounded-[8px] border border-line bg-panel p-3 max-narrow:grid-cols-2">
              <label className="inline-flex min-h-8 items-center gap-[7px] rounded-[6px] px-2 text-[12px] text-secondary cursor-pointer select-none hover:bg-glass-hover">
                <input
                  type="checkbox"
                  checked={provider.compat?.supportsDeveloperRole === false}
                  onChange={(event) =>
                    onChange({
                      ...provider,
                      compat: {
                        ...(provider.compat || {}),
                        supportsDeveloperRole: event.target.checked ? false : true,
                      },
                    })
                  }
                />
                <span>禁用 developer 角色</span>
              </label>
              <label className="inline-flex min-h-8 items-center gap-[7px] rounded-[6px] px-2 text-[12px] text-secondary cursor-pointer select-none hover:bg-glass-hover">
                <input
                  type="checkbox"
                  checked={provider.compat?.supportsReasoningEffort === false}
                  onChange={(event) =>
                    onChange({
                      ...provider,
                      compat: {
                        ...(provider.compat || {}),
                        supportsReasoningEffort: event.target.checked ? false : true,
                      },
                    })
                  }
                />
                <span>禁用 reasoning_effort</span>
              </label>
              <label className="inline-flex min-h-8 items-center gap-[7px] rounded-[6px] px-2 text-[12px] text-secondary cursor-pointer select-none hover:bg-glass-hover">
                <input
                  type="checkbox"
                  checked={provider.compat?.supportsUsageInStreaming !== false}
                  onChange={(event) =>
                    onChange({
                      ...provider,
                      compat: {
                        ...(provider.compat || {}),
                        supportsUsageInStreaming: event.target.checked,
                      },
                    })
                  }
                />
                <span>流式响应包含 usage</span>
              </label>
              <div className="flex min-w-[150px] flex-col gap-1 text-[12px] text-secondary">
                <span>推理参数格式</span>
                <Select
                  ariaLabel="推理参数格式"
                  value={provider.compat?.thinkingFormat || ''}
                  placeholder="Pi 默认"
                  options={[
                    { value: '', label: 'Pi 默认' },
                    ...[
                      'reasoning_effort',
                      'openrouter',
                      'deepseek',
                      'together',
                      'zai',
                      'qwen',
                      'chat-template',
                      'qwen-chat-template',
                    ].map((format) => ({ value: format, label: format })),
                  ]}
                  onChange={(value) => {
                    const compat = { ...(provider.compat || {}) };
                    if (value) compat.thinkingFormat = value;
                    else delete compat.thinkingFormat;
                    onChange({ ...provider, compat });
                  }}
                />
              </div>
              <div className="flex min-w-[150px] flex-col gap-1 text-[12px] text-secondary">
                <span>最大输出字段</span>
                <Select
                  ariaLabel="最大输出字段"
                  value={provider.compat?.maxTokensField || ''}
                  placeholder="Pi 默认"
                  options={[
                    { value: '', label: 'Pi 默认' },
                    { value: 'max_completion_tokens', label: 'max_completion_tokens' },
                    { value: 'max_tokens', label: 'max_tokens' },
                  ]}
                  onChange={(value) => {
                    const compat = { ...(provider.compat || {}) };
                    if (value) compat.maxTokensField = value;
                    else delete compat.maxTokensField;
                    onChange({ ...provider, compat });
                  }}
                />
              </div>
            </div>
          </div>

          <div className="mt-[22px] flex items-center justify-between gap-2.5 text-[12px] text-primary">
            <div>
              <strong>推理预设（Reasoning Profile）</strong>
              <span className="ml-[7px] inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent-subtle align-middle text-[12px] font-medium text-accent-text">
                {Object.keys(profiles).length}
              </span>
            </div>
            <button className="settings-action-btn" type="button" onClick={addProfile}>
              添加 OpenAI 标准预设
            </button>
          </div>
          <p className="settings-help settings-help-inline">
            GPT 5.5 请在模型行选择 “OpenAI 标准” 预设；当前聊天选择“高”时，会发送 <code>high</code>
            。测试按钮也按当前聊天强度发送。
          </p>
          <div className="mt-2 flex flex-col gap-[7px]">
            {Object.entries(profiles).map(([profileId, profile]) => (
              <div
                className="flex w-full min-h-[94px] flex-col gap-2.5 rounded-[8px] border border-line bg-panel p-2.5"
                key={profileId}
              >
                <div className="grid grid-cols-[minmax(220px,1fr)_auto] items-end gap-3 max-compact:grid-cols-1 max-compact:items-stretch">
                  <label className="flex max-w-[300px] min-w-0 flex-col gap-[5px] text-[12px] text-secondary max-compact:max-w-none">
                    <span>预设名称</span>
                    <input
                      className="settings-text-input"
                      value={profile.name || profileId}
                      onChange={(event) =>
                        onChange({
                          ...provider,
                          reasoningProfiles: {
                            ...profiles,
                            [profileId]: { ...profile, name: event.target.value },
                          },
                        })
                      }
                    />
                  </label>
                  <button
                    className="settings-action-btn danger min-h-[34px]!"
                    type="button"
                    onClick={() => {
                      const next = { ...profiles };
                      delete next[profileId];
                      onChange({
                        ...provider,
                        reasoningProfiles: next,
                        models: models.map((model) =>
                          model.reasoningProfile === profileId
                            ? { ...model, reasoningProfile: undefined, reasoning: undefined }
                            : model,
                        ),
                      });
                    }}
                  >
                    删除预设
                  </button>
                </div>
                <div className="grid grid-cols-[repeat(7,minmax(0,1fr))] items-end gap-2 p-0 max-narrow:grid-cols-3 max-compact:grid-cols-2">
                  {THINKING_LEVELS.map((level) => (
                    <div className="flex min-w-0 flex-col gap-1 text-[12px] text-dim" key={level}>
                      <span>{level === 'off' ? REASONING_UI_LABELS.off : thinkingLevelLabel(level)}</span>
                      <Select
                        ariaLabel={`${thinkingLevelLabel(level)}强度映射`}
                        value={profile.levelMap[level]}
                        options={[
                          ...(level === 'off' ? [{ value: 'omit', label: REASONING_UI_LABELS.omit }] : []),
                          ...(level !== 'off'
                            ? [{ value: 'unsupported', label: REASONING_UI_LABELS.unsupported }]
                            : []),
                          ...PI_REASONING_LEVELS.filter((item) => item !== 'off').map((item) => ({
                            value: item,
                            label: item,
                          })),
                        ]}
                        onChange={(value) =>
                          onChange({
                            ...provider,
                            reasoningProfiles: {
                              ...profiles,
                              [profileId]: {
                                ...profile,
                                levelMap: { ...profile.levelMap, [level]: value },
                              },
                            },
                          })
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {!Object.keys(profiles).length ? (
              <div className="settings-help">
                没有预设也可以使用思考开关（级别由 Pi 管理，默认不发送参数）；若需要发送 reasoning_effort 等参数，请添加预设并在模型行选择。
              </div>
            ) : null}
          </div>

          <div className="mt-[22px] flex items-center justify-between gap-2.5 text-[12px] text-primary">
            <div>
              <strong>模型列表</strong>
              <span className="ml-[7px] inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent-subtle align-middle text-[12px] font-medium text-accent-text">
                {models.length}
              </span>
            </div>
            <div className="inline-flex items-center gap-2">
              <button
                className="settings-action-btn"
                type="button"
                onClick={() => void fetchModels()}
                disabled={fetchingModels}
              >
                {fetchingModels ? '拉取中…' : '拉取模型'}
              </button>
              <button className="settings-action-btn" type="button" onClick={addModel}>
                添加模型
              </button>
            </div>
          </div>

          <div className="mt-2 flex flex-col gap-[7px]">
            {models.length === 0 ? (
              <div className="settings-help">还没有模型，点击“添加模型”。</div>
            ) : null}
            {models.length > 0 ? (
              <div className="grid grid-cols-[minmax(150px,1.3fr)_minmax(112px,1fr)_110px_110px_132px] items-center gap-2 px-0.5 text-[12px] font-medium text-dim max-narrow:hidden">
                <span>模型 ID</span>
                <span>显示名</span>
                <span>Context</span>
                <span>推理预设</span>
                <span />
              </div>
            ) : null}
            {models.map((model, index) => (
              <div
                className="flex min-h-[94px] flex-col gap-[7px] rounded-[8px] border border-line bg-panel p-2.5 hover:border-line-hover"
                key={`${name}-model-${index}`}
              >
                <div className="grid grid-cols-[minmax(150px,1.3fr)_minmax(112px,1fr)_110px_110px_132px] items-center gap-2 max-narrow:grid-cols-1 [&>*]:min-w-0">
                  <input
                    className="settings-text-input"
                    value={model.id || ''}
                    placeholder="model-id"
                    onChange={(event) => updateModel(index, { id: event.target.value })}
                  />
                  <input
                    className="settings-text-input"
                    value={model.name || ''}
                    placeholder="可选"
                    onChange={(event) => updateModel(index, { name: event.target.value })}
                  />
                  <input
                    className="settings-text-input"
                    type="number"
                    min={1}
                    value={model.contextWindow || ''}
                    placeholder="按模型文档填写"
                    onChange={(event) =>
                      updateModel(index, {
                        contextWindow: event.target.value ? Number(event.target.value) : undefined,
                      })
                    }
                  />
                  <Select
                    ariaLabel="推理预设"
                    value={model.reasoningProfile || (model.thinkingLevelMap ? '__model-map__' : '__none__')}
                    options={[
                      { value: '__none__', label: '不发送额外参数（默认）' },
                      { value: '__model-map__', label: '模型强度映射' },
                      ...Object.entries(profiles).map(([profileId, profile]) => ({
                        value: profileId,
                        label: profile.name || profileId,
                      })),
                    ]}
                    onChange={(selected) => {
                      const isProfile = selected !== '__model-map__' && selected !== '__none__';
                      const reasoningProfile = isProfile ? selected : undefined;
                      const nextModels = models.map((item, modelIndex) => {
                        if (modelIndex !== index) return item;
                        if (selected === '__model-map__') {
                          return { ...item, reasoningProfile: undefined, reasoning: true };
                        }
                        if (reasoningProfile) {
                          return {
                            ...item,
                            reasoningProfile,
                            reasoning: true,
                            thinkingLevelMap: undefined,
                          };
                        }
                        return {
                          ...item,
                          reasoningProfile: undefined,
                          reasoning: true,
                          thinkingLevelMap: undefined,
                        };
                      });
                      onChange({
                        ...provider,
                        compat:
                          isProfile || selected === '__model-map__'
                            ? { ...(provider.compat || {}), supportsReasoningEffort: true }
                            : provider.compat,
                        models: nextModels,
                      });
                    }}
                  />
                  <div className="inline-flex gap-1.5 whitespace-nowrap [&>.settings-action-btn]:min-w-0 [&>.settings-action-btn]:px-2 [&>.settings-action-btn]:whitespace-nowrap">
                    <button
                      className="settings-action-btn"
                      type="button"
                      title={`按当前 Pi 强度「${thinkingLevelLabel(thinkingLevel)}」测试`}
                      onClick={() => void testModel(index, model)}
                      disabled={testingModelIndex !== null}
                    >
                      {testingModelIndex === index
                        ? '测试中…'
                        : `测试·${thinkingLevelLabel(thinkingLevel)}`}
                    </button>
                    <button
                      className="settings-action-btn danger"
                      type="button"
                      onClick={() => removeModel(index)}
                    >
                      删除
                    </button>
                  </div>
                </div>
                <div className="mt-0.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 border-t border-t-[color-mix(in_srgb,var(--border)_72%,transparent)] pt-[7px] text-[12px] text-dim max-compact:grid-cols-1 max-compact:items-start">
                  {model.input?.length ? (
                    <span className="w-fit rounded-full bg-panel px-1.5 py-0.5">
                      输入：{model.input.join('、')}
                    </span>
                  ) : null}
                  <label className="grid grid-cols-[auto_138px] items-center justify-end gap-[7px] whitespace-nowrap max-compact:grid-cols-[auto_minmax(120px,1fr)] max-compact:justify-start">
                    <span>最大输出 Token</span>
                    <input
                      className="settings-text-input w-[138px] min-h-7 text-[12px]"
                      type="number"
                      min={1}
                      value={model.maxTokens || ''}
                      placeholder="按模型文档填写"
                      onChange={(event) =>
                        updateModel(index, {
                          maxTokens: event.target.value ? Number(event.target.value) : undefined,
                        })
                      }
                    />
                  </label>
                </div>
                {!model.reasoningProfile && model.thinkingLevelMap ? (
                  <div className="grid grid-cols-[minmax(136px,1.4fr)_repeat(7,minmax(0,1fr))] items-end gap-2 rounded-[8px] border border-line bg-panel p-2.5 max-compact:grid-cols-2">
                    <span className="text-[12px] leading-[1.45] text-secondary">
                      模型强度映射
                      <br />
                      直接配置，保存后按此映射发送
                    </span>
                    {THINKING_LEVELS.map((level) => {
                      const configured = model.thinkingLevelMap?.[level];
                      const value =
                        configured === null
                          ? 'unsupported'
                          : typeof configured === 'string'
                            ? configured
                            : level === 'off'
                              ? 'omit'
                              : 'unsupported';
                      return (
                        <div className="flex min-w-0 flex-col gap-1 text-[12px] text-dim" key={level}>
                          <span>
                            {level === 'off' ? REASONING_UI_LABELS.off : thinkingLevelLabel(level)}
                          </span>
                          <Select
                            ariaLabel={`${thinkingLevelLabel(level)}强度映射`}
                            value={value}
                            options={[
                              ...(level === 'off'
                                ? [{ value: 'omit', label: REASONING_UI_LABELS.omit }]
                                : []),
                              ...(level !== 'off'
                                ? [{ value: 'unsupported', label: REASONING_UI_LABELS.unsupported }]
                                : []),
                              ...PI_REASONING_LEVELS.filter((item) => item !== 'off').map((item) => ({
                                value: item,
                                label: item,
                              })),
                            ]}
                            onChange={(selected) => {
                              updateModel(index, {
                                reasoning: true,
                                thinkingLevelMap: {
                                  ...(model.thinkingLevelMap || {}),
                                  [level]: selected === 'unsupported' ? null : selected,
                                },
                              });
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : null}
                {testResults[index] ? (
                  <div
                    className={`rounded-[8px] border p-2.5 text-[12px] text-secondary ${
                      testResults[index].error
                        ? 'border-[color-mix(in_srgb,var(--error)_38%,var(--border))] bg-[color-mix(in_srgb,var(--error)_5%,var(--bg-panel))]'
                        : 'border-[color-mix(in_srgb,var(--success)_32%,var(--border))] bg-[color-mix(in_srgb,var(--success)_5%,var(--bg-panel))]'
                    }`}
                  >
                    <strong>{testResults[index].error ? '测试失败' : '非流式响应'}</strong>
                    <pre className="mt-1.5 mb-0 overflow-auto whitespace-pre-wrap break-words font-mono text-[12px] leading-[1.55] text-primary">
                      {testResults[index].error || testResults[index].output}
                    </pre>
                  </div>
                ) : null}
              </div>
            ))}
          </div>

          <div className="mt-3.5 flex justify-end">
            <button className="settings-action-btn danger" type="button" onClick={onRemove}>
              删除 Provider
            </button>
          </div>
        </div>
      ) : null}
    </article>
  );
}
