import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { OAuthLoginDialog } from './OAuthLoginDialog';
import { appStore } from '../../app/store';
import { controller } from '../../app/controller';

describe('OAuthLoginDialog', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    appStore.update({
      loginPickerOpen: false,
      oauthFlow: null,
      authProviders: [
        { id: 'github-copilot', name: 'GitHub Copilot', authType: 'oauth', configured: false },
        { id: 'custom-sso', name: 'Custom SSO', authType: 'oauth', isCustomOAuth: true, configured: true },
        { id: 'openai', name: 'OpenAI', authType: 'api_key', configured: false },
      ],
    });
  });

  it('renders quick login picker and triggers OAuth login', () => {
    const startSpy = vi.spyOn(controller, 'startOAuthLogin').mockResolvedValue();
    appStore.update({ loginPickerOpen: true });

    render(<OAuthLoginDialog snapshot={appStore.getSnapshot()} />);
    expect(screen.getByText('GitHub Copilot')).toBeInTheDocument();
    expect(screen.getByText('扩展注册')).toBeInTheDocument();

    fireEvent.click(screen.getByText('GitHub Copilot'));
    expect(startSpy).toHaveBeenCalledWith('github-copilot', 'GitHub Copilot');
  });

  it('renders device code flow with verification code and cancel button', () => {
    const cancelSpy = vi.spyOn(controller, 'cancelOAuthLogin').mockResolvedValue();
    appStore.update({
      oauthFlow: {
        providerId: 'github-copilot',
        providerName: 'GitHub Copilot',
        phase: 'waiting_device_code',
        userCode: 'WXYZ-9876',
        verificationUri: 'https://github.com/login/device',
      },
    });

    render(<OAuthLoginDialog snapshot={appStore.getSnapshot()} />);
    expect(screen.getByText('WXYZ-9876')).toBeInTheDocument();
    expect(screen.getByText('打开验证页')).toBeInTheDocument();

    fireEvent.click(screen.getByText('取消登录'));
    expect(cancelSpy).toHaveBeenCalled();
  });

  it('renders browser flow with manual callback paste input', () => {
    const submitSpy = vi.spyOn(controller, 'submitManualOAuthCode').mockResolvedValue();
    appStore.update({
      oauthFlow: {
        providerId: 'openai-codex',
        providerName: 'ChatGPT Plus/Pro (Codex Subscription)',
        phase: 'waiting_browser',
        authUrl: 'https://auth.openai.com/oauth/authorize?state=1',
        usesCallbackServer: true,
      },
    });

    render(<OAuthLoginDialog snapshot={appStore.getSnapshot()} />);
    const input = screen.getByPlaceholderText('http://localhost:1455/auth/callback?code=...');
    fireEvent.change(input, { target: { value: 'http://localhost:1455/auth/callback?code=abc&state=1' } });
    fireEvent.click(screen.getByText('提交'));
    expect(submitSpy).toHaveBeenCalledWith('http://localhost:1455/auth/callback?code=abc&state=1');
  });
});
