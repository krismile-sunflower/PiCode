import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, LogIn } from 'lucide-react';
import { controller } from '../../app/controller';
import type { AppSnapshot, ModelInfo } from '../../lib/types';
import { shortModelName } from '../../lib/utils';

interface ModelPickerProps {
  snapshot: AppSnapshot;
  direction?: 'up' | 'down';
}

export function ModelPicker({ snapshot, direction = 'up' }: ModelPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [coords, setCoords] = useState<{ left: number; top?: number; bottom?: number; width: number }>({
    left: 16,
    bottom: 80,
    width: 330,
  });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOpenPicker = (event: Event) => {
      const detail = (event as CustomEvent<{ query?: string }>).detail;
      setQuery(detail?.query || '');
      setOpen(true);
    };
    window.addEventListener('pi-studio:open-model-picker', onOpenPicker);
    return () => window.removeEventListener('pi-studio:open-model-picker', onOpenPicker);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const reposition = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const width = Math.min(340, Math.max(240, window.innerWidth - 24));
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
      if (direction === 'up') {
        const bottom = Math.max(12, window.innerHeight - rect.top + 8);
        setCoords({ left, bottom, width });
        return;
      }
      const top = Math.min(window.innerHeight - 360, rect.bottom + 8);
      setCoords({ left, top, width });
    };
    reposition();
    window.addEventListener('resize', reposition);
    return () => window.removeEventListener('resize', reposition);
  }, [direction, open, query]);

  const currentProvider =
    snapshot.currentModelProvider && snapshot.currentModelProvider !== 'unknown'
      ? snapshot.currentModelProvider
      : snapshot.defaultProvider;

  const allModels = useMemo(() => {
    const result = new Map<string, ModelInfo>();
    for (const model of snapshot.models || []) {
      if (model.provider && model.id) result.set(`${model.provider}:${model.id}`, model);
    }
    for (const [provider, config] of Object.entries(snapshot.modelsConfig?.providers || {})) {
      for (const model of config.models || []) {
        if (!model.id || result.has(`${provider}:${model.id}`)) continue;
        result.set(`${provider}:${model.id}`, {
          id: model.id,
          name: model.name,
          provider,
          contextWindow: model.contextWindow,
        });
      }
    }
    return [...result.values()];
  }, [snapshot.models, snapshot.modelsConfig]);

  const models = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return allModels.filter(
      (model) => !normalized || `${model.id} ${model.name || ''}`.toLowerCase().includes(normalized),
    );
  }, [allModels, query]);

  const multiProvider = useMemo(
    () => new Set(allModels.map((model) => model.provider).filter(Boolean)).size > 1,
    [allModels],
  );

  const currentModelLabel = shortModelName(snapshot.currentModelId || '') || '选择模型';

  const selectModel = async (model: ModelInfo) => {
    setOpen(false);
    setQuery('');
    await controller.setModel(model);
  };

  return (
    <>
      <button
        ref={triggerRef}
        className={`inline-flex h-7 items-center gap-1 rounded-[6px] border border-transparent bg-transparent px-2 text-[12px] text-secondary cursor-pointer transition-[color,background-color,border-color] duration-[var(--duration-fast)] hover:border-line hover:bg-glass-hover hover:text-primary active:bg-muted max-compact:max-w-[120px]${
          open ? ' border-line! bg-muted! text-primary!' : ''
        }`}
        type="button"
        title="切换模型"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="max-w-[148px] overflow-hidden font-mono text-[12px] text-ellipsis whitespace-nowrap">
          {currentModelLabel}
        </span>
        <ChevronDown
          size={11}
          className={`flex-none opacity-70 transition-transform duration-[var(--duration-fast)] ease-[var(--ease)]${
            open ? ' rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>
      {open
        ? createPortal(
            <div
              ref={menuRef}
              className="fixed z-[1001] flex max-h-[400px] flex-col overflow-hidden rounded-[12px] border border-line-hover bg-elevated p-2 shadow-lg animate-[paletteEnter_var(--duration-fast)_var(--ease)]"
              style={{
                left: coords.left,
                width: coords.width,
                ...(coords.bottom !== undefined ? { bottom: coords.bottom } : { top: coords.top }),
              }}
              role="listbox"
              aria-label="选择模型"
            >
              <div className="flex items-center justify-between gap-3 px-1 pt-[3px] pb-[9px] text-[12px] font-medium text-primary">
                <span>选择模型</span>
                <span className="max-w-[150px] overflow-hidden rounded-full bg-accent-subtle px-[7px] py-0.5 text-[12px] font-medium text-accent-text text-ellipsis whitespace-nowrap">
                  {currentProvider || '未选择供应商'}
                </span>
              </div>
              <input
                className="mb-[7px] h-9 w-full rounded-lg border border-line bg-muted px-[11px] text-[12px] text-primary outline-0 focus:border-accent focus:shadow-[0_0_0_2px_var(--accent-subtle)] placeholder:text-dim"
                type="search"
                aria-label="搜索模型"
                placeholder="搜索全部供应商的模型…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                autoFocus
              />
              <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
                {models.length ? (
                  models.map((model) => {
                    const active =
                      model.id === snapshot.currentModelId && model.provider === currentProvider;
                    const context = model.contextWindow || model.context_window || 0;
                    return (
                      <button
                        className={`grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-transparent px-[9px] py-[7px] text-left text-secondary cursor-pointer appearance-none hover:border-line hover:bg-glass-hover hover:text-primary${
                          active
                            ? ' border-[color-mix(in_srgb,var(--accent)_24%,var(--border))] bg-accent-subtle text-accent-text'
                            : ''
                        }`}
                        type="button"
                        role="option"
                        aria-selected={active}
                        title={model.id}
                        key={`${model.provider || ''}:${model.id}`}
                        onClick={() => void selectModel(model)}
                      >
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="min-w-0 overflow-hidden font-mono text-[12px] leading-[1.3] text-ellipsis whitespace-nowrap">
                            {shortModelName(model.id)}
                          </span>
                          {model.name && model.name !== model.id ? (
                            <span className="min-w-0 overflow-hidden text-[12px] leading-[1.25] text-dim text-ellipsis whitespace-nowrap">
                              {model.name}
                            </span>
                          ) : null}
                        </span>
                        <span className="inline-flex min-w-[34px] items-center justify-end gap-[7px] text-accent-text">
                          {multiProvider ? (
                            <span className="flex-none font-mono text-[12px] leading-none text-dim">
                              {model.provider}
                            </span>
                          ) : null}
                          {context ? (
                            <span className="flex-none font-mono text-[12px] leading-none text-dim">
                              {Math.round(context / 1000)}k
                            </span>
                          ) : null}
                          {active ? <Check size={13} /> : null}
                        </span>
                      </button>
                    );
                  })
                ) : (
                  <div className="flex flex-col items-center gap-2.5 px-2.5 py-5 text-center text-[12px] text-dim">
                    <span>当前供应商没有可用模型</span>
                    <button
                      type="button"
                      className="settings-action-btn primary min-h-[28px]! px-2.5! text-[12px]!"
                      onClick={() => {
                        setOpen(false);
                        controller.openLoginPicker();
                      }}
                    >
                      <LogIn size={12} />
                      <span>登录 AI 账号</span>
                    </button>
                  </div>
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
