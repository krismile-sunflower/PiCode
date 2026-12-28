import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { controller } from '../../app/controller';
import {
  isAuthExtensionRequest,
  isInteractiveExtensionRequest,
  isPermissionRequest,
} from '../../lib/extension-ui';
import type { ExtensionUiRequest } from '../../lib/types';

function optionLabel(option: string | { label: string; value: unknown }): string {
  return typeof option === 'string' ? option : option.label;
}

function optionValue(option: string | { label: string; value: unknown }): unknown {
  return typeof option === 'string' ? option : option.value;
}

export function ExtensionDialog({ request }: { request: ExtensionUiRequest | null }) {
  const [value, setValue] = useState('');
  const fieldRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!request || !isInteractiveExtensionRequest(request)) return;
    setValue(String(request?.value || request?.defaultValue || request?.prefill || ''));
    const timeout = request.timeout
      ? window.setTimeout(
          () => controller.respondToExtension(request, { cancelled: true }),
          Number(request.timeout),
        )
      : null;
    window.requestAnimationFrame(() => fieldRef.current?.focus());
    return () => {
      if (timeout != null) window.clearTimeout(timeout);
    };
  }, [request]);
  if (
    !request ||
    !isInteractiveExtensionRequest(request) ||
    isPermissionRequest(request) ||
    isAuthExtensionRequest(request)
  ) {
    return null;
  }
  const cancel = () => controller.respondToExtension(request, { cancelled: true });
  const title =
    request.title ||
    (
      {
        select: '请选择',
        confirm: '确认操作',
        input: '输入内容',
        editor: '编辑内容',
        notify: '扩展通知',
      } as Record<string, string>
    )[request.method] ||
    '扩展请求';
  return (
    <div
      id="dialog-container"
      className="fixed inset-0 z-[800] grid place-items-center bg-[rgba(3,5,9,0.58)] p-5 [backdrop-filter:blur(4px)] animate-[dialogBackdropEnter_var(--duration-fast)_var(--ease)]"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) cancel();
      }}
    >
      <div
        className="w-[min(480px,100%)] max-h-[min(680px,86vh)] overflow-auto rounded-[12px] border border-line-hover bg-elevated p-5 shadow-lg animate-[paletteEnter_var(--duration-fast)_var(--ease)] will-change-[opacity,transform]"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onKeyDown={(event: ReactKeyboardEvent) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            cancel();
          }
          if (event.key === 'Enter' && request.method === 'input') {
            event.preventDefault();
            controller.respondToExtension(
              request,
              value.trim() ? { value: value.trim() } : { cancelled: true },
            );
          }
        }}
      >
        <div className="text-[15px] font-medium text-primary whitespace-pre-wrap">{title}</div>
        {request.message ? <div className="mt-2 text-secondary">{request.message}</div> : null}
        {request.method === 'select' ? (
          <div className="mt-3.5 grid gap-1.5">
            {(request.options || []).map((option) => (
              <button
                className="w-full rounded-[8px] border border-line bg-panel px-[11px] py-2.5 text-left text-secondary cursor-pointer hover:border-line-hover hover:bg-muted hover:text-primary"
                type="button"
                key={optionLabel(option)}
                onClick={() =>
                  controller.respondToExtension(request, { value: optionValue(option) })
                }
              >
                {optionLabel(option)}
              </button>
            ))}
          </div>
        ) : null}
        {request.method === 'input' ? (
          <input
            ref={fieldRef as React.RefObject<HTMLInputElement>}
            className="mt-3.5 w-full rounded-[8px] border border-line bg-panel px-2.5 py-[9px] text-primary outline-0 focus:border-accent focus:shadow-[0_0_0_3px_var(--accent-subtle)]"
            type="text"
            placeholder={String(request.placeholder || '')}
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        ) : null}
        {request.method === 'editor' ? (
          <textarea
            ref={fieldRef as React.RefObject<HTMLTextAreaElement>}
            className="mt-3.5 min-h-[140px] w-full resize-y rounded-[8px] border border-line bg-panel px-2.5 py-[9px] font-mono text-[12px] leading-[1.55] text-primary outline-0 focus:border-accent focus:shadow-[0_0_0_3px_var(--accent-subtle)]"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          {request.method !== 'notify' ? (
            <button
              className="min-h-[34px] min-w-[76px] rounded-lg border border-line bg-panel px-[13px] text-secondary cursor-pointer enabled:hover:border-line-hover enabled:hover:bg-muted enabled:hover:text-primary disabled:cursor-not-allowed disabled:opacity-45"
              type="button"
              onClick={() =>
                request.method === 'confirm'
                  ? controller.respondToExtension(request, { confirmed: false })
                  : cancel()
              }
            >
              取消
            </button>
          ) : null}
          {request.method === 'confirm' ? (
            <button
              className={`min-h-[34px] min-w-[76px] rounded-lg px-[13px] text-white cursor-pointer enabled:hover:border-line-hover enabled:hover:bg-muted enabled:hover:text-primary disabled:cursor-not-allowed disabled:opacity-45 ${
                request.destructive ? 'border-error bg-error' : 'border-accent bg-accent'
              }`}
              type="button"
              onClick={() => controller.respondToExtension(request, { confirmed: true })}
            >
              确认
            </button>
          ) : null}
          {request.method === 'input' || request.method === 'editor' ? (
            <button
              className="min-h-[34px] min-w-[76px] rounded-lg border border-accent-strong bg-accent-strong px-[13px] text-white cursor-pointer enabled:hover:border-accent-hover enabled:hover:bg-muted enabled:hover:text-primary disabled:cursor-not-allowed disabled:opacity-45"
              type="button"
              onClick={() =>
                controller.respondToExtension(request, value ? { value } : { cancelled: true })
              }
            >
              {request.method === 'editor' ? '保存' : '提交'}
            </button>
          ) : null}
          {request.method === 'notify' ? (
            <button
              className="min-h-[34px] min-w-[76px] rounded-lg border border-accent-strong bg-accent-strong px-[13px] text-white cursor-pointer enabled:hover:border-accent-hover enabled:hover:bg-muted enabled:hover:text-primary disabled:cursor-not-allowed disabled:opacity-45"
              type="button"
              onClick={() => controller.respondToExtension(request, { acknowledged: true })}
            >
              知道了
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
