import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ChartNoAxesColumn,
  ExternalLink,
  FileText,
  FolderTree,
  FoldVertical,
  Keyboard,
  LayoutGrid,
  LogIn,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Shrink,
  Sparkles,
  UnfoldVertical,
  type LucideIcon,
} from 'lucide-react';
import { controller } from '../../app/controller';
import { notify } from '../../app/controller-contracts';
import { WORKFLOW_PRESETS } from '../../lib/workflow-presets';

interface CommandPaletteProps {
  open: boolean;
  onClose(): void;
  onToggleSidebar(): void;
  onToggleFiles(): void;
  onShowShortcuts(): void;
}

interface CommandItem {
  icon: LucideIcon;
  label: string;
  description: string;
  shortcut?: string;
  keywords: string;
  action(): void | Promise<void>;
}

export function CommandPalette({
  open,
  onClose,
  onToggleSidebar,
  onToggleFiles,
  onShowShortcuts,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);
  const commands = useMemo<CommandItem[]>(
    () => [
      {
        icon: Activity,
        label: '打开任务指挥台',
        description: '查看并行实例、Subagents、待处理审批与定时任务',
        keywords: 'command center workbench 指挥台 任务',
        action: () => controller.setView('command-center'),
      },
      {
        icon: Plus,
        label: '新建会话',
        description: '在当前工作区创建一个新会话',
        shortcut: 'Ctrl+N',
        keywords: 'new session',
        action: () => controller.newSession(),
      },
      {
        icon: Shrink,
        label: '压缩上下文',
        description: '压缩当前会话以节省上下文空间',
        keywords: 'compact context',
        action: () => controller.compact(),
      },
      {
        icon: ExternalLink,
        label: '导出 HTML',
        description: '将当前会话导出为 HTML 文件',
        keywords: 'export html',
        action: () => controller.exportHtml(),
      },
      {
        icon: ChartNoAxesColumn,
        label: '会话统计',
        description: '显示消息、工具调用和 Token 统计',
        keywords: 'stats token',
        action: () => controller.showSessionStats(),
      },
      {
        icon: UnfoldVertical,
        label: '展开全部工具',
        description: '展开消息中的所有工具执行卡片',
        keywords: 'expand tools',
        action: () =>
          window.dispatchEvent(
            new CustomEvent('pi-studio:tool-expand', { detail: { expanded: true } }),
          ),
      },
      {
        icon: FoldVertical,
        label: '折叠全部工具',
        description: '折叠消息中的所有工具执行卡片',
        keywords: 'collapse tools',
        action: () =>
          window.dispatchEvent(
            new CustomEvent('pi-studio:tool-expand', { detail: { expanded: false } }),
          ),
      },
      {
        icon: PanelLeft,
        label: '切换会话栏',
        description: '显示或隐藏左侧会话栏',
        shortcut: 'Ctrl+B',
        keywords: 'sidebar',
        action: onToggleSidebar,
      },
      {
        icon: FolderTree,
        label: '切换文件栏',
        description: '显示或隐藏当前工作区文件',
        shortcut: 'Ctrl+Shift+F',
        keywords: 'files',
        action: onToggleFiles,
      },
      {
        icon: LayoutGrid,
        label: '打开项目',
        description: '查看并切换工作区项目',
        keywords: 'projects workspace',
        action: () => controller.setView('projects'),
      },
      {
        icon: FileText,
        label: '打开变更',
        description: '在主区域查看 Git 变更与差异',
        keywords: 'git changes diff 变更',
        action: () => controller.setView('changes'),
      },
      {
        icon: LogIn,
        label: '登录模型账号',
        description: '使用 GitHub Copilot、Codex、Claude 或 API Key 登录',
        keywords: 'login oauth copilot codex anthropic auth 登录 账号',
        action: () => controller.openLoginPicker(),
      },
      {
        icon: Settings,
        label: '打开设置',
        description: '管理外观、运行时和桌面行为',
        keywords: 'settings preferences',
        action: () => controller.setView('settings'),
      },
      {
        icon: Keyboard,
        label: '键盘快捷键',
        description: '查看全部快捷键与全局热键',
        shortcut: 'Ctrl+/',
        keywords: 'shortcuts hotkeys keyboard 快捷键',
        action: onShowShortcuts,
      },
      ...WORKFLOW_PRESETS.map((preset) => ({
        icon: Sparkles,
        label: `工作模式：${preset.label}`,
        description: preset.description,
        keywords: `workflow preset mode ${preset.id} ${preset.label} 工作模式 预设`,
        action: async () => {
          if (preset.mode === 'plan') await controller.enterPlan();
          else await controller.enterBuild();
          await controller.setThinkingLevel(preset.thinkingLevel);
          if (window.tauDesktop.isTauri) await controller.setPermissionMode(preset.permissionMode);
          notify(`已切换至「${preset.label}」`, preset.description, 'success');
        },
      })),
    ],
    [onShowShortcuts, onToggleFiles, onToggleSidebar],
  );
  const visible = commands.filter(
    (command) =>
      !query.trim() ||
      `${command.label} ${command.description} ${command.keywords}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    restoreFocus.current = document.activeElement as HTMLElement | null;
    window.requestAnimationFrame(() => inputRef.current?.focus());
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input, [href], select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', trap);
    return () => {
      window.removeEventListener('keydown', trap);
      restoreFocus.current?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  const run = (index = activeIndex) => {
    const command = visible[index];
    if (!command) return;
    onClose();
    void Promise.resolve(command.action());
  };
  return (
    <div
      className="fixed inset-0 z-[500] flex items-start justify-center bg-[rgba(3,5,9,0.6)] px-4 pt-[12vh] [backdrop-filter:blur(4px)] animate-[dialogBackdropEnter_var(--duration-fast)_var(--ease)] max-compact:pt-[8vh]"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="flex max-h-[min(600px,72vh)] w-[min(620px,100%)] flex-col overflow-hidden rounded-[12px] border border-line-hover bg-elevated shadow-lg animate-[paletteEnter_var(--duration-fast)_var(--ease)] will-change-[opacity,transform]"
        role="dialog"
        aria-modal="true"
        aria-label="命令面板"
        ref={dialogRef}
        onClick={(event) => event.stopPropagation()}
      >
        <label className="flex h-[56px] flex-none items-center gap-3 border-b border-b-line px-4 text-dim">
          <Search size={16} />
          <input
            ref={inputRef}
            type="search"
            placeholder="搜索命令…"
            className="h-full flex-1 border-0 bg-transparent text-[14px] text-primary outline-none"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActiveIndex((value) => Math.min(visible.length - 1, value + 1));
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActiveIndex((value) => Math.max(0, value - 1));
              }
              if (event.key === 'Enter') {
                event.preventDefault();
                run();
              }
              if (event.key === 'Escape') {
                event.preventDefault();
                onClose();
              }
            }}
          />
          <kbd>Esc</kbd>
        </label>
        <div className="flex-none px-4 pb-1.5 pt-3 text-[12px] font-medium text-dim">可用命令</div>
        <div className="min-h-0 flex-auto overflow-auto px-2 pb-2">
          {visible.length ? (
            visible.map((command, index) => {
              const IconComponent = command.icon;
              return (
                <button
                  className={`grid w-full min-h-[46px] grid-cols-[30px_minmax(0,1fr)_auto] items-center gap-3 rounded-[8px] border-0 bg-transparent px-2.5 py-2 text-left text-inherit cursor-pointer transition-colors duration-[var(--duration-fast)]${
                    index === activeIndex ? ' bg-accent-subtle!' : ''
                  } hover:bg-accent-subtle`}
                  type="button"
                  key={command.label}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => run(index)}
                >
                  <span
                    className={`grid h-[30px] w-[30px] place-items-center rounded-[7px] border border-line bg-muted ${
                      index === activeIndex
                        ? 'border-[color-mix(in_srgb,var(--accent)_32%,var(--border))] text-accent-text'
                        : 'text-secondary'
                    }`}
                  >
                    <IconComponent size={14} />
                  </span>
                  <span className="flex min-w-0 flex-col gap-[3px]">
                    <span className="overflow-hidden text-[13px] font-medium leading-[1.3] text-primary text-ellipsis whitespace-nowrap">
                      {command.label}
                    </span>
                    <span className="overflow-hidden text-[12px] leading-[1.3] text-dim text-ellipsis whitespace-nowrap">
                      {command.description}
                    </span>
                  </span>
                  {command.shortcut ? <kbd className="text-dim">{command.shortcut}</kbd> : <span />}
                </button>
              );
            })
          ) : (
            <div className="px-5 py-9 text-center text-[13px] text-dim">没有匹配的命令</div>
          )}
        </div>
        <div className="flex flex-none gap-4 border-t border-t-line px-4 py-2.5 text-[12px] text-dim">
          <span>
            <ArrowUp size={10} className="inline-block align-[-1px]" />
            <ArrowDown size={10} className="inline-block align-[-1px]" /> 选择
          </span>
          <span>Enter 执行</span>
          <span>Ctrl+/ 查看全部快捷键</span>
        </div>
      </div>
    </div>
  );
}
