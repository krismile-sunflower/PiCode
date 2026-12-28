import type { ReactNode } from 'react';
import {
  BookOpen,
  Bug,
  FileCheck2,
  KeyRound,
  ListTodo,
  Plug,
  Sparkles,
  Table2,
  Telescope,
} from 'lucide-react';

interface EmptyChatHeroProps {
  isGitRepo: boolean;
  noFolder: boolean;
  hasConfiguredAuth: boolean;
  mcpToolCount: number;
  composer: ReactNode;
}

export function EmptyChatHero({
  isGitRepo,
  noFolder,
  hasConfiguredAuth,
  mcpToolCount,
  composer,
}: EmptyChatHeroProps) {
  const isCodingMode = isGitRepo && !noFolder;
  const starters = isCodingMode
    ? [
        {
          id: 'explore',
          title: '理解项目结构',
          description: '梳理模块分工、技术栈与启动脚本',
          prompt: '帮我快速了解这个项目的结构、技术栈和运行方式。',
          icon: Telescope,
          tone: 'text-tool-accent-text',
        },
        {
          id: 'plan',
          title: '规划一次改动',
          description: '划定影响范围与验证方案并拆解步骤',
          prompt: '我想实现一个功能，请先分析影响范围并给出计划。',
          icon: ListTodo,
          tone: 'text-accent-text',
        },
        {
          id: 'debug',
          title: '排查定位问题',
          description: '顺着报错栈或现象定位根因并给出修复',
          prompt: '我遇到了一个问题，请帮助我定位原因并提出修复方案。',
          icon: Bug,
          tone: 'text-warning',
        },
        {
          id: 'review',
          title: '审阅变更与测试',
          description: '检查未提交改动、边界问题并运行测试',
          prompt: '请检查当前工作区的未提交改动，指出潜在风险并运行相关测试验证。',
          icon: FileCheck2,
          tone: 'text-success',
        },
      ]
    : [
        {
          id: 'docs',
          title: '文档整理与汇报',
          description: '提炼零散材料成结构化 Markdown 报告',
          prompt: '请帮我把当前工作区或我提供的材料整理成一份结构清晰的 Markdown 总结汇报。',
          icon: BookOpen,
          tone: 'text-tool-accent-text',
        },
        {
          id: 'research',
          title: '深度资料调研',
          description: '拆解问题、横评对比并产出调研备忘',
          prompt: '我想针对一个主题进行系统性调研，请先拆解关键问题和检索方向。',
          icon: Telescope,
          tone: 'text-accent-text',
        },
        {
          id: 'data',
          title: '数据与表格分析',
          description: '解析 CSV / JSON / 日志并提炼关键洞察',
          prompt: '请分析工作区中的数据文件或我粘贴的数据，提炼关键指标、异常项与建议。',
          icon: Table2,
          tone: 'text-warning',
        },
        {
          id: 'workflow',
          title: '流程方案与清单',
          description: '设计可执行的工作流规范与检查清单',
          prompt: '请帮我设计一套可落地的执行流程与检查清单，先确认目标与约束条件。',
          icon: ListTodo,
          tone: 'text-success',
        },
      ];

  const prefill = (prompt: string) => {
    window.dispatchEvent(new CustomEvent('pi-studio:prefill-composer', { detail: { prompt } }));
  };

  return (
    <section
      className="relative flex min-h-0 flex-1 flex-col items-center justify-center overflow-auto bg-[image:var(--canvas-aura)] px-6 pt-[calc(var(--header-height)+12px)] pb-12 max-compact:justify-start max-compact:px-3 max-compact:pt-[calc(var(--header-height)+24px)]"
      aria-label="开始新会话"
    >
      <div className="relative z-[1] flex w-[min(100%,700px)] flex-col items-center">
        <div className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] border border-line bg-panel text-accent-text [box-shadow:var(--shadow-inset)]">
          <Sparkles size={15} aria-hidden="true" />
        </div>

        <h1 className="m-0 mt-3.5 text-center text-[26px] font-semibold tracking-[-0.025em] leading-[1.25] text-primary max-compact:text-[21px]">
          把想法变成下一步行动。
        </h1>

        {!hasConfiguredAuth || mcpToolCount > 0 ? (
          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
            {!hasConfiguredAuth ? (
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-full border border-accent bg-accent-subtle px-3 py-1 text-[12px] font-medium text-accent-text cursor-pointer transition-colors hover:bg-glass-active"
                onClick={() => window.dispatchEvent(new CustomEvent('pi-studio:open-login-picker'))}
              >
                <KeyRound size={11} />
                <span>登录 AI 账号</span>
              </button>
            ) : null}
            {mcpToolCount > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-panel px-2.5 py-1 text-[11px] text-dim">
                <Plug size={11} className="text-success" />
                <span className="font-mono tabular-nums">{mcpToolCount} MCP 工具</span>
              </span>
            ) : null}
          </div>
        ) : null}

        <div className="mt-6 w-full">{composer}</div>

        <div
          className="mt-4 flex flex-wrap items-center justify-center gap-2"
          aria-label="常用起点"
        >
          {starters.map((starter) => (
            <button
              key={starter.id}
              type="button"
              title={starter.description}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel px-3.5 py-1.5 text-[12px] font-medium text-secondary cursor-pointer transition-[border-color,background-color,color,transform] duration-[var(--duration-fast)] hover:border-line-hover hover:bg-elevated hover:text-primary active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              onClick={() => prefill(starter.prompt)}
            >
              <starter.icon size={13} className={`flex-none ${starter.tone}`} aria-hidden="true" />
              <span>{starter.title}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
