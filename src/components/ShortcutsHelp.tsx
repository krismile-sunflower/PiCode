import { useEffect, useRef, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';

interface ShortcutGroup {
  title: string;
  items: Array<{ keys: ReactNode; label: string }>;
}

/**
 * Single source of truth for the app's key bindings.
 *
 * Everything listed here is bound somewhere in `App.tsx`, `Composer`, or the
 * permission card. Previously the only way to find most of these was to run
 * `/hotkeys` inside the CLI.
 */
export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: '全局',
    items: [
      { keys: 'Ctrl+K', label: '打开命令面板' },
      { keys: 'Ctrl+N', label: '新建会话' },
      { keys: 'Ctrl+B', label: '显示/隐藏会话栏' },
      { keys: 'Ctrl+Shift+F', label: '显示/隐藏文件栏' },
      { keys: 'Ctrl+Shift+G', label: '打开 Git 变更审阅' },
      { keys: 'Ctrl+/', label: '打开这份快捷键清单' },
      { keys: 'Esc', label: '逐级退出（面板 / 视图 / 停止生成）' },
    ],
  },
  {
    title: '输入框',
    items: [
      { keys: '/', label: '从任意位置聚焦输入框' },
      { keys: 'Enter', label: '发送' },
      { keys: 'Shift+Enter', label: '换行' },
      { keys: 'Ctrl+V', label: '粘贴截图或拖入文件' },
      { keys: <><ArrowUp size={10} aria-hidden="true" /> / <ArrowDown size={10} aria-hidden="true" /></>, label: '回溯最近 50 条输入历史' },
      { keys: '/ + Tab', label: '补全斜杠命令' },
    ],
  },
  {
    title: '权限请求',
    items: [
      { keys: 'Ctrl+Enter', label: '仅允许本次' },
      { keys: 'Ctrl+Shift+Enter', label: '本会话允许' },
      { keys: 'Esc', label: '拒绝（5 分钟无响应自动拒绝）' },
    ],
  },
  {
    title: '桌面端全局热键',
    items: [
      { keys: 'Ctrl+Alt+T', label: '显示/隐藏 PiCode 窗口' },
      { keys: 'Ctrl+Alt+N', label: '唤起窗口并打开项目启动器' },
    ],
  },
];

export function ShortcutsHelp({ open, onClose }: { open: boolean; onClose(): void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    restoreFocus.current = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      restoreFocus.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[640] flex items-center justify-center bg-[rgba(4,6,10,0.5)] p-6 backdrop-blur-[3px] animate-[dialogBackdropEnter_var(--duration-fast)_var(--ease)]"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="max-h-[78vh] w-[min(720px,100%)] overflow-auto rounded-lg border border-line-hover bg-panel px-[22px] pb-[22px] pt-5 shadow-lg animate-[paletteEnter_var(--duration-fast)_var(--ease)] will-change-[opacity,transform]"
        role="dialog"
        aria-modal="true"
        aria-label="键盘快捷键"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-3.5 flex items-center justify-between text-[13px] text-primary">
          <strong>键盘快捷键</strong>
          <button className="icon-btn" type="button" ref={closeRef} aria-label="关闭" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-x-7 gap-y-4">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.title}>
              <div className="eyebrow mb-2">{group.title}</div>
              {group.items.map((item) => (
                <div
                  className="flex items-center justify-between gap-3 border-b border-line py-[5px] text-[12px] text-secondary last:border-b-0"
                  key={`${group.title}-${item.keys}`}
                >
                  <span>{item.label}</span>
                  <kbd>{item.keys}</kbd>
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
