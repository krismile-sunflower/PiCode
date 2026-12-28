import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { invoke } from '@tauri-apps/api/core';
import {
  ArrowDown,
  ArrowUp,
  BookMarked,
  Brain,
  Check,
  ChevronDown,
  ClipboardList,
  Eye,
  Folder,
  GitBranch,
  Hammer,
  ImageIcon,
  LoaderCircle,
  Mic,
  PenLine,
  Plus,
  Settings,
  ShieldCheck,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { controller } from '../../app/controller';
import { notify } from '../../app/controller-contracts';
import {
  pushInputHistory,
  readDraft,
  readInputHistory,
  writeDraft,
  writeInputHistory,
} from '../../lib/composer-history';
import { apiJson, isDesktop } from '../../lib/desktop';
import {
  activeMemoriesForWorkspace,
  formatMemoriesForPrompt,
  hydrateMemoriesFromDisk,
  loadMemories,
  loadMemoryAutoInject,
  setMemoryAutoInject,
  subscribeMemories,
  type MemoryEntry,
} from '../../lib/memory';
import { applyMention, expandMentions, matchMention, relativeMention, type MentionMatch } from '../../lib/mentions';
import { readOptimizeTemplatePref, writeOptimizeTemplatePref } from '../../lib/prompt-optimizer';
import { availableThinkingLevels } from '../../lib/reasoning';
import { applySlashCompletion, fuzzyFilterCommands, matchSlashCommand } from '../../lib/slash-commands';
import { thinkingLevelLabel } from '../../lib/thinking';
import type { AppSnapshot, FileAttachment, ImageAttachment, SlashCommand } from '../../lib/types';
import { basename, extensionOf, imageExtensions, parseImagePaths } from '../../lib/utils';
import { Select } from '../Select';
import { ModelPicker } from './ModelPicker';
import { PermissionPicker } from './PermissionPicker';

const maxImageDimension = 2048;
const validMimeTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

async function processImage(file: File): Promise<ImageAttachment> {
  const inputMime = validMimeTypes.has(file.type) ? file.type : 'image/png';
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error('解析图片失败'));
    element.src = dataUrl;
  });
  let width = image.width;
  let height = image.height;
  if (width > maxImageDimension || height > maxImageDimension) {
    const scale = maxImageDimension / Math.max(width, height);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('浏览器不支持图片处理');
  context.drawImage(image, 0, 0, width, height);
  const mimeType = inputMime === 'image/jpeg' ? 'image/jpeg' : 'image/png';
  const encoded = canvas.toDataURL(mimeType, mimeType === 'image/jpeg' ? 0.85 : undefined);
  const data = encoded.split(',')[1];
  if (!data) throw new Error('图片编码失败');
  return { data, mimeType };
}

interface FileContentPayload {
  kind: string;
  name: string;
  mimeType: string;
  content?: string;
  reason?: string;
}

function isImageFile(file: File): boolean {
  return file.type.startsWith('image/') || imageExtensions.has(extensionOf(file.name));
}

function collectImageFiles(data: DataTransfer | null): File[] {
  if (!data) return [];
  const files: File[] = [];
  const seen = new Set<string>();
  const push = (file: File | null) => {
    if (!file || !isImageFile(file)) return;
    const key = `${file.name}:${file.size}:${file.lastModified}`;
    if (seen.has(key)) return;
    seen.add(key);
    files.push(file);
  };
  for (const item of Array.from(data.items || [])) {
    if (item.kind === 'file') push(item.getAsFile());
  }
  for (const file of Array.from(data.files || [])) push(file);
  return files;
}

function fileFromBase64(data: string, mimeType: string, name: string): File {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new File([bytes], name, { type: mimeType });
}

interface ComposerProps {
  snapshot: AppSnapshot;
  pendingFiles: FileAttachment[];
  editingMessage: { entryId: string; text: string; images?: ImageAttachment[] } | null;
  variant?: 'docked' | 'centered';
  onRemoveFile(path: string): void;
  onCancelEditing(): void;
  onOpenCommands(): void;
}

export function Composer({
  snapshot,
  pendingFiles,
  editingMessage,
  variant = 'docked',
  onRemoveFile,
  onCancelEditing,
  onOpenCommands,
}: ComposerProps) {
  const [text, setText] = useState(() => readDraft(snapshot.selectedSessionFile));
  const [history, setHistory] = useState<string[]>(() => readInputHistory());
  const [historyIndex, setHistoryIndex] = useState(-1);
  const draftBeforeHistory = useRef('');
  const activeDraftSession = useRef(snapshot.selectedSessionFile);
  const [images, setImages] = useState<ImageAttachment[]>([]);
  const [attachingCount, setAttachingCount] = useState(0);
  const [zoomedImage, setZoomedImage] = useState<ImageAttachment | null>(null);
  const [recording, setRecording] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  const [optimizeMenuOpen, setOptimizeMenuOpen] = useState(false);
  const [optimizeMenuRect, setOptimizeMenuRect] = useState<{
    left: number;
    top: number;
    width: number;
  } | null>(null);
  const [optimizeTemplateName, setOptimizeTemplateName] = useState(() => readOptimizeTemplatePref());
  const [slashOpen, setSlashOpen] = useState(false);
  const [slashIndex, setSlashIndex] = useState(0);
  const [mention, setMention] = useState<MentionMatch | null>(null);
  const [mentionFiles, setMentionFiles] = useState<Array<{ name: string; path: string }>>([]);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [memories, setMemories] = useState<MemoryEntry[]>(() => loadMemories());
  const [memoryAutoInject, setMemoryAutoInjectState] = useState<boolean>(() =>
    loadMemoryAutoInject(),
  );
  const [memoryMenuOpen, setMemoryMenuOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const memoryMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void hydrateMemoriesFromDisk();
    return subscribeMemories(() => {
      setMemories(loadMemories());
      setMemoryAutoInjectState(loadMemoryAutoInject());
    });
  }, []);

  useEffect(() => {
    if (!memoryMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (memoryMenuRef.current && !memoryMenuRef.current.contains(event.target as Node)) {
        setMemoryMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [memoryMenuOpen]);
  const activeMemories = useMemo(
    () =>
      activeMemoriesForWorkspace(memories, snapshot.workspace.noFolder ? '' : snapshot.workspace.path),
    [memories, snapshot.workspace.noFolder, snapshot.workspace.path],
  );
  const imageInputRef = useRef<HTMLInputElement>(null);
  const slashListRef = useRef<HTMLDivElement>(null);
  const optimizeRef = useRef<HTMLDivElement>(null);
  const optimizeMenuRef = useRef<HTMLDivElement>(null);
  const planReadOnly = snapshot.plan.phase === 'plan' || snapshot.plan.phase === 'review';
  const thinkingOptions = useMemo(
    () =>
      availableThinkingLevels(
        snapshot.currentModelProvider && snapshot.currentModelProvider !== 'unknown'
          ? snapshot.currentModelProvider
          : snapshot.defaultProvider,
        snapshot.currentModelId,
        snapshot.modelsConfig,
      ).map((level) => ({ value: level, label: thinkingLevelLabel(level) })),
    [
      snapshot.currentModelProvider,
      snapshot.defaultProvider,
      snapshot.currentModelId,
      snapshot.modelsConfig,
    ],
  );
  const knownFiles = useRef(new Set<string>());
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const slashCommands = snapshot.slashCommands;
  const slashMatch = useMemo(() => matchSlashCommand(text, text.length), [text]);
  const slashResults = useMemo(() => {
    if (!slashMatch) return [] as SlashCommand[];
    return fuzzyFilterCommands(slashCommands, slashMatch.query);
  }, [slashCommands, slashMatch]);

  const optimizeTemplates = useMemo(
    () =>
      (snapshot.prompts?.templates || []).filter(
        (template) => template.optimize && template.body.trim(),
      ),
    [snapshot.prompts],
  );
  const activeOptimizeTemplate =
    optimizeTemplates.find((template) => template.name === optimizeTemplateName) || null;

  useEffect(() => {
    if (slashMatch && slashResults.length) {
      setSlashOpen(true);
      setSlashIndex(0);
    } else {
      setSlashOpen(false);
    }
  }, [slashMatch, slashResults.length, slashMatch?.query]);

  useEffect(() => {
    if (!mention || !isDesktop || !snapshot.workspace.path || snapshot.workspace.noFolder) {
      setMentionFiles([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void invoke<Array<{ name: string; path: string }>>('search_project_files', {
        request: { path: snapshot.workspace.path, query: mention.query, limit: 12 },
      })
        .then((files) => {
          if (!cancelled) {
            setMentionFiles(files);
            setMentionIndex(0);
          }
        })
        .catch(() => {
          if (!cancelled) setMentionFiles([]);
        });
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [mention, snapshot.workspace.noFolder, snapshot.workspace.path]);

  useEffect(() => {
    if (!slashOpen) return;
    const list = slashListRef.current;
    if (!list) return;
    const active = list.querySelector<HTMLElement>(`[data-slash-index="${slashIndex}"]`);
    active?.scrollIntoView({ block: 'nearest' });
  }, [slashIndex, slashOpen, slashResults.length]);

  useEffect(() => {
    if (isDesktop) void controller.loadPrompts();
  }, []);

  useEffect(() => {
    if (!optimizeMenuOpen) return;
    const close = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!optimizeRef.current?.contains(target) && !optimizeMenuRef.current?.contains(target)) {
        setOptimizeMenuOpen(false);
      }
    };
    const onScroll = (event: Event) => {
      if (optimizeMenuRef.current?.contains(event.target as Node)) return;
      setOptimizeMenuOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOptimizeMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
      document.removeEventListener('keydown', key);
    };
  }, [optimizeMenuOpen]);

  useEffect(() => {
    if (slashIndex >= slashResults.length) {
      setSlashIndex(Math.max(0, slashResults.length - 1));
    }
  }, [slashIndex, slashResults.length]);

  useEffect(() => {
    if (editingMessage) return;
    writeDraft(activeDraftSession.current, text);
  }, [text, editingMessage]);

  useEffect(() => {
    const next = snapshot.selectedSessionFile;
    if (next === activeDraftSession.current) return;
    activeDraftSession.current = next;
    setText(readDraft(next));
    setHistoryIndex(-1);
  }, [snapshot.selectedSessionFile]);

  useEffect(() => {
    const added = pendingFiles.filter((file) => !knownFiles.current.has(file.path));
    if (added.length) {
      const tokens = added
        .map((file) => `@${relativeMention(file.path, snapshot.workspace.path || '')}`)
        .join(' ');
      setText((value) => `${value}${value && !value.endsWith(' ') ? ' ' : ''}${tokens} `);
    }
    knownFiles.current = new Set(pendingFiles.map((file) => file.path));
  }, [pendingFiles, snapshot.workspace.path]);

  useEffect(() => {
    const ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!ctor) return;
    const recognition = new ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'zh-CN';
    let baseText = '';
    recognition.addEventListener('result', (event) => {
      let finalText = '';
      let interimText = '';
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (!result) continue;
        if (result.isFinal) finalText += result[0].transcript;
        else interimText += result[0].transcript;
      }
      baseText += finalText;
      setText(baseText + interimText);
    });
    recognition.addEventListener('end', () => setRecording(false));
    recognition.addEventListener('error', () => setRecording(false));
    recognitionRef.current = recognition;
    return () => {
      try {
        recognition.stop();
      } catch {
        /* already stopped */
      }
      recognitionRef.current = null;
    };
  }, []);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 132)}px`;
  }, [text]);

  useEffect(() => {
    const prefill = (event: Event) => {
      const prompt = (event as CustomEvent<{ prompt?: string }>).detail?.prompt;
      if (!prompt) return;
      setText(prompt);
      window.requestAnimationFrame(() => {
        const textarea = textareaRef.current;
        textarea?.focus();
        textarea?.setSelectionRange(prompt.length, prompt.length);
      });
    };
    window.addEventListener('pi-studio:prefill-composer', prefill);
    return () => window.removeEventListener('pi-studio:prefill-composer', prefill);
  }, []);

  useEffect(() => {
    if (!zoomedImage) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setZoomedImage(null);
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [zoomedImage]);

  useEffect(() => {
    if (!editingMessage) return;
    setText(editingMessage.text);
    setImages(editingMessage.images || []);
    window.requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      textarea?.focus();
      textarea?.setSelectionRange(textarea.value.length, textarea.value.length);
    });
  }, [editingMessage]);

  const reportAttachError = (title: string, error: unknown) => {
    window.dispatchEvent(
      new CustomEvent('pi-studio:toast', {
        detail: {
          title,
          message: String(error instanceof Error ? error.message : error),
          type: 'error',
        },
      }),
    );
  };

  const addFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).filter(isImageFile);
    if (!list.length) return;
    setAttachingCount((count) => count + list.length);
    for (const file of list) {
      try {
        const processed = await processImage(file);
        setImages((current) => [...current, processed]);
      } catch (error) {
        reportAttachError('图片处理失败', error);
      } finally {
        setAttachingCount((count) => Math.max(0, count - 1));
      }
    }
  };

  const addImagePaths = async (paths: string[]) => {
    setAttachingCount((count) => count + paths.length);
    for (const path of paths) {
      try {
        const payload = await apiJson<FileContentPayload>(
          `/api/file/content?path=${encodeURIComponent(path)}`,
        );
        if (payload.kind !== 'image' || !payload.content) {
          throw new Error(payload.reason || `无法读取图片：${path}`);
        }
        const processed = await processImage(
          fileFromBase64(payload.content, payload.mimeType, payload.name || basename(path)),
        );
        setImages((current) => [...current, processed]);
      } catch (error) {
        reportAttachError('读取图片失败', error);
      } finally {
        setAttachingCount((count) => Math.max(0, count - 1));
      }
    }
  };

  const mentionOpen = Boolean(mention && mentionFiles.length);

  const chooseMention = (relativePath: string) => {
    if (!mention) return;
    const next = applyMention(text, mention, relativePath);
    setText(next.text);
    setMention(null);
    setMentionFiles([]);
    window.requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      textarea?.focus();
      textarea?.setSelectionRange(next.caret, next.caret);
    });
  };

  const applySlash = (command: SlashCommand) => {
    const cursor = textareaRef.current?.selectionStart ?? text.length;
    const next = applySlashCompletion(text, command.name, cursor);
    setText(next.text);
    setSlashOpen(false);
    window.requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.cursor, next.cursor);
    });
  };

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (slashOpen && slashResults[slashIndex]) {
      applySlash(slashResults[slashIndex]);
      return;
    }
    if (!text.trim() && images.length === 0) return;
    const message =
      snapshot.workspace.path && !snapshot.workspace.noFolder
        ? await expandMentions(text, snapshot.workspace.path)
        : text;
    const attachments = images;
    if (editingMessage) {
      const sent = await controller.resendLastUserMessage(
        editingMessage.entryId,
        message,
        attachments,
      );
      if (!sent) return;
      onCancelEditing();
    } else {
      await controller.sendMessage(message, attachments);
    }
    const nextHistory = pushInputHistory(history, text);
    setHistory(nextHistory);
    setHistoryIndex(-1);
    writeInputHistory(nextHistory);
    setText('');
    setMention(null);
    writeDraft(activeDraftSession.current, '');
    setImages([]);
    setZoomedImage(null);
    setSlashOpen(false);
    pendingFiles.forEach((file) => onRemoveFile(file.path));
  };

  const removeFile = (file: FileAttachment) => {
    const mentionToken = `@${relativeMention(file.path, snapshot.workspace.path || '')}`;
    setText((value) =>
      value
        .replace(`${mentionToken} `, '')
        .replace(mentionToken, '')
        .replace(`${file.path} `, '')
        .replace(file.path, ''),
    );
    onRemoveFile(file.path);
  };

  const clearAttachments = () => {
    setImages([]);
    setZoomedImage(null);
    pendingFiles.forEach(removeFile);
  };

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const clipboard = event.clipboardData;
    if (!clipboard) return;
    const files = collectImageFiles(clipboard);
    if (files.length) {
      event.preventDefault();
      void addFiles(files);
      return;
    }
    const paths = parseImagePaths(clipboard.getData('text/plain'));
    if (paths.length) {
      event.preventDefault();
      void addImagePaths(paths);
    }
  };

  const handleDrop = (event: DragEvent<HTMLTextAreaElement>) => {
    event.preventDefault();
    const files = collectImageFiles(event.dataTransfer);
    if (files.length) {
      void addFiles(files);
      return;
    }
    const dropped = event.dataTransfer.getData('text/plain');
    const paths = parseImagePaths(dropped);
    if (paths.length) {
      void addImagePaths(paths);
      return;
    }
    if (dropped) setText((value) => `${value}${value ? ' ' : ''}${dropped} `);
  };

  const toggleRecording = () => {
    const recognition = recognitionRef.current;
    if (!recognition) return;
    if (recording) {
      try {
        recognition.stop();
      } catch {
        /* already stopped */
      }
      setRecording(false);
    } else {
      try {
        recognition.start();
        setRecording(true);
        textareaRef.current?.focus();
      } catch {
        setRecording(false);
      }
    }
  };

  const openOptimizeMenu = () => {
    const rect = optimizeRef.current?.getBoundingClientRect();
    setOptimizeMenuRect(rect ? { left: rect.left, top: rect.top, width: rect.width } : null);
    setOptimizeMenuOpen(true);
  };

  const pickOptimizeTemplate = (name: string) => {
    setOptimizeTemplateName(name);
    writeOptimizeTemplatePref(name);
    setOptimizeMenuOpen(false);
  };

  const optimizeMenuItemClass = (active: boolean) =>
    `flex w-full items-center justify-between gap-2 rounded-md border-0 bg-transparent px-2 py-1.5 text-left text-[12px] appearance-none cursor-pointer${
      active
        ? ' bg-accent-subtle text-accent-text'
        : ' text-secondary hover:bg-glass-hover hover:text-primary'
    }`;

  const optimizeDraft = async () => {
    const source = text.trim();
    if (!source || optimizing) return;
    setOptimizing(true);
    try {
      const optimized = await controller.optimizePromptText(source, activeOptimizeTemplate?.body);
      if (!optimized) return;
      const liveText = textareaRef.current?.value ?? text;
      if (liveText.trim() !== source) {
        notify('输入已优化', '检测到输入框内容已变化，未覆盖你的修改。', 'info');
        return;
      }
      setText(optimized);
      notify('输入已优化', 'AI 已重写输入框内容，可继续编辑后再发送。', 'success');
      window.requestAnimationFrame(() => {
        const textarea = textareaRef.current;
        textarea?.focus();
        textarea?.setSelectionRange(optimized.length, optimized.length);
      });
    } finally {
      setOptimizing(false);
    }
  };

  const sourceLabel = (source?: string) => {
    if (source === 'extension') return '扩展';
    if (source === 'prompt') return '模板';
    if (source === 'skill') return '技能';
    return '内置';
  };

  const optimizeMenu =
    optimizeMenuOpen && optimizeMenuRect
      ? createPortal(
          <div
            ref={optimizeMenuRef}
            role="menu"
            aria-label="选择优化方式"
            className="fixed z-[500] max-h-[320px] w-[260px] overflow-auto rounded-[12px] border border-line-hover bg-elevated p-1 shadow-lg"
            style={{
              right: window.innerWidth - optimizeMenuRect.left - optimizeMenuRect.width,
              bottom: window.innerHeight - optimizeMenuRect.top + 6,
            }}
          >
            <div className="px-2 pb-1 pt-1.5 text-[12px] font-medium text-dim">AI 优化输入</div>
            <button
              className={optimizeMenuItemClass(!activeOptimizeTemplate)}
              type="button"
              role="menuitemradio"
              aria-checked={!activeOptimizeTemplate}
              onClick={() => pickOptimizeTemplate('')}
            >
              <span className="min-w-0 truncate">默认优化</span>
              {!activeOptimizeTemplate ? <Check size={12} className="flex-none text-accent-text" /> : null}
            </button>
            {optimizeTemplates.map((template) => (
              <button
                key={template.name}
                className={optimizeMenuItemClass(activeOptimizeTemplate?.name === template.name)}
                type="button"
                role="menuitemradio"
                aria-checked={activeOptimizeTemplate?.name === template.name}
                title={template.description || template.body}
                onClick={() => pickOptimizeTemplate(template.name)}
              >
                <span className="min-w-0 truncate">/{template.name}</span>
                {activeOptimizeTemplate?.name === template.name ? (
                  <Check size={12} className="flex-none text-accent-text" />
                ) : null}
              </button>
            ))}
            {!optimizeTemplates.length ? (
              <div className="px-2 py-1.5 text-[12px] leading-[1.5] text-dim">
                还没有自定义优化方式。在「定制 - 输入优化」新建优化模板即可添加。
              </div>
            ) : null}
            <div className="mt-1 border-t border-t-line pt-1">
              <button
                className="flex w-full items-center gap-2 rounded-md border-0 bg-transparent px-2 py-1.5 text-left text-[12px] text-secondary cursor-pointer appearance-none hover:bg-glass-hover hover:text-primary"
                type="button"
                role="menuitem"
                onClick={() => {
                  setOptimizeMenuOpen(false);
                  controller.openOptimizeTemplates();
                }}
              >
                <Settings size={12} className="flex-none" />
                <span className="min-w-0 truncate">管理优化模板</span>
              </button>
            </div>
          </div>,
          document.body,
        )
      : null;

  const hasConversation = useMemo(
    () =>
      (snapshot.timeline || []).some(
        (item) => item.kind === 'tool' || (item.kind === 'message' && !item.message.welcome),
      ),
    [snapshot.timeline],
  );

  return (
    <div
      className={
        variant === 'centered'
          ? 'relative z-30 w-full max-w-[700px] overflow-visible bg-transparent'
          : 'relative z-30 flex-none overflow-visible bg-canvas pt-2 pb-3 px-[max(20px,calc((100%_-_var(--composer-max-width))/2))] max-compact:px-2.5 max-compact:pt-1.5 max-compact:pb-2.5'
      }
    >
      {zoomedImage ? (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center bg-[rgba(0,0,0,0.74)] p-10 [backdrop-filter:blur(6px)] animate-[dialogBackdropEnter_var(--duration-fast)_var(--ease)] cursor-zoom-out"
          role="dialog"
          aria-modal="true"
          aria-label="附件预览"
          onClick={() => setZoomedImage(null)}
        >
          <img
            src={`data:${zoomedImage.mimeType};base64,${zoomedImage.data}`}
            alt="附件预览"
            className="max-h-full max-w-full rounded-[8px] object-contain shadow-md animate-[paletteEnter_var(--duration-fast)_var(--ease)]"
          />
          <button
            className="absolute right-[18px] top-[18px] inline-flex h-[30px] w-[30px] items-center justify-center rounded-full border-0 bg-[rgba(255,255,255,0.14)] p-0 text-white cursor-pointer hover:bg-[rgba(255,255,255,0.26)]"
            type="button"
            aria-label="关闭预览"
          >
            <X size={14} />
          </button>
        </div>
      ) : null}
      <div className="overflow-visible rounded-[18px] border border-line bg-panel [box-shadow:var(--shadow-inset),var(--shadow-md)] transition-[border-color,box-shadow] duration-[var(--duration-fast)] hover:border-line-hover focus-within:border-line-bright focus-within:[box-shadow:var(--shadow-inset),var(--shadow-lg)]">
        {planReadOnly ? (
          <div
            className="flex min-h-8 items-center gap-[7px] rounded-t-[17px] border-b border-b-[color-mix(in_srgb,var(--warning)_32%,var(--border))] bg-[color-mix(in_srgb,var(--warning)_10%,var(--bg-elevated))] px-3.5 py-[7px] text-[12px] leading-[1.45] text-[color-mix(in_srgb,var(--warning)_78%,var(--text-primary))]"
            role="status"
          >
            <ShieldCheck size={13} />
            <span>
              <strong className="mr-1 text-primary [font-weight:500]">计划模式</strong> 只读分析中：可以探索与搜索，不能改动项目。
            </span>
          </div>
        ) : null}
        {editingMessage ? (
          <div className="flex min-h-[34px] items-center justify-between gap-2.5 border-b border-b-[color-mix(in_srgb,var(--accent)_24%,var(--border))] bg-accent-subtle px-3 py-[7px] text-[12px] text-accent-text">
            <span className="inline-flex items-center gap-1.5">
              <PenLine size={13} /> 正在重新编辑最后一条消息
            </span>
            <button
              className="rounded-[6px] border-0 bg-transparent px-[7px] py-[3px] text-[12px] text-secondary cursor-pointer hover:bg-glass-hover hover:text-primary"
              type="button"
              onClick={() => {
                setText('');
                setImages([]);
                onCancelEditing();
              }}
            >
              取消
            </button>
          </div>
        ) : null}
        {snapshot.queue.length ? (
          <div className="flex max-w-none flex-col gap-[5px] px-[9px] pt-2 pb-0">
            {snapshot.queue.map((item) => (
              <div
                className="flex min-h-[34px] items-center gap-[7px] rounded-[8px] border border-line bg-muted px-[9px] py-1.5 text-[12px] text-secondary"
                key={item.id}
              >
                <span className="text-accent-text">排队中</span>
                <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap">
                  {item.message}
                </span>
                <button
                  className="inline-flex h-[22px] w-[22px] flex-none items-center justify-center rounded-[6px] border-0 bg-transparent p-0 text-dim cursor-pointer hover:bg-glass-hover hover:text-error"
                  type="button"
                  title="取消排队"
                  onClick={() => controller.cancelQueuedMessage(item.id)}
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        ) : null}
        {images.length || pendingFiles.length || attachingCount ? (
          <div className="border-b border-b-[color-mix(in_srgb,var(--border)_62%,transparent)] px-[11px] pt-[9px] pb-[3px]">
            <div className="mb-[7px] flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-[5px] text-[12px] text-dim">
                <ImageIcon size={12} />
                附件 {images.length + pendingFiles.length}
                {attachingCount ? <em className="text-accent-text not-italic">正在处理 {attachingCount}…</em> : null}
              </span>
              <button
                className="rounded-[6px] border-0 bg-transparent px-[7px] py-0.5 text-[12px] text-dim cursor-pointer hover:bg-glass-hover hover:text-secondary"
                type="button"
                onClick={clearAttachments}
              >
                清空
              </button>
            </div>
            <div className="flex gap-2 pb-[3px] overflow-x-auto">
              {images.map((image, index) => (
                <div
                  className="group relative flex h-16 w-16 flex-none items-center justify-center overflow-hidden rounded-[8px] border border-line bg-muted transition-[border-color,transform] duration-[var(--duration-fast)] hover:border-line-hover"
                  key={`${image.data.slice(0, 24)}-${index}`}
                >
                  <button
                    className="block h-full w-full border-0 bg-transparent p-0 cursor-zoom-in"
                    type="button"
                    title="点击查看大图"
                    onClick={() => setZoomedImage(image)}
                  >
                    <img
                      src={`data:${image.mimeType};base64,${image.data}`}
                      alt={`待发送图片 ${index + 1}`}
                      className="block h-full w-full object-cover"
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-[rgba(0,0,0,0.46)] text-white opacity-0 transition-opacity duration-[var(--duration-fast)] group-hover:opacity-100 group-focus-visible:opacity-100">
                      <Eye size={13} />
                    </span>
                  </button>
                  <button
                    className="absolute right-[3px] top-[3px] inline-flex h-[17px] w-[17px] items-center justify-center rounded-full border-0 bg-[rgba(0,0,0,0.62)] p-0 text-white opacity-0 cursor-pointer transition-[opacity,background-color] duration-[var(--duration-fast)] group-hover:opacity-100 focus-visible:opacity-100 hover:bg-error"
                    type="button"
                    aria-label={`移除图片 ${index + 1}`}
                    onClick={() => setImages((current) => current.filter((_, imageIndex) => imageIndex !== index))}
                  >
                    <X size={9} />
                  </button>
                </div>
              ))}
              {pendingFiles.map((file) => (
                <div
                  className="group relative flex h-16 w-auto min-w-[88px] max-w-[190px] flex-none flex-col items-start justify-center gap-1 overflow-hidden rounded-[8px] border border-line bg-muted p-0 px-2.5 transition-[border-color,transform] duration-[var(--duration-fast)] hover:border-line-hover"
                  title={file.path}
                  key={file.path}
                >
                  <span className="text-[12px] font-medium text-dim">
                    {file.ext ? file.ext.slice(0, 4).toUpperCase() : 'FILE'}
                  </span>
                  <span className="max-w-full overflow-hidden text-[12px] text-secondary text-ellipsis whitespace-nowrap">
                    {file.name}
                  </span>
                  <button
                    className="absolute right-[3px] top-[3px] inline-flex h-[17px] w-[17px] items-center justify-center rounded-full border-0 bg-[rgba(0,0,0,0.62)] p-0 text-white opacity-0 cursor-pointer transition-[opacity,background-color] duration-[var(--duration-fast)] group-hover:opacity-100 focus-visible:opacity-100 hover:bg-error"
                    type="button"
                    aria-label={`移除文件 ${file.name}`}
                    onClick={() => removeFile(file)}
                  >
                    <X size={9} />
                  </button>
                </div>
              ))}
              {Array.from({ length: attachingCount }, (_, index) => (
                <div
                  className="h-16 w-16 flex-none rounded-[8px] border border-line bg-muted"
                  key={`attaching-${index}`}
                  aria-hidden="true"
                />
              ))}
            </div>
          </div>
        ) : null}
        <form id="chat-form" className="block w-full" onSubmit={(event) => void submit(event)}>
          {slashOpen && slashResults.length ? (
            <div
              className="flex max-h-[min(420px,52vh)] flex-col overflow-hidden border-b border-b-line bg-elevated"
              role="listbox"
              aria-label="斜杠命令"
            >
              <div className="flex-none px-3 pt-2 pb-1 text-[12px] font-medium text-dim">
                命令 · {slashResults.length} 项
              </div>
              <div
                className="min-h-0 flex-auto overflow-x-hidden overflow-y-auto px-1.5 pt-0.5 pb-1.5 [overscroll-behavior:contain] [scroll-padding-block:4px]"
                ref={slashListRef}
              >
                {slashResults.map((command, index) => (
                  <button
                    key={`${command.source || 'cmd'}:${command.name}`}
                    data-slash-index={index}
                    className={`grid w-full min-h-9 grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_auto] items-center gap-2.5 rounded-lg border border-transparent bg-transparent px-[9px] py-[7px] text-left text-secondary cursor-pointer hover:border-[color-mix(in_srgb,var(--accent)_26%,var(--border))] hover:bg-accent-subtle hover:text-primary${
                      index === slashIndex
                        ? ' border-[color-mix(in_srgb,var(--accent)_26%,var(--border))]! bg-accent-subtle! text-primary!'
                        : ''
                    }`}
                    type="button"
                    role="option"
                    aria-selected={index === slashIndex}
                    onMouseEnter={() => setSlashIndex(index)}
                    onClick={() => applySlash(command)}
                  >
                    <span className="flex min-w-0 items-baseline gap-1.5">
                      <span className="whitespace-nowrap font-mono text-[12px] leading-[1.3] font-medium text-accent-text">
                        /{command.name}
                      </span>
                      {command.argumentHint ? (
                        <span className="overflow-hidden text-[12px] text-dim text-ellipsis whitespace-nowrap">
                          {command.argumentHint}
                        </span>
                      ) : null}
                    </span>
                    <span className="min-w-0 overflow-hidden text-[12px] text-dim text-ellipsis whitespace-nowrap">
                      {command.description}
                    </span>
                    <span className="flex-none rounded-full border border-line bg-muted px-1.5 py-0.5 text-[12px] font-medium text-dim whitespace-nowrap">
                      {sourceLabel(command.source)}
                    </span>
                  </button>
                ))}
              </div>
              <div className="flex-none flex gap-3 border-t border-t-line px-3 py-1.5 text-[12px] text-dim">
                <span>
                  <ArrowUp size={10} className="inline-block align-[-1px]" />
                  <ArrowDown size={10} className="inline-block align-[-1px]" /> 选择
                </span>
                <span>Tab/Enter 补全</span>
                <span>Esc 关闭</span>
              </div>
            </div>
          ) : null}
          {mentionOpen ? (
            <div
              className="mention-menu flex max-h-[min(420px,52vh)] flex-col overflow-hidden border-b border-b-line bg-elevated"
              role="listbox"
              aria-label="引用工作区文件"
            >
              <div className="flex-none px-3 pt-2 pb-1 text-[12px] font-medium text-dim">
                引用文件 · 发送时会附上内容
              </div>
              <div className="min-h-0 flex-auto overflow-x-hidden overflow-y-auto px-1.5 pt-0.5 pb-1.5 [overscroll-behavior:contain] [scroll-padding-block:4px]">
                {mentionFiles.map((file, index) => (
                  <button
                    key={file.path}
                    className={`grid w-full min-h-9 grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_auto] items-center gap-2.5 rounded-lg border border-transparent bg-transparent px-[9px] py-[7px] text-left text-secondary cursor-pointer hover:border-[color-mix(in_srgb,var(--accent)_26%,var(--border))] hover:bg-accent-subtle hover:text-primary${
                      index === mentionIndex
                        ? ' border-[color-mix(in_srgb,var(--accent)_26%,var(--border))]! bg-accent-subtle! text-primary!'
                        : ''
                    }`}
                    type="button"
                    role="option"
                    aria-selected={index === mentionIndex}
                    onMouseEnter={() => setMentionIndex(index)}
                    onClick={() => chooseMention(file.name)}
                  >
                    <span className="flex min-w-0 items-baseline gap-1.5">
                      <span className="whitespace-nowrap font-mono text-[12px] leading-[1.3] font-medium text-accent-text">
                        {file.name}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
              <div className="flex-none flex gap-3 border-t border-t-line px-3 py-1.5 text-[12px] text-dim">
                <span>
                  <ArrowUp size={10} className="inline-block align-[-1px]" />
                  <ArrowDown size={10} className="inline-block align-[-1px]" /> 选择
                </span>
                <span>Tab/Enter 引用</span>
                <span>Esc 关闭</span>
              </div>
            </div>
          ) : null}
          <div className="block">
            <textarea
              id="message-input"
              ref={textareaRef}
              value={text}
              placeholder={
                hasConversation
                  ? '继续这个会话… 输入 / 查看命令'
                  : '向 Pi 描述你想做的事… 输入 / 查看命令'
              }
              title="Enter 发送 · Shift+Enter 换行"
              rows={2}
              className={`block w-full max-h-[132px] resize-none overflow-y-auto rounded-none border-0 bg-transparent px-4 pt-3.5 pb-1.5 text-[14px] leading-[1.6] text-primary shadow-none outline-0 focus:border-0 focus:bg-transparent focus:shadow-none disabled:opacity-[0.42] disabled:cursor-not-allowed ${
                variant === 'centered' ? 'min-h-[64px]' : 'min-h-[50px]'
              }`}
              onChange={(event) => {
                setText(event.target.value);
                setMention(
                  matchMention(
                    event.target.value,
                    event.target.selectionStart ?? event.target.value.length,
                  ),
                );
              }}
              onClick={(event) =>
                setMention(matchMention(text, event.currentTarget.selectionStart ?? text.length))
              }
              onKeyDown={(event) => {
                if (mentionOpen) {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    setMentionIndex((value) => Math.min(mentionFiles.length - 1, value + 1));
                    return;
                  }
                  if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    setMentionIndex((value) => Math.max(0, value - 1));
                    return;
                  }
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    setMention(null);
                    return;
                  }
                  if (
                    (event.key === 'Tab' || event.key === 'Enter') &&
                    !event.nativeEvent.isComposing
                  ) {
                    const file = mentionFiles[mentionIndex];
                    if (file) {
                      event.preventDefault();
                      chooseMention(file.name);
                      return;
                    }
                  }
                }
                if (slashOpen && slashResults.length) {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    setSlashIndex((value) => Math.min(slashResults.length - 1, value + 1));
                    return;
                  }
                  if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    setSlashIndex((value) => Math.max(0, value - 1));
                    return;
                  }
                  if (event.key === 'Tab') {
                    event.preventDefault();
                    const command = slashResults[slashIndex];
                    if (command) applySlash(command);
                    return;
                  }
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    setSlashOpen(false);
                    return;
                  }
                  if (
                    event.key === 'Enter' &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    const command = slashResults[slashIndex];
                    if (command) applySlash(command);
                    return;
                  }
                }
                if (
                  event.key === 'Tab' &&
                  event.shiftKey &&
                  !slashOpen &&
                  !mentionOpen &&
                  !snapshot.isStreaming &&
                  !snapshot.sessionSwitching
                ) {
                  event.preventDefault();
                  void (planReadOnly ? controller.enterBuild() : controller.enterPlan());
                  return;
                }
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void submit();
                  return;
                }
                if (event.key === 'ArrowUp' && !event.shiftKey && history.length) {
                  const textarea = event.currentTarget;
                  const atStart = textarea.selectionStart === 0 && textarea.selectionEnd === 0;
                  if (!atStart && historyIndex < 0) return;
                  event.preventDefault();
                  const nextIndex = Math.min(history.length - 1, historyIndex + 1);
                  if (historyIndex < 0) draftBeforeHistory.current = text;
                  setHistoryIndex(nextIndex);
                  setText(history[nextIndex] || '');
                  return;
                }
                if (event.key === 'ArrowDown' && !event.shiftKey && historyIndex >= 0) {
                  event.preventDefault();
                  const nextIndex = historyIndex - 1;
                  setHistoryIndex(nextIndex);
                  setText(nextIndex < 0 ? draftBeforeHistory.current : history[nextIndex] || '');
                  return;
                }
                if (historyIndex >= 0 && event.key.length === 1) setHistoryIndex(-1);
              }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={handleDrop}
              onPaste={handlePaste}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-2.5 pt-1">
            <div className="flex min-w-0 flex-wrap items-center gap-1">
              <button
                className="static inline-flex h-7 w-7 flex-none items-center justify-center rounded-[7px] border border-transparent bg-transparent text-secondary cursor-pointer transition-[color,background-color] duration-[var(--duration-fast)] hover:bg-glass-hover hover:text-primary active:bg-muted"
                type="button"
                title="命令（Ctrl+K）"
                aria-label="打开命令"
                onClick={onOpenCommands}
              >
                <Plus size={16} />
              </button>
              <button
                className="static inline-flex h-7 w-7 flex-none items-center justify-center rounded-[7px] border border-transparent bg-transparent text-secondary cursor-pointer transition-[color,background-color] duration-[var(--duration-fast)] hover:bg-glass-hover hover:text-primary active:bg-muted"
                type="button"
                title="添加图片"
                aria-label="添加图片"
                onClick={() => imageInputRef.current?.click()}
              >
                <ImageIcon size={16} />
              </button>
              <div className="relative inline-flex items-center" ref={memoryMenuRef}>
                <button
                  className={`static inline-flex h-7 items-center justify-center gap-1 rounded-[7px] border border-transparent bg-transparent px-1.5 text-[12px] cursor-pointer transition-[color,background-color] duration-[var(--duration-fast)] hover:bg-glass-hover hover:text-primary active:bg-muted ${
                    activeMemories.length ? 'text-thinking-accent-text' : 'text-secondary'
                  }`}
                  type="button"
                  title={
                    activeMemories.length
                      ? `工作记忆（${activeMemories.length} 条生效，${memoryAutoInject ? '自动注入中' : '仅手动带入'}）`
                      : '管理工作记忆（设置 - 记忆）'
                  }
                  aria-label="工作记忆状态"
                  aria-expanded={memoryMenuOpen}
                  onClick={() => setMemoryMenuOpen((open) => !open)}
                >
                  <BookMarked size={15} />
                  {activeMemories.length ? (
                    <span className="font-mono text-[12px] tabular-nums max-compact:hidden">
                      {activeMemories.length}
                    </span>
                  ) : null}
                </button>
                {memoryMenuOpen ? (
                  <div className="absolute bottom-[calc(100%+8px)] left-0 z-50 w-[264px] rounded-[12px] border border-line-hover bg-elevated p-2.5 shadow-lg">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-divider">
                      <span className="text-[12px] font-medium text-primary">
                        工作记忆（{activeMemories.length} 生效）
                      </span>
                      <span className="catalog-tag">
                        {memoryAutoInject ? '自动注入' : '手动带入'}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-col gap-1.5">
                      <button
                        className="flex w-full items-center justify-between rounded-[7px] border border-line bg-muted px-2.5 py-1.5 text-left text-[12px] text-primary transition-colors hover:bg-glass-hover"
                        type="button"
                        onClick={() => {
                          setMemoryAutoInjectState(setMemoryAutoInject(!memoryAutoInject));
                        }}
                      >
                        <span>每轮自动注入</span>
                        <span className="font-mono text-[11px] text-secondary">
                          {memoryAutoInject ? '已开启' : '已关闭'}
                        </span>
                      </button>
                      {activeMemories.length ? (
                        <button
                          className="flex w-full items-center justify-between rounded-[7px] border border-line bg-transparent px-2.5 py-1.5 text-left text-[12px] text-secondary transition-colors hover:bg-glass-hover hover:text-primary"
                          type="button"
                          onClick={() => {
                            const block = formatMemoriesForPrompt(activeMemories);
                            setText((current) =>
                              current.startsWith('[工作记忆参考]') ? current : `${block}${current}`,
                            );
                            setMemoryMenuOpen(false);
                            textareaRef.current?.focus();
                          }}
                        >
                          <span>立即插入到输入框</span>
                        </button>
                      ) : null}
                      <button
                        className="flex w-full items-center justify-between rounded-[7px] border border-line bg-transparent px-2.5 py-1.5 text-left text-[12px] text-secondary transition-colors hover:bg-glass-hover hover:text-primary"
                        type="button"
                        onClick={() => {
                          setMemoryMenuOpen(false);
                          localStorage.setItem('pi-studio:settings-section', 'memory');
                          controller.setView('settings');
                        }}
                      >
                        <span>管理工作记忆</span>
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  if (event.target.files) void addFiles(event.target.files);
                  event.target.value = '';
                }}
              />
              {recognitionRef.current ||
              window.SpeechRecognition ||
              window.webkitSpeechRecognition ? (
                <button
                  className={`static inline-flex h-7 w-7 flex-none items-center justify-center rounded-[7px] border border-transparent bg-transparent text-secondary cursor-pointer transition-[color,background-color] duration-[var(--duration-fast)] hover:bg-glass-hover hover:text-primary active:bg-muted${
                    recording ? ' text-error! animate-[workbenchPulse_1.4s_ease-in-out_infinite]' : ''
                  }`}
                  type="button"
                  title={recording ? '停止录音' : '语音输入'}
                  aria-label={recording ? '停止录音' : '语音输入'}
                  onClick={toggleRecording}
                >
                  <Mic size={16} />
                </button>
              ) : null}
            </div>
            <div className="flex min-w-0 flex-none items-center gap-1">
              <ModelPicker snapshot={snapshot} direction="up" />
              <Select
                variant="ghost"
                align="end"
                ariaLabel="思考强度"
                value={snapshot.thinkingLevel}
                leading={<Brain size={14} />}
                options={thinkingOptions}
                onChange={(level) => void controller.setThinkingLevel(level)}
              />
              <div className="relative flex-none" ref={optimizeRef}>
                <div className="inline-flex items-center">
                  <button
                    className={`static inline-flex h-7 w-auto flex-none items-center justify-center gap-[5px] whitespace-nowrap rounded-l-[7px] border border-transparent bg-transparent pl-1.5 pr-1 text-[12px] text-secondary cursor-pointer transition-[color,background-color,border-color] duration-[var(--duration-fast)] hover:border-line hover:bg-glass-hover hover:text-primary disabled:cursor-not-allowed disabled:opacity-[0.42] disabled:hover:border-transparent disabled:hover:bg-transparent max-compact:w-7 max-compact:justify-center max-compact:p-0 max-compact:[&>span]:hidden${
                      optimizing ? ' text-accent-text!' : ''
                    }`}
                    type="button"
                    title={
                      optimizing
                        ? '正在优化输入…'
                        : activeOptimizeTemplate
                          ? `AI 优化输入 · /${activeOptimizeTemplate.name}`
                          : 'AI 优化输入'
                    }
                    aria-label={
                      activeOptimizeTemplate
                        ? `AI 优化输入（/${activeOptimizeTemplate.name}）`
                        : 'AI 优化输入'
                    }
                    aria-busy={optimizing}
                    disabled={optimizing || !text.trim()}
                    onClick={() => void optimizeDraft()}
                  >
                    {optimizing ? (
                      <LoaderCircle size={15} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles size={15} aria-hidden="true" />
                    )}
                    <span className="max-w-[96px] overflow-hidden text-ellipsis whitespace-nowrap max-compact:hidden">
                      {activeOptimizeTemplate ? activeOptimizeTemplate.name : '优化'}
                    </span>
                  </button>
                  <button
                    className="static inline-flex h-7 w-[16px] flex-none items-center justify-center rounded-r-[7px] border border-transparent bg-transparent text-secondary cursor-pointer transition-[color,background-color,border-color] duration-[var(--duration-fast)] hover:border-line hover:bg-glass-hover hover:text-primary max-compact:hidden"
                    type="button"
                    title="选择优化方式"
                    aria-label="选择优化方式"
                    aria-haspopup="menu"
                    aria-expanded={optimizeMenuOpen}
                    onClick={() =>
                      optimizeMenuOpen ? setOptimizeMenuOpen(false) : openOptimizeMenu()
                    }
                  >
                    <ChevronDown
                      size={11}
                      className={`flex-none transition-transform duration-[var(--duration-fast)]${
                        optimizeMenuOpen ? ' rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>
              {optimizeMenu}
              {!snapshot.isStreaming ? (
                <button
                  id="send-btn"
                  className="ml-0.5 inline-flex h-8 w-8 flex-none items-center justify-center rounded-full border border-[var(--btn-primary-border)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] [box-shadow:var(--btn-primary-shadow)] cursor-pointer transition-[background-color,opacity,transform] duration-[var(--duration-fast)] enabled:hover:bg-[var(--btn-primary-hover)] enabled:active:scale-[0.96] disabled:opacity-[0.3] disabled:shadow-none disabled:cursor-not-allowed"
                  type="submit"
                  disabled={!text.trim() && images.length === 0}
                  title="发送消息 (Enter)"
                  aria-label="发送消息"
                >
                  <ArrowUp size={16} />
                </button>
              ) : (
                <button
                  id="abort-btn"
                  className="ml-0.5 inline-flex h-8 w-8 flex-none items-center justify-center rounded-full border border-[color-mix(in_srgb,var(--error)_50%,var(--border))] bg-error text-white cursor-pointer transition-[filter,transform] duration-[var(--duration-fast)] hover:brightness-110 active:scale-[0.96] disabled:opacity-[0.42] disabled:cursor-not-allowed"
                  type="button"
                  title="停止生成 (Esc)"
                  aria-label="停止生成"
                  onClick={() => controller.abort()}
                >
                  <Square size={12} className="fill-current" />
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-b-[17px] border-t border-divider bg-[color-mix(in_srgb,var(--bg-muted)_50%,var(--bg-panel))] px-3 py-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1">
              <button
                type="button"
                className="inline-flex h-7 items-center gap-1.5 rounded-[7px] border border-transparent bg-transparent px-2 text-[12px] font-medium text-secondary cursor-pointer transition-colors hover:border-line hover:bg-panel hover:text-primary"
                title={snapshot.workspace?.path || '切换工作区'}
                onClick={() => controller.setView('projects')}
              >
                <Folder size={12} className="text-dim flex-none" />
                <span className="max-w-[160px] truncate">
                  {snapshot.workspace?.noFolder
                    ? '通用工作区'
                    : basename(snapshot.workspace?.path || '') || '未打开工作区'}
                </span>
              </button>
              {!snapshot.workspace?.noFolder && snapshot.gitStatus?.isRepository && snapshot.gitStatus.branch ? (
                <button
                  type="button"
                  className="inline-flex h-7 items-center gap-1.5 rounded-[7px] border border-transparent bg-transparent px-2 font-mono text-[12px] text-dim cursor-pointer transition-colors hover:border-line hover:bg-panel hover:text-primary"
                  title="查看 Git 变更"
                  onClick={() => controller.setView('changes')}
                >
                  <GitBranch size={12} className="flex-none" />
                  <span>{snapshot.gitStatus.branch}</span>
                  {snapshot.gitStatus.changes.length > 0 ? (
                    <span className="rounded-full bg-panel px-1.5 text-[11px] text-secondary tabular-nums">
                      {snapshot.gitStatus.changes.length}
                    </span>
                  ) : null}
                </button>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex h-7 items-center rounded-[8px] border border-line bg-panel p-0.5"
                role="group"
                aria-label="执行模式"
                title="切换计划 / 构建模式 (Shift+Tab)"
              >
                <button
                  type="button"
                  aria-pressed={planReadOnly}
                  disabled={snapshot.isStreaming || snapshot.sessionSwitching}
                  onClick={() => {
                    if (!planReadOnly) void controller.enterPlan();
                  }}
                  className={`inline-flex h-6 items-center gap-1 rounded-[6px] border-0 px-2 text-[12px] font-medium cursor-pointer transition-[background-color,color] duration-[var(--duration-fast)] disabled:opacity-45 disabled:cursor-not-allowed ${
                    planReadOnly
                      ? 'bg-[color-mix(in_srgb,var(--warning)_16%,var(--bg-elevated))] text-warning'
                      : 'bg-transparent text-dim hover:text-primary'
                  }`}
                >
                  <ClipboardList size={12} aria-hidden="true" />
                  <span>计划</span>
                </button>
                <button
                  type="button"
                  aria-pressed={!planReadOnly}
                  disabled={snapshot.isStreaming || snapshot.sessionSwitching}
                  onClick={() => {
                    if (planReadOnly) void controller.enterBuild();
                  }}
                  className={`inline-flex h-6 items-center gap-1 rounded-[6px] border-0 px-2 text-[12px] font-medium cursor-pointer transition-[background-color,color] duration-[var(--duration-fast)] disabled:opacity-45 disabled:cursor-not-allowed ${
                    !planReadOnly
                      ? 'bg-elevated text-primary [box-shadow:var(--shadow-inset)]'
                      : 'bg-transparent text-dim hover:text-primary'
                  }`}
                >
                  <Hammer size={12} aria-hidden="true" />
                  <span>构建</span>
                </button>
              </div>
              <PermissionPicker snapshot={snapshot} direction="up" />
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
