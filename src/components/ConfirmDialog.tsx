import { useEffect, useRef, useState } from 'react';

export interface ConfirmOptions {
  title: string;
  message?: string;
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export interface PromptOptions {
  title: string;
  message?: string;
  placeholder?: string;
  defaultValue?: string;
  confirmLabel?: string;
  cancelLabel?: string;
}

type PendingDialog =
  | (ConfirmOptions & {
      kind: 'confirm';
      id: number;
      resolve(value: boolean): void;
    })
  | (PromptOptions & {
      kind: 'prompt';
      id: number;
      resolve(value: string | null): void;
    });

let nextId = 1;
let publish: ((pending: PendingDialog | null) => void) | null = null;
let queued: PendingDialog | null = null;

/**
 * Themed replacement for `window.confirm`.
 *
 * The native dialog ignored the app's theme, could not be dismissed from the
 * keyboard in a predictable way, and blocked the whole webview. This resolves
 * to `true` only when the user explicitly confirms; if no host is mounted the
 * action is refused rather than silently allowed.
 */
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const pending: PendingDialog = { ...options, kind: 'confirm', id: nextId++, resolve };
    if (publish) publish(pending);
    else queued = pending;
  });
}

/**
 * Themed replacement for `window.prompt`.
 *
 * macOS WKWebView inside Tauri does not support native `window.prompt`,
 * silently returning `null`. This dialog stays themed, keyboard-accessible,
 * and consistent across desktop and browser runtimes.
 */
export function promptDialog(options: PromptOptions): Promise<string | null> {
  return new Promise((resolve) => {
    const pending: PendingDialog = { ...options, kind: 'prompt', id: nextId++, resolve };
    if (publish) publish(pending);
    else queued = pending;
  });
}

export function ConfirmHost() {
  const [pending, setPending] = useState<PendingDialog | null>(null);
  const [inputValue, setInputValue] = useState('');
  const confirmRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    publish = setPending;
    if (queued) {
      setPending(queued);
      queued = null;
    }
    return () => {
      publish = null;
    };
  }, []);

  useEffect(() => {
    if (!pending) return;
    if (pending.kind === 'prompt') {
      setInputValue(pending.defaultValue ?? '');
      window.requestAnimationFrame(() => {
        inputRef.current?.focus({ preventScroll: true });
        inputRef.current?.select();
      });
    } else {
      confirmRef.current?.focus({ preventScroll: true });
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (pending.kind === 'prompt') pending.resolve(null);
        else pending.resolve(false);
        setPending(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [pending]);

  if (!pending) return null;

  const cancel = () => {
    if (pending.kind === 'prompt') pending.resolve(null);
    else pending.resolve(false);
    setPending(null);
  };

  const confirm = () => {
    if (pending.kind === 'prompt') pending.resolve(inputValue);
    else pending.resolve(true);
    setPending(null);
  };

  return (
    <div
      className="fixed inset-0 z-[700] flex items-center justify-center bg-[rgba(4,6,10,0.58)] p-6 backdrop-blur-[4px] animate-[dialogBackdropEnter_var(--duration-fast)_var(--ease)]"
      role="presentation"
      onClick={cancel}
    >
      <div
        className="w-[min(420px,100%)] rounded-[12px] border border-line-hover bg-elevated p-5 [box-shadow:var(--shadow-inset),var(--shadow-lg)] animate-[paletteEnter_var(--duration-fast)_var(--ease)] will-change-[opacity,transform]"
        role={pending.kind === 'prompt' ? 'dialog' : 'alertdialog'}
        aria-modal="true"
        aria-labelledby={`confirm-title-${pending.id}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-1.5 text-[14px] font-medium text-primary" id={`confirm-title-${pending.id}`}>{pending.title}</div>
        {pending.message ? <p className="mb-1.5 text-[12px] leading-[1.55] text-secondary">{pending.message}</p> : null}
        {pending.kind === 'confirm' && pending.detail ? (
          <p className="mb-1 truncate font-mono text-[12px] leading-[1.5] text-dim" title={pending.detail}>{pending.detail}</p>
        ) : null}
        {pending.kind === 'prompt' ? (
          <form
            className="mt-3"
            onSubmit={(event) => {
              event.preventDefault();
              confirm();
            }}
          >
            <input
              ref={inputRef}
              className="settings-text-input font-mono"
              type="text"
              value={inputValue}
              placeholder={pending.placeholder}
              onChange={(event) => setInputValue(event.target.value)}
            />
            <div className="mt-4 flex justify-end gap-2">
              <button className="settings-action-btn" type="button" onClick={cancel}>
                {pending.cancelLabel || '取消'}
              </button>
              <button className="settings-action-btn primary" type="submit">
                {pending.confirmLabel || '确定'}
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-4 flex justify-end gap-2">
            <button className="settings-action-btn" type="button" onClick={cancel}>
              {pending.cancelLabel || '取消'}
            </button>
            <button
              className={`settings-action-btn ${pending.danger === false ? 'primary' : 'danger'}`}
              type="button"
              ref={confirmRef}
              onClick={confirm}
            >
              {pending.confirmLabel || '确认删除'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
