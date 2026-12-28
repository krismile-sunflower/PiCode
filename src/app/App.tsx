import { useCallback, useEffect, useRef, useState } from 'react';
import { applyTheme, getCurrentTheme } from '../lib/theme';
import { isPermissionRequest } from '../lib/extension-ui';
import type { FileAttachment, ImageAttachment } from '../lib/types';
import { controller } from './controller';
import { useAppSnapshot } from './store';
import { FileSidebar } from '../components/FileSidebar';
import { MessageList } from '../components/MessageList';
import { Sidebar } from '../components/Sidebar';
import { ConfirmHost } from '../components/ConfirmDialog';
import { ShortcutsHelp } from '../components/ShortcutsHelp';
import { Onboarding } from '../components/Onboarding';
import { OAuthLoginDialog } from '../components/auth/OAuthLoginDialog';
import { ChangesView, CommandCenterView, CustomizationView, ProjectsView, SettingsView } from '../components/Views';
import { EmptyChatHero } from '../components/chrome/EmptyChatHero';
import {
  CommandPalette,
  Composer,
  ExtensionDialog,
  Header,
  ToastRegion,
} from '../components/WorkbenchChrome';

function isMobile(): boolean {
  return window.innerWidth <= 720;
}

function usePanelResize(
  ref: React.RefObject<HTMLDivElement | null>,
  options: {
    cssVariable: string;
    storageKey: string;
    min: number;
    max: number;
    fallback: number;
    direction?: 1 | -1;
  },
): void {
  useEffect(() => {
    const handle = ref.current;
    if (!handle) return;
    const clamp = (value: string | number) => {
      const parsed = Number.parseInt(String(value), 10);
      return Number.isFinite(parsed)
        ? Math.min(options.max, Math.max(options.min, parsed))
        : options.fallback;
    };
    const initial = clamp(localStorage.getItem(options.storageKey) || options.fallback);
    document.documentElement.style.setProperty(options.cssVariable, `${initial}px`);
    handle.setAttribute('aria-valuemin', String(options.min));
    handle.setAttribute('aria-valuemax', String(options.max));
    handle.setAttribute('aria-valuenow', String(initial));

    const reset = () => {
      document.documentElement.style.setProperty(options.cssVariable, `${options.fallback}px`);
      localStorage.setItem(options.storageKey, String(options.fallback));
      handle.setAttribute('aria-valuenow', String(options.fallback));
    };
    const pointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const startX = event.clientX;
      const startWidth = clamp(
        getComputedStyle(document.documentElement).getPropertyValue(options.cssVariable),
      );
      document.body.classList.add('is-resizing');
      handle.setPointerCapture?.(event.pointerId);
      const move = (moveEvent: PointerEvent) => {
        const width = clamp(
          startWidth +
            (moveEvent.clientX - startX) * (options.direction ?? 1),
        );
        document.documentElement.style.setProperty(options.cssVariable, `${width}px`);
        handle.setAttribute('aria-valuenow', String(width));
      };
      const end = () => {
        const width = clamp(
          getComputedStyle(document.documentElement).getPropertyValue(options.cssVariable),
        );
        localStorage.setItem(options.storageKey, String(width));
        document.body.classList.remove('is-resizing');
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', end);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
    };
    handle.addEventListener('dblclick', reset);
    handle.addEventListener('pointerdown', pointerDown);
    return () => {
      handle.removeEventListener('dblclick', reset);
      handle.removeEventListener('pointerdown', pointerDown);
    };
  }, [options.cssVariable, options.direction, options.fallback, options.max, options.min, options.storageKey, ref]);
}

export function App() {
  const snapshot = useAppSnapshot();
  // Desktop always starts with the session sidebar open.
  const [sidebarOpen, setSidebarOpen] = useState(() => !isMobile());
  const [fileOpen, setFileOpen] = useState(
    () => localStorage.getItem('tau-file-sidebar') === 'open',
  );
  const [commandsOpen, setCommandsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<FileAttachment[]>([]);
  const [editingMessage, setEditingMessage] = useState<{ entryId: string; text: string; images?: ImageAttachment[] } | null>(null);
  const [planTabRequest, setPlanTabRequest] = useState(0);
  const sidebarResizer = useRef<HTMLDivElement>(null);
  const fileResizer = useRef<HTMLDivElement>(null);
  const lastAutoOpenedPlan = useRef('');

  useEffect(() => {
    setEditingMessage(null);
  }, [snapshot.selectedSessionFile]);

  usePanelResize(sidebarResizer, {
    cssVariable: '--sidebar-width',
    storageKey: 'pi-studio-sidebar-width',
    min: 240,
    max: 360,
    fallback: 288,
  });
  usePanelResize(fileResizer, {
    cssVariable: '--file-sidebar-width',
    storageKey: 'pi-studio-file-width',
    min: 240,
    max: 420,
    fallback: 300,
    direction: -1,
  });

  useEffect(() => {
    applyTheme(getCurrentTheme(), Boolean(localStorage.getItem('tau-theme')));
    void controller.initialize();
    return () => {
      void controller.dispose();
    };
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((value) => !value);
  }, []);

  const toggleFiles = useCallback(() => {
    setFileOpen((value) => {
      const next = !value;
      localStorage.setItem('tau-file-sidebar', next ? 'open' : 'closed');
      return next;
    });
  }, []);

  const openPlanPanel = useCallback(() => {
    setFileOpen(true);
    localStorage.setItem('tau-file-sidebar', 'open');
    setPlanTabRequest((value) => value + 1);
  }, []);

  useEffect(() => {
    const plan = snapshot.plan;
    if (isMobile() || plan.phase !== 'review' || !plan.steps.length) return;
    const key = `${snapshot.selectedSessionFile || 'active'}:${plan.updatedAt}`;
    if (lastAutoOpenedPlan.current === key) return;
    lastAutoOpenedPlan.current = key;
    openPlanPanel();
  }, [openPlanPanel, snapshot.plan, snapshot.selectedSessionFile]);

  useEffect(() => {
    let wasMobile = isMobile();
    const resize = () => {
      const mobile = isMobile();
      if (mobile && !wasMobile) setSidebarOpen(false);
      if (!mobile && wasMobile) setSidebarOpen(true);
      wasMobile = mobile;
    };
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  useEffect(() => {
    let startX = 0;
    let startY = 0;
    let tracking = false;
    const start = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch || touch.clientX >= 20 || !isMobile() || sidebarOpen) return;
      startX = touch.clientX;
      startY = touch.clientY;
      tracking = true;
    };
    const move = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!tracking || !touch) return;
      if (Math.abs(touch.clientY - startY) > touch.clientX - startX) tracking = false;
    };
    const end = (event: TouchEvent) => {
      const touch = event.changedTouches[0];
      if (tracking && touch && touch.clientX - startX > 60) setSidebarOpen(true);
      tracking = false;
    };
    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchmove', move, { passive: true });
    document.addEventListener('touchend', end, { passive: true });
    return () => {
      document.removeEventListener('touchstart', start);
      document.removeEventListener('touchmove', move);
      document.removeEventListener('touchend', end);
    };
  }, [sidebarOpen]);

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      const primary = event.metaKey || event.ctrlKey;
      if (primary && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandsOpen((value) => !value);
        return;
      }
      if (primary && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        void controller.newSession();
        return;
      }
      if (primary && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        toggleSidebar();
        return;
      }
      if (primary && event.shiftKey && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        toggleFiles();
        return;
      }
      if (primary && event.shiftKey && event.key.toLowerCase() === 'g') {
        event.preventDefault();
        controller.setView('changes');
        return;
      }
      if (primary && event.key === '/') {
        event.preventDefault();
        setShortcutsOpen((value) => !value);
        return;
      }
      if (event.key === 'Escape') {
        if (shortcutsOpen) setShortcutsOpen(false);
        else if (commandsOpen) setCommandsOpen(false);
        else if (snapshot.loginPickerOpen) controller.closeLoginPicker();
        else if (snapshot.view !== 'chat') controller.returnToChat();
        else if (snapshot.extensionUiRequest) {
          controller.respondToExtension(
            snapshot.extensionUiRequest,
            isPermissionRequest(snapshot.extensionUiRequest) ? { value: '拒绝' } : { cancelled: true },
          );
        }
        else if (fileOpen && window.innerWidth <= 960) setFileOpen(false);
        else if (snapshot.isStreaming) controller.abort();
        else if (sidebarOpen && isMobile()) setSidebarOpen(false);
        return;
      }
      const target = event.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        Boolean(target?.isContentEditable);
      if (event.key === '/' && !isInput) {
        event.preventDefault();
        document.querySelector<HTMLTextAreaElement>('#message-input')?.focus();
      }
    };
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  }, [commandsOpen, fileOpen, shortcutsOpen, sidebarOpen, snapshot.extensionUiRequest, snapshot.isStreaming, snapshot.loginPickerOpen, snapshot.view, toggleFiles, toggleSidebar]);

  useEffect(() => {
    const show = () => setShortcutsOpen(true);
    const openLogin = () => controller.openLoginPicker();
    const openFilePreview = () => setFileOpen(true);
    window.addEventListener('pi-studio:show-shortcuts', show);
    window.addEventListener('pi-studio:open-login-picker', openLogin);
    window.addEventListener('pi-studio:open-file-preview', openFilePreview);
    return () => {
      window.removeEventListener('pi-studio:show-shortcuts', show);
      window.removeEventListener('pi-studio:open-login-picker', openLogin);
      window.removeEventListener('pi-studio:open-file-preview', openFilePreview);
    };
  }, []);

  useEffect(() => {
    const visibility = () => {
      if (
        document.visibilityState === 'visible' &&
        !controller.transport.isOpen &&
        (!window.tauDesktop.isTauri || snapshot.hasActivePiSession)
      ) {
        controller.transport.forceReconnect();
      }
    };
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [snapshot.hasActivePiSession]);

  const isGitRepo = Boolean(snapshot.gitStatus?.isRepository);
  const hasConfiguredAuth =
    (snapshot.authProviders || []).some((item) => item.configured) ||
    Object.keys(snapshot.modelsConfig?.providers || {}).length > 0;
  const mcpToolCount = (snapshot.mcpRuntimeStatus || [])
    .filter((item) => item.status === 'connected')
    .reduce((sum, item) => sum + (item.toolCount || 0), 0);
  const isEmptyWelcomeChat =
    snapshot.view === 'chat' &&
    !snapshot.isStreaming &&
    !snapshot.sessionSwitching &&
    !snapshot.extensionUiRequest &&
    (snapshot.timeline.length === 0 ||
      snapshot.timeline.every((item) => item.kind === 'message' && Boolean(item.message.welcome)));

  const addPendingFile = (file: FileAttachment) => {
    setPendingFiles((current) =>
      current.some((item) => item.path === file.path) ? current : [...current, file],
    );
  };

  return (
    <>
      <div className="app-layout flex h-dvh w-full overflow-hidden bg-canvas" data-view={snapshot.view}>
        <Sidebar
          snapshot={snapshot}
          open={sidebarOpen}
          onToggle={toggleSidebar}
          onClose={() => setSidebarOpen(false)}
        />
        <div
          ref={sidebarResizer}
          className={`panel-resizer panel-resizer-left relative z-[130] w-1 flex-[0_0_4px] cursor-col-resize bg-transparent${sidebarOpen ? '' : ' hidden'} max-compact:hidden!`}
          role="separator"
          aria-orientation="vertical"
          aria-label="调整会话栏宽度"
        />
        <main className="main relative z-[1] flex h-full min-w-0 flex-[1_1_auto] flex-col overflow-hidden bg-canvas">
          <Header
            snapshot={snapshot}
            sidebarOpen={sidebarOpen}
            onOpenSidebar={() => setSidebarOpen(true)}
            fileOpen={fileOpen}
            onToggleFiles={toggleFiles}
          />
          {snapshot.view === 'command-center' ? <CommandCenterView snapshot={snapshot} /> : null}
          {snapshot.view === 'projects' ? <ProjectsView snapshot={snapshot} /> : null}
          {snapshot.view === 'changes' ? <ChangesView snapshot={snapshot} /> : null}
          {snapshot.view === 'settings' ? <SettingsView snapshot={snapshot} /> : null}
          {snapshot.view === 'customization' ? <CustomizationView snapshot={snapshot} /> : null}
          {snapshot.view === 'chat' ? (
            isEmptyWelcomeChat ? (
              <div className="relative z-[1] flex min-h-0 flex-auto flex-col overflow-hidden isolate">
                <EmptyChatHero
                  isGitRepo={isGitRepo}
                  noFolder={snapshot.workspace.noFolder}
                  hasConfiguredAuth={hasConfiguredAuth}
                  mcpToolCount={mcpToolCount}
                  composer={
                    <Composer
                      snapshot={snapshot}
                      pendingFiles={pendingFiles}
                      editingMessage={editingMessage}
                      variant="centered"
                      onCancelEditing={() => setEditingMessage(null)}
                      onRemoveFile={(path) =>
                        setPendingFiles((current) => current.filter((file) => file.path !== path))
                      }
                      onOpenCommands={() => setCommandsOpen(true)}
                    />
                  }
                />
              </div>
            ) : (
              <div className="relative z-[1] flex min-h-0 flex-auto flex-col overflow-hidden isolate">
                <MessageList
                  timeline={snapshot.timeline}
                  streaming={snapshot.isStreaming}
                  switching={snapshot.sessionSwitching}
                  isGitRepo={isGitRepo}
                  noFolder={snapshot.workspace.noFolder}
                  modelLabel={snapshot.currentModelId || ''}
                  hasConfiguredAuth={hasConfiguredAuth}
                  mcpToolCount={mcpToolCount}
                  extensionUiRequest={snapshot.extensionUiRequest}
                  onDeleteMessage={(entryId) => controller.deleteSessionMessage(entryId)}
                  onEditMessage={(message) => {
                    if (!message.sessionEntryId) return;
                    setEditingMessage({ entryId: message.sessionEntryId, text: message.content, images: message.images });
                  }}
                  onForkMessage={(entryId) => {
                    const filePath = snapshot.selectedSessionFile;
                    if (filePath) void controller.forkSession(filePath, entryId);
                  }}
                  onRegenerate={() => void controller.regenerateLastResponse()}
                  onOpenChanges={() => {
                    // The entry point sits at the end of a turn, so the review
                    // pane opens on this turn's changes rather than the whole tree.
                    void controller.setGitReviewScope('turn');
                    controller.setView('changes');
                  }}
                  onRespondToExtension={(request, response) => controller.respondToExtension(request, response)}
                  onAbort={() => controller.abort()}
                />
                <Composer
                  snapshot={snapshot}
                  pendingFiles={pendingFiles}
                  editingMessage={editingMessage}
                  variant="docked"
                  onCancelEditing={() => setEditingMessage(null)}
                  onRemoveFile={(path) =>
                    setPendingFiles((current) => current.filter((file) => file.path !== path))
                  }
                  onOpenCommands={() => setCommandsOpen(true)}
                />
              </div>
            )
          ) : null}
        </main>
        <div
          ref={fileResizer}
          className={`panel-resizer panel-resizer-right relative z-[130] w-1 flex-[0_0_4px] cursor-col-resize bg-transparent${fileOpen ? '' : ' hidden'} max-narrow:hidden!`}
          role="separator"
          aria-orientation="vertical"
          aria-label="调整文件栏宽度"
        />
        <FileSidebar
          rootPath={snapshot.workspace.path}
          open={fileOpen}
          snapshot={snapshot}
          planTabRequest={planTabRequest}
          onClose={() => {
            setFileOpen(false);
            localStorage.setItem('tau-file-sidebar', 'closed');
          }}
          onInsert={addPendingFile}
        />
      </div>
      <CommandPalette
        open={commandsOpen}
        onClose={() => setCommandsOpen(false)}
        onToggleSidebar={toggleSidebar}
        onToggleFiles={toggleFiles}
        onShowShortcuts={() => setShortcutsOpen(true)}
      />
      <ShortcutsHelp open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <ExtensionDialog request={snapshot.extensionUiRequest} />
      <OAuthLoginDialog snapshot={snapshot} />
      <Onboarding snapshot={snapshot} />
      <ConfirmHost />
      <ToastRegion />
    </>
  );
}
