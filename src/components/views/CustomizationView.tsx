import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { controller } from '../../app/controller';
import { loadAgentSkills, loadMcpServers, subscribeMcpSkills } from '../../lib/mcp-skills';
import type { AppSnapshot } from '../../lib/types';
import { AgentSkillsView } from './AgentSkillsView';
import { AutomationsView } from './AutomationsView';
import { ExtensionsView } from './ExtensionsView';
import { McpServersView } from './McpServersView';
import { PackagesView } from './PackagesView';
import { PromptsView } from './PromptsView';

export function CustomizationView({ snapshot }: { snapshot: AppSnapshot }) {
  const [tab, setTab] = useState<
    'extensions' | 'packages' | 'mcp' | 'skills' | 'prompts' | 'optimize' | 'automations'
  >(() => controller.consumePendingCustomizationTab() || 'extensions');
  const [mcpCount, setMcpCount] = useState(() => loadMcpServers().length);
  const [skillsCount, setSkillsCount] = useState(() => loadAgentSkills().length);

  useEffect(() => {
    const onSkillsChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ count?: number }>).detail;
      if (typeof detail?.count === 'number') {
        setSkillsCount(detail.count);
      }
    };
    const onMcpChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ count?: number }>).detail;
      if (typeof detail?.count === 'number') {
        setMcpCount(detail.count);
      }
    };
    window.addEventListener('pi-studio:skills-changed', onSkillsChanged);
    window.addEventListener('pi-studio:mcp-changed', onMcpChanged);
    const unsubscribe = subscribeMcpSkills(() => {
      setMcpCount(loadMcpServers().length);
    });
    return () => {
      window.removeEventListener('pi-studio:skills-changed', onSkillsChanged);
      window.removeEventListener('pi-studio:mcp-changed', onMcpChanged);
      unsubscribe();
    };
  }, []);

  const extensionCount = snapshot.extensions?.extensions.length || 0;
  const packageCount = snapshot.packages?.packages.length || 0;
  const promptTemplates = snapshot.prompts?.templates || [];
  const promptCount = promptTemplates.filter((template) => !template.optimize).length;
  const optimizeCount = promptTemplates.filter((template) => template.optimize).length;
  const tabs = [
    {
      id: 'extensions' as const,
      label: '扩展',
      count: extensionCount,
      subtitle: '为 Pi 添加独立扩展，安装后在下次会话生效。',
    },
    {
      id: 'packages' as const,
      label: '软件包',
      count: packageCount,
      subtitle: '安装包含扩展、技能、提示模板和主题的软件包。',
    },
    {
      id: 'mcp' as const,
      label: 'MCP 服务器',
      count: mcpCount,
      subtitle: '管理外部 MCP 工具连接器，自动桥接并注册工具到 Pi 运行时。',
    },
    {
      id: 'skills' as const,
      label: '工作技能',
      count: skillsCount,
      subtitle: '管理 ~/.pi/agent/skills 与项目级 SKILL.md 业务手册。',
    },
    {
      id: 'prompts' as const,
      label: '提示模板',
      count: promptCount,
      subtitle: '把常用提示存成 Markdown 模板，在输入框里用 /名称 调用。',
    },
    {
      id: 'optimize' as const,
      label: '输入优化',
      count: optimizeCount,
      subtitle: '管理输入框「AI 优化输入」的改写指令模板，正文支持 {{input}} 占位符。',
    },
    {
      id: 'automations' as const,
      label: '定时任务',
      count: snapshot.automations.length,
      subtitle: '让 Pi 按计划自己跑：每日简报、依赖检查、CI 失败分析。结果写进对应项目的会话。',
    },
  ];
  const current = tabs.find((item) => item.id === tab) || tabs[0];
  return (
    <section
      className="absolute inset-x-0 top-(--header-height) bottom-0 z-20 overflow-auto bg-canvas bg-[image:var(--canvas-aura)] pt-[26px] pb-12 px-[clamp(16px,3vw,36px)] max-compact:pt-[30px] max-compact:pb-[50px] max-compact:px-[14px]"
      aria-label="定制"
    >
      <div className="pane-layout">
        <nav className="pane-nav" aria-label="定制内容">
          <div className="pane-nav-title">定制</div>
          {tabs.map((item) => (
            <button
              className={`pane-nav-item${
                tab === item.id
                  ? ' bg-accent-subtle! text-accent-text! [font-weight:500]! before:absolute! before:inset-y-[7px]! before:left-0! before:w-0.5! before:rounded-r-[2px]! before:bg-accent! before:content-[""] max-narrow:border-[color-mix(in_srgb,var(--accent)_38%,var(--border))]! max-narrow:before:hidden!'
                  : ''
              }`}
              type="button"
              key={item.id}
              aria-current={tab === item.id ? 'page' : undefined}
              onClick={() => setTab(item.id)}
            >
              <span>{item.label}</span>
              {item.count ? (
                <span
                  className={`pane-nav-count${tab === item.id ? ' text-accent-text! opacity-80' : ''}`}
                >
                  {item.count}
                </span>
              ) : null}
            </button>
          ))}
        </nav>

        <div className="pane-content">
          <div className="pane-header">
            <div className="pane-header-copy">
              <h2>{current.label}</h2>
              <p className="pane-header-subtitle">{current.subtitle}</p>
            </div>
            <div className="pane-header-actions">
              <button
                className="pane-close"
                type="button"
                aria-label="关闭定制"
                title="关闭定制"
                onClick={() => controller.returnToChat()}
              >
                <X size={16} />
              </button>
            </div>
          </div>
          {tab === 'extensions' ? <ExtensionsView snapshot={snapshot} /> : null}
          {tab === 'packages' ? <PackagesView snapshot={snapshot} /> : null}
          {tab === 'mcp' ? <McpServersView snapshot={snapshot} /> : null}
          {tab === 'skills' ? <AgentSkillsView snapshot={snapshot} /> : null}
          {tab === 'prompts' ? <PromptsView snapshot={snapshot} /> : null}
          {tab === 'optimize' ? <PromptsView snapshot={snapshot} mode="optimize" /> : null}
          {tab === 'automations' ? <AutomationsView snapshot={snapshot} /> : null}
        </div>
      </div>
    </section>
  );
}
