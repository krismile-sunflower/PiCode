import { useEffect, useMemo, useState } from 'react';
import { Code2, Copy, ExternalLink, Eye, Search, X, ZoomIn, ZoomOut } from 'lucide-react';
import { notify } from '../app/controller-contracts';
import { postJson } from '../lib/desktop';
import hljs from './highlight';
import { Markdown } from './Markdown';

export interface ArtifactPreviewFile {
  path: string;
  name: string;
  kind: 'text' | 'image' | 'unsupported';
  mimeType: string;
  size: number;
  content?: string;
  truncated: boolean;
  language: string;
  reason?: string;
}

interface ArtifactPreviewModalProps {
  file: ArtifactPreviewFile | null;
  textContent: string;
  csvRows: string[][];
  onClose(): void;
}

export function ArtifactPreviewModal({
  file,
  textContent,
  csvRows,
  onClose,
}: ArtifactPreviewModalProps) {
  const [mode, setMode] = useState<'rich' | 'source'>('rich');
  const [tableQuery, setTableQuery] = useState('');
  const [imageZoom, setImageZoom] = useState(100);

  useEffect(() => {
    setMode('rich');
    setTableQuery('');
    setImageZoom(100);
  }, [file?.path]);

  useEffect(() => {
    if (!file) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [file, onClose]);

  const isMarkdown = Boolean(
    file?.kind === 'text' && /\.(md|markdown|mdx)$/i.test(file.name),
  );
  const isHtml = Boolean(file?.kind === 'text' && /\.(html|htm)$/i.test(file.name));
  const isCsv = Boolean(file?.kind === 'text' && /\.(csv|tsv)$/i.test(file.name));
  const canRich = isMarkdown || isHtml || isCsv;

  const filteredCsvBody = useMemo(() => {
    const body = csvRows.slice(1);
    const q = tableQuery.trim().toLowerCase();
    if (!q) return body;
    return body.filter((row) =>
      row.some((cell) => cell.toLowerCase().includes(q)),
    );
  }, [csvRows, tableQuery]);

  const highlighted = useMemo(() => {
    if (!file || file.kind !== 'text' || !textContent || textContent.length > 160_000) {
      return null;
    }
    const lang = (file.language || '').trim().toLowerCase();
    try {
      if (lang && hljs.getLanguage(lang)) {
        return hljs.highlight(textContent, { language: lang, ignoreIllegals: true }).value;
      }
      if (textContent.length > 40) {
        return hljs.highlightAuto(textContent).value;
      }
    } catch {
      // Fallback to unhighlighted text.
    }
    return null;
  }, [file, textContent]);

  if (!file) return null;

  return (
    <div
      className="fixed inset-0 z-[900] flex items-center justify-center bg-[color-mix(in_srgb,var(--bg-canvas)_74%,transparent)] p-4 [backdrop-filter:blur(6px)] max-compact:p-2"
      role="dialog"
      aria-modal="true"
      aria-label={`全宽预览：${file.name}`}
      onClick={onClose}
    >
      <div
        className="flex h-[min(92vh,940px)] w-[min(94vw,1360px)] flex-col overflow-hidden rounded-[14px] border border-line-hover bg-canvas shadow-lg"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex min-h-[52px] flex-wrap items-center justify-between gap-2 border-b border-line bg-panel px-4 py-2">
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-medium text-primary">{file.name}</div>
            <div className="truncate font-mono text-[11px] text-dim" title={file.path}>
              {file.path}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {canRich ? (
              <div
                className="inline-flex items-center rounded-[6px] border border-divider bg-muted p-0.5"
                role="group"
                aria-label="预览模式"
              >
                <button
                  className={`inline-flex h-[25px] items-center gap-1 rounded-[5px] border border-transparent px-2 text-[12px] font-medium cursor-pointer ${
                    mode === 'rich' ? 'border-line! bg-panel! text-primary!' : 'text-dim hover:text-secondary'
                  }`}
                  type="button"
                  onClick={() => setMode('rich')}
                >
                  <Eye size={12} />
                  <span>渲染视图</span>
                </button>
                <button
                  className={`inline-flex h-[25px] items-center gap-1 rounded-[5px] border border-transparent px-2 text-[12px] font-medium cursor-pointer ${
                    mode === 'source' ? 'border-line! bg-panel! text-primary!' : 'text-dim hover:text-secondary'
                  }`}
                  type="button"
                  onClick={() => setMode('source')}
                >
                  <Code2 size={12} />
                  <span>源码</span>
                </button>
              </div>
            ) : null}

            {file.kind === 'image' ? (
              <div className="inline-flex items-center gap-1 rounded-[6px] border border-divider bg-muted px-1.5 py-0.5">
                <button
                  className="inline-flex h-6 w-6 items-center justify-center rounded-[4px] border-0 bg-transparent text-secondary hover:bg-glass-hover hover:text-primary"
                  type="button"
                  aria-label="缩小图片"
                  onClick={() => setImageZoom((z) => Math.max(50, z - 25))}
                >
                  <ZoomOut size={13} />
                </button>
                <span className="min-w-[40px] text-center font-mono text-[11px] text-secondary tabular-nums">
                  {imageZoom}%
                </span>
                <button
                  className="inline-flex h-6 w-6 items-center justify-center rounded-[4px] border-0 bg-transparent text-secondary hover:bg-glass-hover hover:text-primary"
                  type="button"
                  aria-label="放大图片"
                  onClick={() => setImageZoom((z) => Math.min(250, z + 25))}
                >
                  <ZoomIn size={13} />
                </button>
              </div>
            ) : null}

            {file.kind === 'text' ? (
              <button
                className="settings-action-btn min-h-[28px]! px-2.5! text-[12px]!"
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(textContent);
                  notify('已复制内容', `${file.name} 内容已写入剪贴板。`, 'success');
                }}
              >
                <Copy size={12} />
                <span>复制</span>
              </button>
            ) : null}

            <button
              className="settings-action-btn min-h-[28px]! px-2.5! text-[12px]!"
              type="button"
              onClick={() => void postJson('/api/open-editor', { filePath: file.path })}
            >
              <ExternalLink size={12} />
              <span>外部编辑器</span>
            </button>

            <button
              className="pane-close"
              type="button"
              aria-label="关闭全宽预览"
              onClick={onClose}
            >
              <X size={16} />
            </button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-auto bg-canvas">
          {file.kind === 'image' && file.content ? (
            <div className="grid min-h-full place-items-center p-6">
              <img
                src={`data:${file.mimeType};base64,${file.content}`}
                alt={file.name}
                style={{ width: `${imageZoom}%`, maxWidth: 'none' }}
                className="rounded-[8px] border border-line object-contain shadow-md [background:repeating-conic-gradient(var(--bg-muted)_0_25%,var(--bg-panel)_0_50%)_50%/14px_14px]"
              />
            </div>
          ) : null}

          {file.kind === 'text' && canRich && mode === 'rich' ? (
            isMarkdown ? (
              <div className="mx-auto max-w-[860px] px-8 py-6">
                <div className="message" data-role="assistant">
                  <div className="message-content text-[14px] leading-[1.75] text-primary">
                    <Markdown>{textContent}</Markdown>
                  </div>
                </div>
              </div>
            ) : isHtml ? (
              <iframe
                title={file.name}
                sandbox="allow-scripts"
                srcDoc={textContent}
                className="block h-full min-h-[600px] w-full border-0 bg-white"
              />
            ) : (
              <div className="p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <label className="flex h-8 w-full max-w-[340px] items-center gap-2 rounded-[8px] border border-line bg-panel px-2.5 text-dim focus-within:border-accent">
                    <Search size={13} />
                    <input
                      type="search"
                      value={tableQuery}
                      onChange={(event) => setTableQuery(event.target.value)}
                      placeholder="筛选表格行…"
                      className="h-full w-full border-0 bg-transparent text-[12px] text-primary outline-none"
                    />
                  </label>
                  <span className="font-mono text-[12px] text-dim tabular-nums">
                    {filteredCsvBody.length} / {Math.max(0, csvRows.length - 1)} 行 ·{' '}
                    {csvRows[0]?.length || 0} 列
                  </span>
                </div>
                {csvRows.length ? (
                  <div className="overflow-auto rounded-[10px] border border-line bg-panel">
                    <table className="w-full border-collapse text-[12px] tabular-nums">
                      <thead>
                        <tr>
                          {csvRows[0]!.map((header, colIndex) => (
                            <th
                              className="sticky top-0 border-b border-line bg-muted px-3 py-2 text-left font-medium text-primary whitespace-nowrap"
                              key={colIndex}
                            >
                              {header || `列 ${colIndex + 1}`}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {filteredCsvBody.map((cells, rowIndex) => (
                          <tr
                            className="border-b border-divider last:border-b-0 hover:bg-glass-hover"
                            key={rowIndex}
                          >
                            {cells.map((value, colIndex) => (
                              <td className="px-3 py-1.5 text-secondary whitespace-nowrap" key={colIndex}>
                                {value}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="py-12 text-center text-[13px] text-dim">
                    没有可解析的表格数据。
                  </div>
                )}
              </div>
            )
          ) : file.kind === 'text' ? (
            <div className="grid w-max min-w-full grid-cols-[52px_minmax(max-content,1fr)] bg-[var(--code-bg)] font-mono text-[12px] leading-[1.65]">
              <div
                className="sticky left-0 z-[1] flex flex-col select-none border-r border-divider bg-[var(--code-bg)] py-3 pr-3 text-right text-ghost tabular-nums"
                aria-hidden="true"
              >
                {Array.from({ length: textContent.split(/\r\n?|\n/).length }, (_, index) => (
                  <span key={index}>{index + 1}</span>
                ))}
              </div>
              <pre className="m-0 py-3 pl-4 pr-6 text-[var(--code-fg)] [font:inherit] [tab-size:2]">
                {highlighted === null ? (
                  <code className="[font:inherit]">{textContent}</code>
                ) : (
                  <code
                    className="hljs [font:inherit]"
                    dangerouslySetInnerHTML={{ __html: highlighted }}
                  />
                )}
              </pre>
            </div>
          ) : (
            <div className="flex min-h-[300px] items-center justify-center text-[13px] text-dim">
              {file.reason || '此文件格式暂不支持全宽预览。'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
