import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CircleAlert,
  CircleCheck,
  Copy,
  ExternalLink,
  KeyRound,
  LoaderCircle,
  LogIn,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { authSourceLabel } from '../../lib/auth-flow';
import type { AppSnapshot, AuthProviderInfo } from '../../lib/types';
import { controller } from '../../app/controller';

export function OAuthLoginDialog({ snapshot }: { snapshot: AppSnapshot }) {
  const flow = snapshot.oauthFlow;
  const pickerOpen = snapshot.loginPickerOpen && !flow;

  const [pickerQuery, setPickerQuery] = useState('');
  const [selectedKeyProvider, setSelectedKeyProvider] = useState<AuthProviderInfo | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [savingKey, setSavingKey] = useState(false);

  const [textInput, setTextInput] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!pickerOpen) {
      setPickerQuery('');
      setSelectedKeyProvider(null);
      setApiKeyInput('');
    }
  }, [pickerOpen]);

  useEffect(() => {
    setTextInput('');
    setManualInput('');
    setCopiedCode(false);
    setCopiedUrl(false);
    if (flow?.phase === 'prompting') {
      window.requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [flow?.phase, flow?.providerId]);

  useEffect(() => {
    if (!pickerOpen && !flow) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (flow) controller.closeOAuthDialog();
      else controller.closeLoginPicker();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [flow, pickerOpen]);

  const filteredProviders = useMemo(() => {
    const needle = pickerQuery.trim().toLowerCase();
    return snapshot.authProviders.filter(
      (item) => !needle || `${item.name} ${item.id}`.toLowerCase().includes(needle),
    );
  }, [pickerQuery, snapshot.authProviders]);

  const oauthList = useMemo(
    () => filteredProviders.filter((item) => item.authType === 'oauth'),
    [filteredProviders],
  );
  const apiKeyList = useMemo(
    () => filteredProviders.filter((item) => item.authType === 'api_key'),
    [filteredProviders],
  );

  if (!pickerOpen && !flow) return null;

  const copyText = (value: string, target: 'code' | 'url') => {
    void navigator.clipboard.writeText(value);
    if (target === 'code') {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } else {
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    }
  };

  if (pickerOpen) {
    return (
      <div
        className="fixed inset-0 z-[820] grid place-items-center bg-[rgba(3,5,9,0.58)] p-5 [backdrop-filter:blur(4px)] animate-[dialogBackdropEnter_var(--duration-fast)_var(--ease)]"
        role="presentation"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) controller.closeLoginPicker();
        }}
      >
        <div
          className="flex max-h-[min(640px,84vh)] w-[min(540px,100%)] flex-col overflow-hidden rounded-[12px] border border-line-hover bg-elevated shadow-lg animate-[paletteEnter_var(--duration-fast)_var(--ease)]"
          role="dialog"
          aria-modal="true"
          aria-label="登录模型账号"
        >
          <div className="flex items-center justify-between gap-3 border-b border-b-divider px-4 py-3.5">
            <div>
              <div className="text-[14px] font-medium text-primary">登录模型账号</div>
              <div className="text-[12px] text-dim">
                选择 OAuth 订阅登录或配置内置供应商 API Key（写入 auth.json）
              </div>
            </div>
            <button
              className="icon-btn"
              type="button"
              aria-label="关闭"
              onClick={() => controller.closeLoginPicker()}
            >
              <X size={16} />
            </button>
          </div>

          {selectedKeyProvider ? (
            <form
              className="flex flex-col gap-3 p-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (!apiKeyInput.trim()) return;
                setSavingKey(true);
                void controller
                  .saveProviderApiKey(selectedKeyProvider.id, apiKeyInput)
                  .then((ok) => {
                    if (ok) controller.closeLoginPicker();
                  })
                  .finally(() => setSavingKey(false));
              }}
            >
              <div className="text-[13px] font-medium text-primary">
                配置 {selectedKeyProvider.name}（{selectedKeyProvider.id}）API Key
              </div>
              <input
                className="settings-text-input font-mono"
                type="password"
                autoFocus
                value={apiKeyInput}
                placeholder={`输入 ${selectedKeyProvider.id} 的 API Key`}
                onChange={(event) => setApiKeyInput(event.target.value)}
              />
              <div className="flex justify-end gap-2">
                <button
                  className="settings-action-btn"
                  type="button"
                  onClick={() => setSelectedKeyProvider(null)}
                >
                  返回
                </button>
                <button
                  className="settings-action-btn primary"
                  type="submit"
                  disabled={savingKey || !apiKeyInput.trim()}
                >
                  {savingKey ? '保存中…' : '保存到 auth.json'}
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="border-b border-b-divider px-4 py-2.5">
                <label className="flex h-8 items-center gap-2 rounded-[8px] border border-line bg-muted px-2.5 text-dim focus-within:border-accent">
                  <Search size={14} />
                  <input
                    type="search"
                    autoFocus
                    className="h-full w-full min-w-0 border-0 bg-transparent text-[13px] text-primary outline-none"
                    placeholder="搜索提供商（如 copilot、codex、claude、openai）"
                    value={pickerQuery}
                    onChange={(event) => setPickerQuery(event.target.value)}
                  />
                </label>
              </div>

              <div className="min-h-0 flex-1 overflow-auto p-3">
                {oauthList.length > 0 ? (
                  <div className="mb-3">
                    <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[12px] font-medium text-dim">
                      <ShieldCheck size={12} />
                      <span>OAuth 订阅账号</span>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {oauthList.map((item) => (
                        <button
                          key={`oauth:${item.id}`}
                          type="button"
                          className="flex w-full items-center justify-between gap-3 rounded-[8px] border border-line bg-panel px-3 py-2.5 text-left transition-colors duration-[var(--duration-fast)] hover:border-line-hover hover:bg-muted"
                          onClick={() => void controller.startOAuthLogin(item.id, item.name)}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <strong className="text-[13px] font-medium text-primary">{item.name}</strong>
                              {item.isCustomOAuth ? <span className="catalog-tag">扩展注册</span> : null}
                            </div>
                            <div className="mt-0.5 font-mono text-[12px] text-dim">{item.id}</div>
                          </div>
                          <div className="flex flex-none items-center gap-2">
                            <span className={`catalog-tag ${item.configured ? 'ok' : ''}`}>
                              {authSourceLabel(item)}
                            </span>
                            <LogIn size={14} className="text-accent-text" />
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {apiKeyList.length > 0 ? (
                  <div>
                    <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[12px] font-medium text-dim">
                      <KeyRound size={12} />
                      <span>内置供应商 API Key</span>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {apiKeyList.map((item) => (
                        <button
                          key={`key:${item.id}`}
                          type="button"
                          className="flex w-full items-center justify-between gap-3 rounded-[8px] border border-line bg-panel px-3 py-2 text-left transition-colors duration-[var(--duration-fast)] hover:border-line-hover hover:bg-muted"
                          onClick={() => {
                            setSelectedKeyProvider(item);
                            setApiKeyInput('');
                          }}
                        >
                          <div className="min-w-0">
                            <strong className="text-[13px] font-medium text-primary">{item.name}</strong>
                            <span className="ml-2 font-mono text-[12px] text-dim">{item.id}</span>
                          </div>
                          <span className={`catalog-tag ${item.configured ? 'ok' : ''}`}>
                            {authSourceLabel(item)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {oauthList.length === 0 && apiKeyList.length === 0 ? (
                  <div className="py-8 text-center text-[13px] text-dim">
                    没有匹配的模型提供商
                  </div>
                ) : null}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // Active OAuth wizard
  const activeFlow = flow!;
  const isPending = [
    'starting',
    'selecting',
    'prompting',
    'waiting_device_code',
    'waiting_browser',
    'exchanging',
  ].includes(activeFlow.phase);

  return (
    <div
      className="fixed inset-0 z-[830] grid place-items-center bg-[rgba(3,5,9,0.62)] p-5 [backdrop-filter:blur(4px)] animate-[dialogBackdropEnter_var(--duration-fast)_var(--ease)]"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isPending) {
          controller.closeOAuthDialog();
        }
      }}
    >
      <div
        className="w-[min(480px,100%)] rounded-[12px] border border-line-hover bg-elevated p-5 shadow-lg animate-[paletteEnter_var(--duration-fast)_var(--ease)]"
        role="dialog"
        aria-modal="true"
        aria-label={`登录 ${activeFlow.providerName}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="eyebrow">OAuth 订阅认证</span>
            <h3 className="m-0 text-[16px] font-medium text-primary">
              登录 {activeFlow.providerName}
            </h3>
          </div>
          <button
            className="icon-btn"
            type="button"
            aria-label="关闭或取消登录"
            onClick={() => controller.closeOAuthDialog()}
          >
            <X size={16} />
          </button>
        </div>

        <div className="mt-4">
          {activeFlow.phase === 'starting' ? (
            <div className="flex items-center gap-2.5 rounded-[8px] border border-line bg-panel px-3.5 py-4 text-[13px] text-secondary">
              <LoaderCircle size={16} className="animate-spin text-accent-text" />
              <span>正在初始化认证流程…</span>
            </div>
          ) : null}

          {activeFlow.phase === 'selecting' && activeFlow.selectPrompt ? (
            <div className="flex flex-col gap-2.5">
              <p className="m-0 text-[13px] text-secondary">{activeFlow.selectPrompt.message}</p>
              <div className="flex flex-col gap-2">
                {activeFlow.selectPrompt.options.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    disabled={!activeFlow.selectPrompt?.request}
                    className="w-full rounded-[8px] border border-line bg-panel px-3.5 py-2.5 text-left text-[13px] font-medium text-primary transition-colors duration-[var(--duration-fast)] hover:border-accent hover:bg-muted disabled:opacity-50"
                    onClick={() => controller.submitOAuthSelect(option.id, option.label)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {activeFlow.phase === 'prompting' && activeFlow.textPrompt ? (
            <form
              className="flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                controller.submitOAuthPrompt(textInput);
              }}
            >
              <p className="m-0 text-[13px] text-secondary">{activeFlow.textPrompt.message}</p>
              <input
                ref={inputRef}
                className="settings-text-input font-mono"
                type="text"
                value={textInput}
                placeholder={activeFlow.textPrompt.placeholder || ''}
                onChange={(event) => setTextInput(event.target.value)}
              />
              <div className="flex flex-wrap justify-end gap-2">
                {activeFlow.textPrompt.allowEmpty ? (
                  <button
                    className="settings-action-btn"
                    type="button"
                    disabled={!activeFlow.textPrompt.request}
                    onClick={() => controller.submitOAuthPrompt('')}
                  >
                    留空使用默认
                  </button>
                ) : null}
                <button
                  className="settings-action-btn primary"
                  type="submit"
                  disabled={
                    !activeFlow.textPrompt.request ||
                    (!activeFlow.textPrompt.allowEmpty && !textInput.trim())
                  }
                >
                  继续
                </button>
              </div>
            </form>
          ) : null}

          {activeFlow.phase === 'waiting_device_code' ? (
            <div className="flex flex-col gap-3">
              <p className="m-0 text-[13px] text-secondary">
                请在浏览器中打开验证页面，并输入下方一次性设备验证码：
              </p>
              <div className="flex items-center justify-between gap-3 rounded-[10px] border border-[color-mix(in_srgb,var(--accent)_36%,var(--border))] bg-panel px-4 py-3">
                <code className="font-mono text-[20px] font-medium tracking-wider text-primary">
                  {activeFlow.userCode || ''}
                </code>
                <button
                  className="settings-action-btn"
                  type="button"
                  onClick={() => activeFlow.userCode && copyText(activeFlow.userCode, 'code')}
                >
                  {copiedCode ? <Check size={13} className="text-success" /> : <Copy size={13} />}
                  <span>{copiedCode ? '已复制' : '复制代码'}</span>
                </button>
              </div>
              {activeFlow.verificationUri ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-line bg-muted px-3 py-2 text-[12px]">
                  <span className="min-w-0 flex-1 truncate font-mono text-dim" title={activeFlow.verificationUri}>
                    {activeFlow.verificationUri}
                  </span>
                  <button
                    className="settings-action-btn primary min-h-[28px]!"
                    type="button"
                    onClick={() =>
                      activeFlow.verificationUri &&
                      void controller.openAuthUrl(activeFlow.verificationUri)
                    }
                  >
                    <ExternalLink size={12} />
                    <span>打开验证页</span>
                  </button>
                </div>
              ) : null}
              <div className="flex items-center gap-2 text-[12px] text-dim">
                <LoaderCircle size={13} className="animate-spin text-accent-text" />
                <span>等待你在浏览器中完成授权…</span>
              </div>
            </div>
          ) : null}

          {activeFlow.phase === 'waiting_browser' ? (
            <div className="flex flex-col gap-3">
              <p className="m-0 text-[13px] text-secondary">
                {activeFlow.instructions || '已尝试在默认浏览器中打开登录页面，请在浏览器中完成授权。'}
              </p>
              {activeFlow.authUrl ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    className="settings-action-btn primary"
                    type="button"
                    onClick={() => activeFlow.authUrl && void controller.openAuthUrl(activeFlow.authUrl)}
                  >
                    <ExternalLink size={13} />
                    <span>打开登录页面</span>
                  </button>
                  <button
                    className="settings-action-btn"
                    type="button"
                    onClick={() => activeFlow.authUrl && copyText(activeFlow.authUrl, 'url')}
                  >
                    {copiedUrl ? <Check size={13} className="text-success" /> : <Copy size={13} />}
                    <span>{copiedUrl ? '已复制链接' : '复制登录链接'}</span>
                  </button>
                </div>
              ) : null}
              {activeFlow.usesCallbackServer ? (
                <form
                  className="mt-1 flex flex-col gap-2 border-t border-t-divider pt-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void controller.submitManualOAuthCode(manualInput);
                  }}
                >
                  <label className="text-[12px] text-dim">
                    如果浏览器回调未自动跳转（或处于远程环境），可在此粘贴完整回调 URL 或授权码：
                  </label>
                  <div className="flex gap-2">
                    <input
                      className="settings-text-input flex-1 font-mono text-[12px]"
                      type="text"
                      value={manualInput}
                      placeholder="http://localhost:1455/auth/callback?code=..."
                      onChange={(event) => setManualInput(event.target.value)}
                    />
                    <button
                      className="settings-action-btn"
                      type="submit"
                      disabled={!manualInput.trim()}
                    >
                      提交
                    </button>
                  </div>
                </form>
              ) : null}
              <div className="flex items-center gap-2 text-[12px] text-dim">
                <LoaderCircle size={13} className="animate-spin text-accent-text" />
                <span>正在等待授权回调…</span>
              </div>
            </div>
          ) : null}

          {activeFlow.phase === 'exchanging' ? (
            <div className="flex items-center gap-2.5 rounded-[8px] border border-line bg-panel px-3.5 py-4 text-[13px] text-secondary">
              <LoaderCircle size={16} className="animate-spin text-accent-text" />
              <span>{activeFlow.progressMessage || '正在完成授权并启用模型…'}</span>
            </div>
          ) : null}

          {activeFlow.phase === 'success' ? (
            <div className="flex items-start gap-2.5 rounded-[8px] border border-[color-mix(in_srgb,var(--success)_34%,var(--border))] bg-[color-mix(in_srgb,var(--success)_7%,var(--bg-panel))] px-3.5 py-3 text-[13px] text-primary">
              <CircleCheck size={16} className="mt-0.5 flex-none text-success" />
              <div>
                <strong>{activeFlow.providerName} 登录成功</strong>
                <div className="mt-0.5 text-[12px] text-secondary">
                  凭据已保存至 auth.json，
                  {typeof activeFlow.availableCount === 'number'
                    ? `当前共有 ${activeFlow.availableCount} 个可用模型。`
                    : '模型列表已刷新。'}
                </div>
              </div>
            </div>
          ) : null}

          {activeFlow.phase === 'error' ? (
            <div className="flex items-start gap-2.5 rounded-[8px] border border-[color-mix(in_srgb,var(--error)_38%,var(--border))] bg-[color-mix(in_srgb,var(--error)_7%,var(--bg-panel))] px-3.5 py-3 text-[13px] text-error">
              <CircleAlert size={16} className="mt-0.5 flex-none" />
              <div className="min-w-0 break-words">{activeFlow.error || '登录失败，请重试。'}</div>
            </div>
          ) : null}

          {activeFlow.phase === 'cancelled' ? (
            <div className="rounded-[8px] border border-line bg-panel px-3.5 py-3 text-[13px] text-secondary">
              已取消本次登录。
            </div>
          ) : null}
        </div>

        <div className="mt-4 flex justify-end gap-2">
          {isPending ? (
            <button
              className="settings-action-btn"
              type="button"
              onClick={() => void controller.cancelOAuthLogin()}
            >
              取消登录
            </button>
          ) : (
            <>
              {activeFlow.phase === 'error' ? (
                <button
                  className="settings-action-btn"
                  type="button"
                  onClick={() =>
                    void controller.startOAuthLogin(activeFlow.providerId, activeFlow.providerName)
                  }
                >
                  重试
                </button>
              ) : null}
              <button
                className="settings-action-btn primary"
                type="button"
                onClick={() => controller.closeOAuthDialog()}
              >
                完成
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
