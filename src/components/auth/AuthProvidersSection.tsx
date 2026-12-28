import { useEffect, useMemo, useState } from 'react';
import { Check, KeyRound, LogIn, LogOut, RotateCw, Search, ShieldCheck, Sparkles, X } from 'lucide-react';
import { authSourceLabel } from '../../lib/auth-flow';
import type { AppSnapshot, AuthProviderInfo } from '../../lib/types';
import { controller } from '../../app/controller';

function formatExpiryHint(provider: AuthProviderInfo): string | null {
  if (provider.credentialType !== 'oauth' || !provider.expiresAt) return null;
  if (provider.expired) return '令牌将在下次调用时自动刷新';
  const mins = Math.max(1, Math.round((provider.expiresAt - Date.now()) / 60_000));
  if (mins < 60) return `有效约 ${mins} 分钟`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `有效约 ${hours} 小时`;
  return `有效约 ${Math.round(hours / 24)} 天`;
}

export function AuthProvidersSection({ snapshot }: { snapshot: AppSnapshot }) {
  const [apiKeyQuery, setApiKeyQuery] = useState('');
  const [editingApiKeyId, setEditingApiKeyId] = useState<string | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [savingKey, setSavingKey] = useState(false);

  useEffect(() => {
    void controller.loadAuthProviders();
  }, [snapshot.hasActivePiSession]);

  const oauthProviders = useMemo(
    () => snapshot.authProviders.filter((item) => item.authType === 'oauth'),
    [snapshot.authProviders],
  );

  const apiKeyProviders = useMemo(() => {
    const needle = apiKeyQuery.trim().toLowerCase();
    return snapshot.authProviders
      .filter((item) => item.authType === 'api_key')
      .filter(
        (item) =>
          !needle ||
          `${item.name} ${item.id}`.toLowerCase().includes(needle),
      );
  }, [apiKeyQuery, snapshot.authProviders]);

  const saveKey = async (providerId: string) => {
    if (!apiKeyInput.trim()) return;
    setSavingKey(true);
    try {
      const ok = await controller.saveProviderApiKey(providerId, apiKeyInput);
      if (ok) {
        setEditingApiKeyId(null);
        setApiKeyInput('');
      }
    } finally {
      setSavingKey(false);
    }
  };

  return (
    <div className="pane-section">
      <div className="pane-section-head">
        <div>
          <div className="pane-section-title">订阅账号与 Pi 原生认证</div>
          <p className="pane-section-note">
            支持 GitHub Copilot、OpenAI Codex、Claude Pro/Max 及扩展注册的自定义 OAuth 登录，凭据统一保存在{' '}
            <code>auth.json</code> 并与终端版 Pi 完全互通。
          </p>
        </div>
        <div className="pane-section-actions">
          <button
            className="settings-action-btn"
            type="button"
            disabled={snapshot.authProvidersLoading}
            onClick={() => void controller.loadAuthProviders()}
          >
            <RotateCw size={13} />
            <span>{snapshot.authProvidersLoading ? '刷新中…' : '刷新状态'}</span>
          </button>
        </div>
      </div>

      {snapshot.authConfigPath ? (
        <div className="settings-meta-chip mb-3" title={snapshot.authConfigPath}>
          <span className="flex-none text-[12px] font-medium text-dim">凭据文件</span>
          <span className="min-w-0 overflow-hidden font-mono text-[12px] leading-[1.4] text-secondary text-ellipsis whitespace-nowrap">
            {snapshot.authConfigPath}
          </span>
        </div>
      ) : null}

      <div className="mb-2 flex items-center gap-2 text-[12px] font-medium text-primary">
        <ShieldCheck size={14} className="text-accent-text" aria-hidden="true" />
        <span>OAuth 订阅登录（{oauthProviders.length}）</span>
      </div>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-2.5">
        {oauthProviders.map((provider) => {
          const expiry = formatExpiryHint(provider);
          return (
            <article
              key={provider.id}
              className={`flex flex-col justify-between gap-2.5 rounded-[10px] border bg-muted p-3 transition-colors duration-[var(--duration-fast)] ${
                provider.configured
                  ? 'border-[color-mix(in_srgb,var(--success)_34%,var(--border))]'
                  : 'border-line hover:border-line-hover'
              }`}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <strong className="text-[13px] font-medium text-primary">{provider.name}</strong>
                  {provider.isCustomOAuth ? (
                    <span className="catalog-tag">
                      <Sparkles size={10} className="mr-1 inline" />
                      扩展注册
                    </span>
                  ) : null}
                  {provider.configured ? (
                    <span className="catalog-tag ok">
                      <Check size={10} className="mr-0.5 inline" />
                      已登录
                    </span>
                  ) : (
                    <span className="catalog-tag">未登录</span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[12px] text-dim">
                  <span>{provider.id}</span>
                  {typeof provider.modelCount === 'number' && provider.modelCount > 0 ? (
                    <span>· {provider.modelCount} 个模型</span>
                  ) : null}
                </div>
                {provider.enterpriseUrl ? (
                  <div className="mt-1 truncate font-mono text-[12px] text-secondary">
                    Enterprise: {provider.enterpriseUrl}
                  </div>
                ) : null}
                {expiry ? (
                  <div className="mt-1 text-[12px] text-dim">{expiry}</div>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-t-divider pt-2">
                {provider.configured ? (
                  <>
                    <button
                      className="settings-action-btn min-h-[28px]! px-2.5! text-[12px]!"
                      type="button"
                      disabled={!snapshot.hasActivePiSession}
                      title={!snapshot.hasActivePiSession ? '请先打开一个项目或会话' : undefined}
                      onClick={() => void controller.startOAuthLogin(provider.id, provider.name)}
                    >
                      重新登录
                    </button>
                    <button
                      className="settings-action-btn danger min-h-[28px]! px-2.5! text-[12px]!"
                      type="button"
                      onClick={() => void controller.logoutProvider(provider.id)}
                    >
                      <LogOut size={12} />
                      <span>退出</span>
                    </button>
                  </>
                ) : (
                  <button
                    className="settings-action-btn primary min-h-[28px]! px-3! text-[12px]!"
                    type="button"
                    disabled={!snapshot.hasActivePiSession}
                    title={!snapshot.hasActivePiSession ? '请先打开一个项目或会话' : undefined}
                    onClick={() => void controller.startOAuthLogin(provider.id, provider.name)}
                  >
                    <LogIn size={12} />
                    <span>登录</span>
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {!snapshot.hasActivePiSession ? (
        <p className="settings-help mt-2">
          提示：当前未连接 Pi 会话；打开任意项目或新建对话后即可发起 OAuth 登录。
        </p>
      ) : null}

      <details className="group mt-4 border-t border-t-line pt-3">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[12px] font-medium text-secondary hover:text-primary [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-1.5">
            <KeyRound size={13} className="text-dim" />
            <span>内置供应商 API Key 快捷配置（写入 auth.json · {apiKeyProviders.length} 个）</span>
          </span>
          <span className="text-[12px] text-dim">展开配置</span>
        </summary>

        <div className="mt-3 flex flex-col gap-2.5">
          <label className="flex h-8 w-full max-w-[320px] items-center gap-2 rounded-[8px] border border-line bg-muted px-2.5 text-dim focus-within:border-accent">
            <Search size={13} />
            <input
              type="search"
              className="h-full w-full min-w-0 border-0 bg-transparent text-[12px] text-primary outline-none"
              placeholder="筛选内置供应商（如 openai、anthropic、google）"
              value={apiKeyQuery}
              onChange={(event) => setApiKeyQuery(event.target.value)}
            />
          </label>

          <div className="flex flex-col gap-1.5">
            {apiKeyProviders.map((provider) => {
              const isEditing = editingApiKeyId === provider.id;
              const storedInAuth = provider.credentialType === 'api_key' || provider.source === 'stored';
              return (
                <div
                  key={provider.id}
                  className="rounded-[8px] border border-line bg-muted px-3 py-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <strong className="text-[12px] font-medium text-primary">{provider.name}</strong>
                        <span className="font-mono text-[12px] text-dim">{provider.id}</span>
                        <span className={`catalog-tag ${provider.configured ? 'ok' : ''}`}>
                          {authSourceLabel(provider)}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        className="settings-action-btn min-h-[26px]! px-2! text-[12px]!"
                        type="button"
                        onClick={() => {
                          setEditingApiKeyId(isEditing ? null : provider.id);
                          setApiKeyInput('');
                        }}
                      >
                        {isEditing ? '收起' : storedInAuth ? '更新 Key' : '配置 Key'}
                      </button>
                      {storedInAuth ? (
                        <button
                          className="settings-action-btn danger min-h-[26px]! px-2! text-[12px]!"
                          type="button"
                          onClick={() => void controller.logoutProvider(provider.id)}
                        >
                          清除
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {isEditing ? (
                    <form
                      className="mt-2 flex items-center gap-2 border-t border-t-divider pt-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void saveKey(provider.id);
                      }}
                    >
                      <input
                        className="settings-text-input flex-1 font-mono text-[12px]"
                        type="password"
                        autoFocus
                        value={apiKeyInput}
                        placeholder={`输入 ${provider.id} 的 API Key`}
                        onChange={(event) => setApiKeyInput(event.target.value)}
                      />
                      <button
                        className="settings-action-btn primary min-h-[30px]!"
                        type="submit"
                        disabled={savingKey || !apiKeyInput.trim()}
                      >
                        {savingKey ? '保存中…' : '保存'}
                      </button>
                      <button
                        className="icon-btn"
                        type="button"
                        aria-label="取消"
                        onClick={() => {
                          setEditingApiKeyId(null);
                          setApiKeyInput('');
                        }}
                      >
                        <X size={13} />
                      </button>
                    </form>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </details>
    </div>
  );
}
