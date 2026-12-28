import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Eye, ShieldAlert, ShieldCheck } from 'lucide-react';
import { controller } from '../../app/controller';
import {
  normalizePermissionMode,
  PERMISSION_MODES,
  type PermissionModeId,
} from '../../lib/permission-risk';
import type { AppSnapshot } from '../../lib/types';
import { confirmDialog } from '../ConfirmDialog';

interface PermissionPickerProps {
  snapshot: AppSnapshot;
  direction?: 'up' | 'down';
}

export function PermissionPicker({ snapshot, direction = 'up' }: PermissionPickerProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ left: number; top?: number; bottom?: number; width: number }>({
    left: 16,
    bottom: 80,
    width: 300,
  });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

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
      const width = Math.min(300, window.innerWidth - 24);
      const left = Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12));
      if (direction === 'up') {
        const bottom = Math.max(12, window.innerHeight - rect.top + 8);
        setCoords({ left, bottom, width });
        return;
      }
      const menuHeight = menuRef.current?.offsetHeight || 320;
      const top = Math.max(12, Math.min(window.innerHeight - menuHeight - 12, rect.bottom + 8));
      setCoords({ left, top, width });
    };
    reposition();
    window.addEventListener('resize', reposition);
    return () => window.removeEventListener('resize', reposition);
  }, [direction, open]);

  const activePermissionMode = normalizePermissionMode(snapshot.settings?.permissionMode);
  const activePermissionMeta =
    PERMISSION_MODES.find((item) => item.id === activePermissionMode) || PERMISSION_MODES[0];
  const currentProjectTrusted = Boolean(
    !snapshot.workspace?.noFolder &&
      snapshot.workspace?.path &&
      (snapshot.settings?.trustedProjectPaths || []).includes(snapshot.workspace.path),
  );

  const switchPermissionMode = async (mode: PermissionModeId) => {
    if (mode === activePermissionMode) {
      setOpen(false);
      return;
    }
    if (mode === 'full-access') {
      const ok = await confirmDialog({
        title: '切换到「完全访问」权限？',
        message: '开启后，Pi 修改文件和执行终端命令时将不再弹窗确认，请确保当前工作区可信。',
        confirmLabel: '启用完全访问',
      });
      if (!ok) return;
    }
    setOpen(false);
    await controller.setPermissionMode(mode);
  };

  return (
    <>
      <button
        ref={triggerRef}
        className={`inline-flex h-7 items-center gap-1.5 rounded-[8px] border px-2.5 text-[12px] font-medium cursor-pointer transition-[color,background-color,border-color] duration-[var(--duration-fast)] ${
          activePermissionMode === 'full-access'
            ? 'border-[color-mix(in_srgb,var(--warning)_45%,var(--border))] bg-[color-mix(in_srgb,var(--warning)_12%,var(--bg-panel))] text-warning hover:border-warning'
            : activePermissionMode === 'read-only'
              ? 'border-[color-mix(in_srgb,var(--tool-accent)_38%,var(--border))] bg-[color-mix(in_srgb,var(--tool-accent)_10%,var(--bg-panel))] text-tool-accent-text hover:border-tool-accent'
              : open
                ? 'border-line-hover bg-elevated text-primary'
                : 'border-line bg-panel text-primary hover:border-line-hover hover:bg-elevated'
        }`}
        type="button"
        title={`工具执行权限：${activePermissionMeta.label}`}
        aria-label={`工具执行权限：${activePermissionMeta.label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {activePermissionMode === 'full-access' ? (
          <ShieldAlert size={13} className="flex-none" aria-hidden="true" />
        ) : activePermissionMode === 'read-only' ? (
          <Eye size={13} className="flex-none" aria-hidden="true" />
        ) : (
          <ShieldCheck size={13} className="flex-none" aria-hidden="true" />
        )}
        <span className="whitespace-nowrap">{activePermissionMeta.shortLabel}</span>
        <ChevronDown
          size={11}
          className={`flex-none opacity-70 transition-transform duration-[var(--duration-fast)]${
            open ? ' rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>
      {open
        ? createPortal(
            <div
              ref={menuRef}
              className="fixed z-[1001] rounded-[12px] border border-line-hover bg-elevated p-3 [box-shadow:var(--shadow-inset),var(--shadow-lg)] animate-[paletteEnter_var(--duration-fast)_var(--ease)]"
              style={{
                left: coords.left,
                width: coords.width,
                ...(coords.bottom !== undefined ? { bottom: coords.bottom } : { top: coords.top }),
              }}
              role="menu"
              aria-label="切换工具执行权限"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-primary">工具执行权限</span>
                <span className="font-mono text-[12px] text-dim">{activePermissionMeta.label}</span>
              </div>
              <div className="flex flex-col gap-1.5">
                {PERMISSION_MODES.map((item) => {
                  const active = item.id === activePermissionMode;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      className={`flex flex-col items-start gap-0.5 rounded-[8px] border px-2.5 py-2 text-left cursor-pointer transition-[border-color,background-color] duration-[var(--duration-fast)] ${
                        active
                          ? item.id === 'full-access'
                            ? 'border-[color-mix(in_srgb,var(--warning)_50%,var(--border))] bg-[color-mix(in_srgb,var(--warning)_12%,var(--bg-panel))]'
                            : 'border-accent bg-accent-subtle'
                          : 'border-line bg-panel hover:border-line-hover hover:bg-muted'
                      }`}
                      onClick={() => void switchPermissionMode(item.id)}
                    >
                      <span className="flex w-full items-center justify-between gap-2 text-[12px] font-medium text-primary">
                        <span>{item.label}</span>
                        {active ? (
                          <Check
                            size={12}
                            className={item.id === 'full-access' ? 'text-warning' : 'text-accent-text'}
                          />
                        ) : null}
                      </span>
                      <span className="text-[12px] leading-[1.45] text-dim">{item.description}</span>
                    </button>
                  );
                })}
              </div>
              {!snapshot.workspace?.noFolder && snapshot.workspace?.path ? (
                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-divider pt-2.5 text-[12px]">
                  <span className="text-dim">
                    当前项目：
                    {currentProjectTrusted ? (
                      <strong className="font-medium text-success">已信任</strong>
                    ) : (
                      <strong className="font-medium text-secondary">未信任</strong>
                    )}
                  </span>
                  <button
                    type="button"
                    className="rounded-[6px] border border-line bg-panel px-2 py-0.5 text-[12px] text-secondary cursor-pointer hover:border-line-hover hover:text-primary"
                    onClick={() => {
                      setOpen(false);
                      void controller.setProjectTrusted(
                        snapshot.workspace.path,
                        !currentProjectTrusted,
                      );
                    }}
                  >
                    {currentProjectTrusted ? '撤销信任' : '信任项目'}
                  </button>
                </div>
              ) : null}
              <div className="mt-2 flex items-center justify-between gap-2 border-t border-divider pt-2 text-[12px]">
                <button
                  type="button"
                  className="border-0 bg-transparent p-0 text-[12px] text-accent-text cursor-pointer hover:underline"
                  onClick={() => {
                    setOpen(false);
                    localStorage.setItem('pi-studio:settings-section', 'permissions');
                    controller.setView('settings');
                  }}
                >
                  权限设置
                </button>
                <button
                  type="button"
                  className="border-0 bg-transparent p-0 text-[12px] text-secondary cursor-pointer hover:text-primary hover:underline"
                  onClick={() => {
                    setOpen(false);
                    void controller.openAuditLog();
                  }}
                >
                  打开审计日志
                </button>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
