import type {
  AuthProviderInfo,
  AuthSummaryResponse,
  ExtensionUiRequest,
  OAuthFlowState,
  OAuthSelectOption,
} from './types';
import { stripAuthRequestPrefix } from './extension-ui';

export const BUILTIN_OAUTH_DEFAULTS: ReadonlyArray<Pick<AuthProviderInfo, 'id' | 'name' | 'usesCallbackServer'>> = [
  { id: 'github-copilot', name: 'GitHub Copilot', usesCallbackServer: false },
  { id: 'openai-codex', name: 'ChatGPT Plus/Pro (Codex Subscription)', usesCallbackServer: true },
  { id: 'anthropic', name: 'Anthropic (Claude Pro/Max)', usesCallbackServer: true },
];

export const BUILTIN_API_KEY_DEFAULTS: ReadonlyArray<Pick<AuthProviderInfo, 'id' | 'name'>> = [
  { id: 'anthropic', name: 'Anthropic' },
  { id: 'openai', name: 'OpenAI' },
  { id: 'google', name: 'Google Gemini' },
  { id: 'openrouter', name: 'OpenRouter' },
  { id: 'xai', name: 'xAI (Grok)' },
  { id: 'groq', name: 'Groq' },
  { id: 'mistral', name: 'Mistral' },
  { id: 'deepseek', name: 'DeepSeek' },
];

export interface PiAuthBridgeEvent {
  type?: string;
  providerId?: string;
  providerName?: string;
  usesCallbackServer?: boolean;
  url?: string;
  instructions?: string;
  userCode?: string;
  verificationUri?: string;
  intervalSeconds?: number;
  expiresInSeconds?: number;
  message?: string;
  placeholder?: string;
  allowEmpty?: boolean;
  options?: OAuthSelectOption[];
  error?: string;
  availableCount?: number;
  providers?: AuthProviderInfo[];
}

export function parseAuthBridgeEvent(raw?: string | null): PiAuthBridgeEvent | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as PiAuthBridgeEvent;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Merge offline `auth.json` summary with live Pi provider metadata (or defaults
 * when Pi sidecar is disconnected). Never exposes secret values.
 */
export function mergeAuthProviders(
  liveProviders: AuthProviderInfo[],
  summary?: AuthSummaryResponse | null,
): AuthProviderInfo[] {
  const storedByProvider = new Map(
    (summary?.entries || []).map((entry) => [entry.provider, entry]),
  );

  if (liveProviders.length > 0) {
    return liveProviders.map((provider) => {
      const stored = storedByProvider.get(provider.id);
      if (!stored) return provider;
      return {
        ...provider,
        configured: true,
        credentialType: stored.credentialType || provider.credentialType,
        expiresAt: stored.expiresAt ?? provider.expiresAt,
        expired: stored.expired ?? provider.expired,
        enterpriseUrl: stored.enterpriseUrl ?? provider.enterpriseUrl,
        source: provider.source || 'stored',
      };
    });
  }

  const fallback: AuthProviderInfo[] = [];
  const seen = new Set<string>();

  for (const item of BUILTIN_OAUTH_DEFAULTS) {
    const stored = storedByProvider.get(item.id);
    seen.add(item.id);
    fallback.push({
      id: item.id,
      name: item.name,
      authType: 'oauth',
      isBuiltInOAuth: true,
      isCustomOAuth: false,
      usesCallbackServer: item.usesCallbackServer,
      configured: Boolean(stored),
      credentialType: stored?.credentialType,
      source: stored ? 'stored' : undefined,
      expiresAt: stored?.expiresAt,
      expired: stored?.expired,
      enterpriseUrl: stored?.enterpriseUrl,
    });
  }

  for (const item of BUILTIN_API_KEY_DEFAULTS) {
    if (seen.has(item.id)) continue;
    const stored = storedByProvider.get(item.id);
    seen.add(item.id);
    fallback.push({
      id: item.id,
      name: item.name,
      authType: 'api_key',
      configured: Boolean(stored),
      credentialType: stored?.credentialType,
      source: stored ? 'stored' : undefined,
      expiresAt: stored?.expiresAt,
      expired: stored?.expired,
    });
  }

  for (const stored of summary?.entries || []) {
    if (seen.has(stored.provider)) continue;
    fallback.push({
      id: stored.provider,
      name: stored.provider,
      authType: stored.credentialType === 'oauth' ? 'oauth' : 'api_key',
      isCustomOAuth: stored.credentialType === 'oauth',
      configured: true,
      credentialType: stored.credentialType,
      source: 'stored',
      expiresAt: stored.expiresAt,
      expired: stored.expired,
      enterpriseUrl: stored.enterpriseUrl,
    });
  }

  return fallback;
}

export function reduceOAuthFlowEvent(
  current: OAuthFlowState | null,
  event: PiAuthBridgeEvent,
): OAuthFlowState | null {
  const providerId = event.providerId || current?.providerId || '';
  const providerName = event.providerName || current?.providerName || providerId;
  const base: OAuthFlowState = current ?? {
    providerId,
    providerName,
    phase: 'starting',
  };

  switch (event.type) {
    case 'login_started':
      return {
        providerId,
        providerName,
        phase: 'starting',
        usesCallbackServer: event.usesCallbackServer,
      };
    case 'select_prompt':
      return {
        ...base,
        providerId,
        providerName,
        phase: 'selecting',
        selectPrompt: {
          message: event.message || '请选择登录方式',
          options: event.options || [],
          request: base.selectPrompt?.request,
        },
      };
    case 'text_prompt':
      return {
        ...base,
        providerId,
        providerName,
        phase: 'prompting',
        textPrompt: {
          message: event.message || '请输入信息',
          placeholder: event.placeholder,
          allowEmpty: event.allowEmpty,
          request: base.textPrompt?.request,
        },
      };
    case 'device_code':
      return {
        ...base,
        providerId,
        providerName,
        phase: 'waiting_device_code',
        userCode: event.userCode,
        verificationUri: event.verificationUri,
        intervalSeconds: event.intervalSeconds,
        expiresInSeconds: event.expiresInSeconds,
        selectPrompt: undefined,
        textPrompt: undefined,
      };
    case 'auth_url':
      return {
        ...base,
        providerId,
        providerName,
        phase: 'waiting_browser',
        authUrl: event.url,
        instructions: event.instructions,
        usesCallbackServer: event.usesCallbackServer ?? base.usesCallbackServer,
        selectPrompt: undefined,
        textPrompt: undefined,
      };
    case 'progress':
      return {
        ...base,
        providerId,
        providerName,
        phase: base.phase === 'waiting_device_code' || base.phase === 'waiting_browser'
          ? 'exchanging'
          : base.phase,
        progressMessage: event.message,
      };
    case 'login_success':
      return {
        ...base,
        providerId,
        providerName,
        phase: 'success',
        availableCount: event.availableCount,
        selectPrompt: undefined,
        textPrompt: undefined,
        error: undefined,
      };
    case 'login_error':
      return {
        ...base,
        providerId,
        providerName,
        phase: 'error',
        error: event.error || '登录失败',
        selectPrompt: undefined,
        textPrompt: undefined,
      };
    case 'login_cancelled':
      return {
        ...base,
        providerId,
        providerName,
        phase: 'cancelled',
        selectPrompt: undefined,
        textPrompt: undefined,
      };
    default:
      return current;
  }
}

export function attachAuthExtensionRequest(
  current: OAuthFlowState | null,
  request: ExtensionUiRequest,
): OAuthFlowState {
  const title = String(request.title || '');
  const cleanMessage = stripAuthRequestPrefix(title);
  const base: OAuthFlowState = current ?? {
    providerId: '',
    providerName: '账号登录',
    phase: title.startsWith('[picode-auth:select]') ? 'selecting' : 'prompting',
  };

  if (title.startsWith('[picode-auth:select]')) {
    const rawOptions = Array.isArray(request.options) ? request.options : [];
    const mappedOptions: OAuthSelectOption[] = rawOptions.map((opt) => {
      if (typeof opt === 'string') return { id: opt, label: opt };
      return { id: String(opt.value ?? opt.label), label: opt.label };
    });
    const existing = base.selectPrompt?.options;
    return {
      ...base,
      phase: 'selecting',
      selectPrompt: {
        message: base.selectPrompt?.message || cleanMessage || '请选择登录方式',
        options: existing?.length ? existing : mappedOptions,
        request,
      },
    };
  }

  return {
    ...base,
    phase: 'prompting',
    textPrompt: {
      message: base.textPrompt?.message || cleanMessage || '请输入信息',
      placeholder: base.textPrompt?.placeholder ?? String(request.placeholder || ''),
      allowEmpty: base.textPrompt?.allowEmpty ?? true,
      request,
    },
  };
}

export function authSourceLabel(provider: AuthProviderInfo): string {
  if (!provider.configured) return '未配置';
  switch (provider.source) {
    case 'environment':
      return `环境变量${provider.sourceLabel ? ` (${provider.sourceLabel})` : ''}`;
    case 'runtime':
      return '运行时密钥';
    case 'fallback':
      return '自定义回退密钥';
    case 'models_json_key':
      return 'models.json 密钥';
    case 'models_json_command':
      return 'models.json 命令';
    case 'stored':
    default:
      if (provider.credentialType === 'oauth') {
        return provider.expired ? 'OAuth（需刷新）' : 'OAuth 已登录';
      }
      return 'auth.json 密钥';
  }
}

export function encodeBase64Url(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
