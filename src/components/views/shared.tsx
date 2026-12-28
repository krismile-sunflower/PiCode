import { Brain, BookMarked, Cpu, FileText, ShieldCheck, Sparkles, Terminal } from 'lucide-react';
import { DEFAULT_REASONING_PROFILE } from '../../lib/reasoning';
import type { AppSnapshot, ModelRole, ModelsConfig, ModelsProviderConfig } from '../../lib/types';

export const API_OPTIONS = [
  'openai-completions',
  'openai-responses',
  'anthropic-messages',
  'google-generative-ai',
] as const;

export function emptyProvider(): ModelsProviderConfig {
  return {
    baseUrl: '',
    api: 'openai-completions',
    apiKey: '',
    models: [],
    // This is an explicit preset attached to a newly-created OpenAI-compatible
    // provider; no model receives it until the user selects it on that model.
    reasoningProfiles: {
      'openai-gpt': structuredClone(DEFAULT_REASONING_PROFILE),
    },
    compat: {
      supportsDeveloperRole: false,
      supportsReasoningEffort: false,
    },
  };
}

export function cloneConfig(
  config: ModelsConfig | null | undefined,
  migrateFn: (cfg: ModelsConfig) => ModelsConfig,
): ModelsConfig {
  return migrateFn(JSON.parse(JSON.stringify(config || { providers: {} })) as ModelsConfig);
}

export function configSignature(config: ModelsConfig | null | undefined): string {
  try {
    return JSON.stringify(config || { providers: {} });
  } catch {
    return '';
  }
}

export function maskApiKey(value?: string): string {
  if (!value) return '未配置';
  if (value.startsWith('!') || value.startsWith('$')) return value;
  if (value.length <= 8) return '••••••••';
  return `${value.slice(0, 3)}••••${value.slice(-4)}`;
}

export function knownModelSetting(value?: string): string {
  const normalized = String(value || '').trim();
  return normalized && !['unknown', 'undefined', 'null'].includes(normalized.toLowerCase())
    ? normalized
    : '';
}

export const normalizeProjectPath = (value: string): string =>
  value.replace(/[\\/]+$/, '').toLowerCase();

export function shortenPath(path?: string): string {
  if (!path) return '';
  const separator = path.includes('\\') ? '\\' : '/';
  const parts = path.split(/[/\\]/).filter(Boolean);
  return parts.length <= 3 ? path : `...${separator}${parts.slice(-3).join(separator)}`;
}

export function runtimeSource(snapshot: AppSnapshot): string {
  const info = snapshot.runtimeInfo;
  if (!info) return '正在检查…';
  if (info.bundled) return '应用内置';
  return (
    ({
      system: '系统安装',
      override: '自定义路径',
      web: 'Web 模式',
      unknown: '未知',
    } as Record<string, string>)[info.source || 'unknown'] ||
    info.source ||
    '未知'
  );
}

export function Toggle({
  enabled,
  label,
  onChange,
  disabled = false,
}: {
  enabled: boolean;
  label: string;
  onChange(value: boolean): void;
  disabled?: boolean;
}) {
  return (
    <button
      className={`settings-toggle${enabled ? ' on' : ''}`}
      type="button"
      aria-label={label}
      aria-pressed={enabled}
      disabled={disabled}
      onClick={() => onChange(!enabled)}
    />
  );
}

/** 当前窗口（accent）与仅运行中（success）共用一枚状态徽章，词汇与侧栏一致。 */
export function LiveBadge({ state }: { state: 'current' | 'running' }) {
  return (
    <span
      className={`inline-flex flex-none items-center gap-1 text-[12px] [font-weight:500] before:inline-block before:h-[5px] before:w-[5px] before:rounded-full before:bg-current before:content-[''] ${
        state === 'current' ? 'text-accent-text' : 'text-success'
      }`}
    >
      {state === 'current' ? '当前窗口' : '运行中'}
    </span>
  );
}

export const SETTINGS_SECTIONS = [
  ['appearance', '外观', '主题与界面外观', Sparkles],
  ['agent', '智能体', 'Pi 的思考与上下文行为', Brain],
  ['memory', '记忆', '跨会话工作记忆与个人偏好', BookMarked],
  ['instructions', '项目', 'AGENTS.md 与隔离副本', FileText],
  ['permissions', '权限', '工具执行授权与项目信任', ShieldCheck],
  ['models', '模型', 'API 供应商、模型与推理预设', Cpu],
  ['runtime', '运行时', 'Pi 运行时、桌面端与连接', Terminal],
] as const;

export const MODEL_ROLES: Array<[ModelRole, string, string]> = [
  ['plan', '规划', '进入计划模式时使用'],
  ['build', '编码', '确认计划开始执行时使用'],
  ['search', '检索', '大范围代码检索/长上下文任务'],
];
