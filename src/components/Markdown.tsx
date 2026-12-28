import { isValidElement, useMemo, useState, type ReactElement, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import hljs from './highlight';
import { Check, Copy } from 'lucide-react';

/** Above this size, highlighting costs more than it is worth on every render. */
const MAX_HIGHLIGHT_CHARS = 100_000;

/**
 * Highlight `code` and return HTML, or null when we cannot do it safely.
 *
 * highlight.js escapes the source it emits, which is what makes the
 * `dangerouslySetInnerHTML` below safe: model output never reaches the DOM as
 * live markup. Any failure falls back to the plain text node.
 */
function highlight(code: string, language: string): string | null {
  if (!code || code.length > MAX_HIGHLIGHT_CHARS) return null;
  try {
    const normalized = language.trim().toLowerCase();
    if (normalized && hljs.getLanguage(normalized)) {
      return hljs.highlight(code, { language: normalized, ignoreIllegals: true }).value;
    }
    // Auto-detection is only worth it once there is enough text to judge.
    if (!normalized && code.length > 40) return hljs.highlightAuto(code).value;
  } catch {
    // Fall through to the unhighlighted rendering.
  }
  return null;
}

function CodeBlock({ code, language }: { code: string; language: string }) {
  const [copied, setCopied] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const highlighted = useMemo(() => highlight(code, language), [code, language]);
  const lineCount = useMemo(() => (code ? code.split(/\r\n?|\n/).length : 0), [code]);
  const collapsible = lineCount > 32;
  const copy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="relative my-2.5 overflow-hidden rounded-[12px] border border-line bg-[var(--code-bg)] [box-shadow:var(--shadow-inset),var(--shadow-sm)]">
      <div className="flex min-h-[34px] items-center justify-between border-b border-[var(--code-chrome-border)] bg-[var(--code-chrome-bg)] px-2.5 text-[12px] leading-none text-[var(--code-chrome-text)] [font-family:var(--app-font-mono)]">
        <span className="inline-flex items-center gap-2">
          <span>{language || 'code'}</span>
          {lineCount > 1 ? <span className="text-[11px] opacity-65 tabular-nums">{lineCount} 行</span> : null}
        </span>
        <div className="inline-flex items-center gap-1">
          {collapsible ? (
            <button
              className="inline-flex items-center rounded-[6px] border-0 bg-transparent px-2 py-1 text-inherit [font:inherit] cursor-pointer transition-colors duration-[var(--duration-fast)] hover:bg-[var(--code-chrome-hover)] hover:text-[var(--code-chrome-text-hover)]"
              type="button"
              onClick={() => setCollapsed((v) => !v)}
            >
              {collapsed ? '展开代码' : '收起代码'}
            </button>
          ) : null}
          <button className={`inline-flex items-center gap-1 rounded-[6px] border-0 bg-transparent px-2 py-1 text-inherit [font:inherit] cursor-pointer transition-colors duration-[var(--duration-fast)] hover:bg-[var(--code-chrome-hover)] hover:text-[var(--code-chrome-text-hover)]${copied ? ' text-success' : ''}`} type="button" onClick={copy}>
            {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
            <span>{copied ? '已复制' : '复制'}</span>
          </button>
        </div>
      </div>
      {!collapsed ? (
        <pre className="m-0 overflow-x-auto px-3.5 py-[13px] text-[12px] leading-[1.62] text-[var(--code-fg)] [font-family:var(--app-font-mono)] [tab-size:2]">
          {highlighted === null ? (
            <code className="[font:inherit]">{code}</code>
          ) : (
            <code className="hljs [font:inherit]" dangerouslySetInnerHTML={{ __html: highlighted }} />
          )}
        </pre>
      ) : (
        <div className="px-3.5 py-2.5 text-[12px] text-[var(--code-chrome-text)] [font-family:var(--app-font-mono)]">
          已折叠 {lineCount} 行代码，点击右上角「展开代码」查看。
        </div>
      )}
    </div>
  );
}

const markdownComponents: Components = {
  a: ({ children, ...props }) => (
    <a {...props} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
  img: ({ alt, ...props }) => <img {...props} alt={alt || ''} className="inline-image mt-1.5 mb-1.5 max-w-full rounded-[8px] border border-line" />,
  pre: ({ children }) => {
    if (isValidElement(children)) {
      const element = children as ReactElement<{ className?: string; children?: ReactNode }>;
      const language = element.props.className?.replace(/^language-/, '') || '';
      const code = String(element.props.children || '').replace(/\n$/, '');
      return <CodeBlock code={code} language={language} />;
    }
    return <pre>{children}</pre>;
  },
  code: ({ children, ...props }) => <code {...props}>{children}</code>,
  table: ({ children }) => (
    <div className="table-wrapper mt-3 mb-3.5 max-w-full overflow-x-auto rounded-xl border border-line-hover bg-elevated">
      <table>{children}</table>
    </div>
  ),
  input: (props) => <input {...props} disabled />,
};

export function Markdown({ children }: { children: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[rehypeKatex]}
      components={markdownComponents}
    >
      {children}
    </ReactMarkdown>
  );
}

export function CopyMessageButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className={`mt-px inline-flex h-[22px] w-6 items-center justify-center rounded-[6px] border-0 bg-transparent text-dim opacity-100 cursor-pointer transition-[opacity,color,background-color] duration-[var(--duration-fast)] hover:bg-glass-hover hover:text-primary group-hover:text-secondary focus-visible:text-secondary${copied ? ' text-success' : ''}`}
      type="button"
      aria-label="复制消息"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check size={12} /> : <Copy size={12} />}
    </button>
  );
}
