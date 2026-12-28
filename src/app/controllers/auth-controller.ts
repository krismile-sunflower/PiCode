import { invoke } from '@tauri-apps/api/core';
import {
  attachAuthExtensionRequest,
  encodeBase64Url,
  mergeAuthProviders,
  parseAuthBridgeEvent,
  reduceOAuthFlowEvent,
} from '../../lib/auth-flow';
import { isDesktop } from '../../lib/desktop';
import type {
  AuthProviderInfo,
  AuthSummaryResponse,
  ExtensionUiRequest,
  OAuthFlowState,
} from '../../lib/types';
import { uniqueId } from '../../lib/utils';
import { notify } from '../controller-contracts';
import { appStore } from '../store';

export interface AuthControllerHost {
  hasActiveRuntime(): boolean;
  sendPiExtensionCommand(command: string): Promise<boolean>;
  respondToExtension(request: ExtensionUiRequest, response: Record<string, unknown>): void;
  loadModels(options?: { tryRefresh?: boolean }): Promise<void>;
  loadSlashCommands(): Promise<void>;
}

interface PendingCompletion {
  resolve: (output: string) => void;
  reject: (error: Error) => void;
  timer: number;
}

export class AuthController {
  private lastSummary: AuthSummaryResponse | null = null;
  private liveProviders: AuthProviderInfo[] = [];
  private pendingCompletions = new Map<string, PendingCompletion>();

  constructor(private readonly host: AuthControllerHost) {}

  openLoginPicker(): void {
    appStore.update({ loginPickerOpen: true });
    void this.loadAuthProviders();
  }

  closeLoginPicker(): void {
    appStore.update({ loginPickerOpen: false });
  }

  closeOAuthDialog(): void {
    const flow = appStore.getSnapshot().oauthFlow;
    if (
      flow &&
      ['starting', 'selecting', 'prompting', 'waiting_device_code', 'waiting_browser', 'exchanging'].includes(
        flow.phase,
      )
    ) {
      void this.cancelOAuthLogin();
      return;
    }
    appStore.update({ oauthFlow: null });
  }

  async loadAuthProviders(): Promise<void> {
    appStore.update({ authProvidersLoading: true });
    try {
      if (isDesktop) {
        const summary = await invoke<AuthSummaryResponse>('get_auth_summary').catch(
          () => null,
        );
        if (summary) {
          this.lastSummary = summary;
          appStore.update({
            authConfigPath: summary.path,
            authProviders: mergeAuthProviders(this.liveProviders, summary),
          });
        }
      }

      if (this.host.hasActiveRuntime()) {
        await this.host.sendPiExtensionCommand('/pi-auth list');
      } else if (!this.liveProviders.length) {
        appStore.update({
          authProviders: mergeAuthProviders([], this.lastSummary),
        });
      }
    } finally {
      appStore.update({ authProvidersLoading: false });
    }
  }

  async reloadRuntimeAuth(): Promise<void> {
    if (isDesktop) {
      const summary = await invoke<AuthSummaryResponse>('get_auth_summary').catch(() => null);
      if (summary) {
        this.lastSummary = summary;
        appStore.update({
          authConfigPath: summary.path,
          authProviders: mergeAuthProviders(this.liveProviders, summary),
        });
      }
    }
    if (this.host.hasActiveRuntime()) {
      await this.host.sendPiExtensionCommand('/pi-auth reload');
    }
    await this.host.loadModels({ tryRefresh: false });
  }

  async startOAuthLogin(providerId: string, providerName?: string): Promise<void> {
    if (!this.host.hasActiveRuntime()) {
      notify(
        '需要先启动 Pi 会话',
        '请先打开一个项目或启动对话，然后再执行 OAuth 订阅登录。',
        'warning',
      );
      return;
    }
    const flow: OAuthFlowState = {
      providerId,
      providerName: providerName || providerId,
      phase: 'starting',
    };
    appStore.update({ loginPickerOpen: false, oauthFlow: flow });
    const ok = await this.host.sendPiExtensionCommand(`/pi-auth login ${providerId}`);
    if (!ok) {
      appStore.update({
        oauthFlow: {
          ...flow,
          phase: 'error',
          error: '无法向当前 Pi 会话发送登录命令，请确认连接正常后重试。',
        },
      });
    }
  }

  submitOAuthSelect(optionId: string, optionLabel?: string): void {
    const flow = appStore.getSnapshot().oauthFlow;
    const req = flow?.selectPrompt?.request;
    if (!req) return;
    this.host.respondToExtension(req, { value: optionLabel || optionId });
    appStore.update({
      oauthFlow: flow
        ? { ...flow, phase: 'starting', selectPrompt: undefined }
        : null,
    });
  }

  submitOAuthPrompt(value: string): void {
    const flow = appStore.getSnapshot().oauthFlow;
    const req = flow?.textPrompt?.request;
    if (!req) return;
    this.host.respondToExtension(req, { value });
    appStore.update({
      oauthFlow: flow
        ? { ...flow, phase: 'starting', textPrompt: undefined }
        : null,
    });
  }

  async submitManualOAuthCode(codeOrUrl: string): Promise<void> {
    const trimmed = codeOrUrl.trim();
    if (!trimmed) return;
    const encoded = encodeBase64Url(trimmed);
    const flow = appStore.getSnapshot().oauthFlow;
    if (flow) {
      appStore.update({
        oauthFlow: {
          ...flow,
          phase: 'exchanging',
          progressMessage: '正在交换授权令牌…',
        },
      });
    }
    await this.host.sendPiExtensionCommand(`/pi-auth manual-code ${encoded}`);
  }

  async cancelOAuthLogin(): Promise<void> {
    const flow = appStore.getSnapshot().oauthFlow;
    if (flow?.selectPrompt?.request) {
      this.host.respondToExtension(flow.selectPrompt.request, { cancelled: true });
    }
    if (flow?.textPrompt?.request) {
      this.host.respondToExtension(flow.textPrompt.request, { cancelled: true });
    }
    appStore.update({ oauthFlow: null });
    if (this.host.hasActiveRuntime()) {
      await this.host.sendPiExtensionCommand('/pi-auth cancel');
    }
  }

  async saveProviderApiKey(provider: string, apiKey: string): Promise<boolean> {
    if (!isDesktop) {
      notify('桌面端功能', '写入 auth.json 仅在 PiCode 桌面应用中可用。', 'warning');
      return false;
    }
    try {
      const summary = await invoke<AuthSummaryResponse>('save_provider_api_key', {
        request: { provider, apiKey },
      });
      this.lastSummary = summary;
      appStore.update({
        authConfigPath: summary.path,
        authProviders: mergeAuthProviders(this.liveProviders, summary),
      });
      await this.reloadRuntimeAuth();
      notify('凭据已保存', `${provider} 的 API Key 已安全写入 auth.json。`, 'success');
      return true;
    } catch (error) {
      notify('保存 API Key 失败', String(error), 'error');
      return false;
    }
  }

  async logoutProvider(providerId: string): Promise<boolean> {
    try {
      if (this.host.hasActiveRuntime()) {
        await this.host.sendPiExtensionCommand(`/pi-auth logout ${providerId}`);
      } else if (isDesktop) {
        const summary = await invoke<AuthSummaryResponse>('remove_provider_auth', {
          request: { provider: providerId },
        });
        this.lastSummary = summary;
        appStore.update({
          authConfigPath: summary.path,
          authProviders: mergeAuthProviders(this.liveProviders, summary),
        });
      }
      await this.host.loadModels({ tryRefresh: false });
      notify('已退出登录', `已移除 ${providerId} 在 auth.json 中的凭据。`, 'success');
      return true;
    } catch (error) {
      notify('退出登录失败', String(error), 'error');
      return false;
    }
  }

  async openAuthUrl(url: string): Promise<void> {
    if (!url) return;
    if (isDesktop) {
      try {
        await invoke('open_auth_url', { url });
        return;
      } catch (error) {
        notify('无法打开浏览器', String(error), 'error');
        return;
      }
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  handleExtensionUiRequest(request: ExtensionUiRequest): boolean {
    const flow = appStore.getSnapshot().oauthFlow;
    const updated = attachAuthExtensionRequest(flow, request);
    appStore.update({ oauthFlow: updated });
    return true;
  }

  handleAuthStatusEvent(rawStatus?: string): void {
    const event = parseAuthBridgeEvent(rawStatus);
    if (!event) return;

    if (Array.isArray(event.providers)) {
      this.liveProviders = event.providers;
      appStore.update({
        authProviders: mergeAuthProviders(event.providers, this.lastSummary),
      });
    }

    if (event.type === 'providers_snapshot' || event.type === 'logout_success') {
      if (event.type === 'logout_success') {
        void this.host.loadModels({ tryRefresh: false });
      }
      return;
    }

    const currentFlow = appStore.getSnapshot().oauthFlow;
    const nextFlow = reduceOAuthFlowEvent(currentFlow, event);
    if (nextFlow) {
      appStore.update({ oauthFlow: nextFlow });
    }

    if (event.type === 'auth_url' && event.url) {
      void this.openAuthUrl(event.url);
    }

    if (event.type === 'login_success') {
      if (isDesktop) {
        void invoke<AuthSummaryResponse>('get_auth_summary')
          .then((summary) => {
            this.lastSummary = summary;
            appStore.update({
              authConfigPath: summary.path,
              authProviders: mergeAuthProviders(this.liveProviders, summary),
            });
          })
          .catch(() => undefined);
      }
      void this.host.loadModels({ tryRefresh: false });
      void this.host.loadSlashCommands();
      notify(
        `${event.providerName || event.providerId || '账号'} 登录成功`,
        typeof event.availableCount === 'number'
          ? `当前共有 ${event.availableCount} 个可用模型。`
          : '凭据已保存至 ~/.pi/agent/auth.json。',
        'success',
      );
    } else if (event.type === 'login_error') {
      notify('登录失败', event.error || '请重试。', 'error');
    }
  }

  handleCompleteStatusEvent(rawStatus?: string): void {
    if (!rawStatus) return;
    try {
      const payload = JSON.parse(rawStatus) as {
        requestId?: string;
        output?: string;
        error?: string;
      };
      const requestId = payload.requestId;
      if (!requestId) return;
      const pending = this.pendingCompletions.get(requestId);
      if (!pending) return;
      window.clearTimeout(pending.timer);
      this.pendingCompletions.delete(requestId);
      if (payload.error) {
        pending.reject(new Error(payload.error));
      } else {
        pending.resolve(String(payload.output || '').trim());
      }
    } catch {
      // Ignore malformed status payloads.
    }
  }

  async completePromptViaPi(
    provider: string,
    modelId: string,
    prompt: string,
    thinkingLevel: string,
  ): Promise<string> {
    if (!this.host.hasActiveRuntime()) {
      throw new Error('Pi 会话未连接');
    }
    const requestId = uniqueId('picode-complete');
    const encoded = encodeBase64Url(
      JSON.stringify({ requestId, provider, modelId, prompt, thinkingLevel }),
    );
    return new Promise<string>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pendingCompletions.delete(requestId);
        reject(new Error('Pi 单次补全超时'));
      }, 30_000);
      this.pendingCompletions.set(requestId, { resolve, reject, timer });
      void this.host.sendPiExtensionCommand(`/pi-complete ${encoded}`).then((sent) => {
        if (!sent) {
          const entry = this.pendingCompletions.get(requestId);
          if (entry) {
            window.clearTimeout(entry.timer);
            this.pendingCompletions.delete(requestId);
            reject(new Error('无法发送补全命令'));
          }
        }
      });
    });
  }
}
