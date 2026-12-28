import { describe, expect, it } from 'vitest';
import {
  attachAuthExtensionRequest,
  authSourceLabel,
  encodeBase64Url,
  mergeAuthProviders,
  parseAuthBridgeEvent,
  reduceOAuthFlowEvent,
} from './auth-flow';
import type { OAuthFlowState } from './types';

describe('auth-flow helpers', () => {
  it('merges offline auth.json summary with defaults and custom providers', () => {
    const merged = mergeAuthProviders([], {
      path: 'C:/Users/demo/.pi/agent/auth.json',
      exists: true,
      entries: [
        { provider: 'github-copilot', credentialType: 'oauth', expired: false, expiresAt: 999999 },
        { provider: 'custom-sso', credentialType: 'oauth', expired: false },
      ],
    });
    const copilot = merged.find((p) => p.id === 'github-copilot');
    const custom = merged.find((p) => p.id === 'custom-sso');
    expect(copilot?.configured).toBe(true);
    expect(copilot?.credentialType).toBe('oauth');
    expect(custom?.isCustomOAuth).toBe(true);
    expect(custom?.configured).toBe(true);
  });

  it('transitions through device code flow and success', () => {
    let state: OAuthFlowState | null = null;
    state = reduceOAuthFlowEvent(state, {
      type: 'login_started',
      providerId: 'github-copilot',
      providerName: 'GitHub Copilot',
      usesCallbackServer: false,
    });
    expect(state?.phase).toBe('starting');

    state = reduceOAuthFlowEvent(state, {
      type: 'device_code',
      providerId: 'github-copilot',
      userCode: 'ABCD-1234',
      verificationUri: 'https://github.com/login/device',
    });
    expect(state?.phase).toBe('waiting_device_code');
    expect(state?.userCode).toBe('ABCD-1234');

    state = reduceOAuthFlowEvent(state, {
      type: 'progress',
      providerId: 'github-copilot',
      message: 'Enabling models...',
    });
    expect(state?.phase).toBe('exchanging');

    state = reduceOAuthFlowEvent(state, {
      type: 'login_success',
      providerId: 'github-copilot',
      availableCount: 14,
    });
    expect(state?.phase).toBe('success');
    expect(state?.availableCount).toBe(14);
  });

  it('attaches extension_ui_request select/input onto active OAuth flow', () => {
    const base = reduceOAuthFlowEvent(null, {
      type: 'select_prompt',
      providerId: 'openai-codex',
      providerName: 'OpenAI Codex',
      message: 'Select OpenAI Codex login method:',
      options: [
        { id: 'browser', label: 'Browser login (default)' },
        { id: 'device_code', label: 'Device code login (headless)' },
      ],
    });
    const attached = attachAuthExtensionRequest(base, {
      id: 'req-1',
      method: 'select',
      title: '[picode-auth:select]Select OpenAI Codex login method:',
      options: ['Browser login (default)', 'Device code login (headless)'],
    });
    expect(attached.phase).toBe('selecting');
    expect(attached.selectPrompt?.request?.id).toBe('req-1');
    expect(attached.selectPrompt?.options).toHaveLength(2);
  });

  it('parses valid bridge events and formats source labels safely', () => {
    expect(parseAuthBridgeEvent('{"type":"providers_snapshot"}')?.type).toBe('providers_snapshot');
    expect(parseAuthBridgeEvent('invalid-json')).toBeNull();
    expect(authSourceLabel({ id: 'openai', name: 'OpenAI', authType: 'api_key', configured: true, source: 'environment', sourceLabel: 'OPENAI_API_KEY' })).toContain('OPENAI_API_KEY');
    expect(encodeBase64Url('http://localhost:1455/auth/callback?code=123')).not.toContain('=');
  });
});
