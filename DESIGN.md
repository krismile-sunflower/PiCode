# DESIGN.md — PiCode

> 面向 AI 编码代理与人类贡献者的设计系统规范。采用「Obsidian Studio（暗色默认）+ Porcelain Studio（浅色）」视觉体系，参考 Linear、Raycast、Warp、Vercel v0 与 Claude Desktop 的现代桌面端开发工具美学。
>
> **唯一事实来源（Source of Truth）**：
> - 设计 Token 与渐变/光晕变量：`src/styles/tokens.css`
> - Tailwind v4 语义映射与动效关键帧：`src/tailwind.css`（`@theme inline`）
> - 跨页面复用原语：`src/styles/ui.css`
> - Markdown / highlight.js / KaTeX 渲染规则：`src/styles/content-renderer.css`

## 1. 视觉主题与氛围

- **核心气质**：有呼吸感、有景深、有材质温度的现代 AI 编码工作台——告别单调的纯黑死板平铺，用**前后景深差 + 1px 顶部微高光 + 克制的环境光晕 + 语义色彩编码**建立精致的桌面软件质感。
- **四条核心设计原则**：
  1. **明确的空间景深**：左侧会话栏采用更深沉的内嵌平面（`--bg-sidebar`），中央画布轻度抬升（`--bg-canvas`），输入区与核心卡片以 `shadow-sm/md` + 1px 顶部高光（`--shadow-inset`）呈现真实触感。
  2. **双色品牌焦点**：以电光靛蓝到青蓝的平滑渐变（`--brand-gradient`）作为主行动点（发送按钮、新建会话、主确认按钮），配合空态顶部的柔和环境聚光（`--canvas-aura`），让界面具备鲜明识别度而不喧宾夺主。
  3. **Agent 语义色彩分工**：用克制的低饱和色彩区分不同代理行为——神经紫（`--thinking-accent`）代表思考推理、天青色（`--tool-accent`）代表终端与工具执行、翠绿色（`--success`）代表完成与新增、暖琥珀（`--warning`）代表只读计划与权限确认。
  4. **静默成功，高亮进行中与异常**：已完成工具步骤仅用绿色勾选图标 + 弱化文字呈现，高对比胶囊与高亮边框留给「执行中」「等待授权」和「失败」。

## 2. 色彩系统与语义分工

所有界面颜色必须通过 Tailwind 语义类、`var(--…)` 或 `color-mix()` 使用，**禁止在非 `tokens.css` 的 CSS 文件中裸写 hex**（由 `stylelint` 拦截）。

### 2.1 景深底色阶梯

| 语义工具类 | Token | 暗色（Obsidian Studio） | 浅色（Porcelain Studio） | 角色 |
|---|---|---|---|---|
| `bg-sidebar` `bg-solid` | `--bg-app` | `#090a0f` | `#f1f3f8` | 内嵌侧栏与最底层容器，营造侧栏退后感 |
| `bg-canvas` | `--bg-canvas` | `#0e1017` | `#fafbfe` | 主工作画布，与侧栏形成清晰平面层次 |
| `bg-panel` | `--bg-surface` | `#141722` | `#ffffff` | 卡片、浮动输入区、设置区块，配微高光与柔和阴影 |
| `bg-elevated` | `--bg-overlay` | `#1a1e2c` | `#ffffff` | 下拉菜单、命令面板、弹窗、Toast |
| `bg-muted` | `--bg-muted` | `#1b1f2e` | `#ebedf4` | 次级按钮、输入框底、行内代码底、分段控件轨道 |

### 2.2 品牌强调色与语义表面

| 角色 | Token / 工具类 | 暗色 | 浅色 | 用途 |
|---|---|---|---|---|
| 主强调色 | `--accent` / `text-accent-text` | `#6366f1` / `#818cf8` | `#4f46e5` / `#4338ca` | 焦点环、激活竖条、链接、运行态边框 |
| 品牌渐变 | `--brand-gradient` | `#4f46e5 → #3b82f6 → #0ea5e9` | `#4338ca → #2563eb → #0284c7` | 发送按钮、新建会话按钮、主操作按钮 |
| 环境光晕 | `--canvas-aura` | 靛蓝→青蓝顶部径向柔光 | 极淡靛青顶部柔光 | 新会话欢迎页顶部氛围聚光 |
| 用户气泡 | `bg-user-bubble` / `border-user-bubble-border` | `#1b1f33` + 24% 靛蓝描边 | `#eef2ff` + 20% 靛蓝描边 | 用户提问块，长对话中一目了然 |
| 思考推理 | `--thinking-accent` / `bg-thinking` | `#a78bfa` / 7% 紫底 | `#7c3aed` / 6% 紫底 | 思考过程折叠行、思考导轨与搜索图标 |
| 工具执行 | `--tool-accent` / `bg-tool` | `#38bdf8` / 3.2% 白 | `#0284c7` / 2.5% 黑 | 终端与工具调用卡片 |
| 状态色 | `text-success` / `warning` / `error` | `#34d399` / `#fbbf24` / `#fb7185` | `#059669` / `#d97706` / `#e11d48` | 完成勾选、计划/权限警告、错误与停止 |

### 2.3 描边与文字阶梯

- **文字**：`text-primary`（正文/标题）→ `text-secondary`（次要说明/工具输出）→ `text-dim`（参数/元数据/占位）→ `text-ghost`（折叠箭头/分隔符/禁用）。
- **描边**：`border-divider`（结构分隔线：侧栏、顶栏、分区、嵌套行）→ `border-line`（控件轮廓）→ `border-line-hover`（hover / 浮层边框）→ `border-line-bright`（高对比边界）。

## 3. 排版、图标与材质层次

- **字族**：无衬线采用系统原生栈（`PingFang SC` / `Segoe UI` / `-apple-system`）；代码、路径、命令、Token 与费用一律 `font-mono tabular-nums`。
- **字号与字重**：`12px` 为全局下限（12 meta / 13 secondary / 14 body / 16 section / 26 page / 32 display）；字重仅使用 `400` 与 `500`，禁止 `uppercase` 与 `letter-spacing`。
- **图标**：统一使用 `lucide-react`；图标必须是 flex 容器的直接子元素；**严禁任何 Emoji 或符号字符当图标**（由 `pnpm check:no-emoji` 校验）。
- **材质与投影**：
  - 顶栏使用半透明毛玻璃（`bg-(--header-bg) [backdrop-filter:blur(12px)]`），让滚动消息柔和滑过顶栏下方。
  - 主面板、浮动输入区、欢迎页入口卡与代码块使用 `shadow-sm` / `shadow-md` 叠加 `var(--shadow-inset)` 顶部 1px 微高光。
  - 浮层弹窗与命令面板使用 `shadow-lg` + `border-line-hover`。
- **圆角**：小控件 `6px`、按钮与工具卡 `8px`、卡片与代码块 `12px`、主输入区 `14px`、状态点与胶囊 `999px`。

## 4. AI Coding Agent 专属交互模式

- **欢迎空态（Hero Workbench）**：顶部叠加 `--canvas-aura` 环境聚光，呈现 PiCode 徽标胶囊、柔和渐变主标题（`--hero-title-gradient`）、简短能力说明，以及 3 张带语义色图标徽章（青蓝探索 / 神经紫规划 / 琥珀排查）的立体入口卡片，hover 轻抬并浮现右上角 `ArrowUpRight`。
- **单行面包屑顶栏（52px）**：左侧 `会话标题 / 工作区路径` 单行排布 + 胶囊化连接状态点；右侧为模型选择、思考强度、上下文统计，以及带激活态高亮的文件栏开关。
- **浮动感指令输入区（Composer）**：底部无通栏横线割裂画布，以 `rounded-[14px]` 抬升卡片 + 聚焦柔和蓝紫光环呈现；内部以 `border-divider` 分隔文本与工具栏；「计划（琥珀）/ 构建（靛蓝高对比）」清晰区分；发送按钮在有内容时点亮为 `--brand-gradient`。
- **对话流与思考块**：用户消息采用柔和靛蓝灰底 + 轻阴影；思考过程使用神经紫低饱和内联胶囊/导轨，流式时带脉动圆点，与正文及终端输出形成清晰视觉分层。
- **工具调用轨迹与嵌套组**：终端（青蓝）、编辑（琥珀）、搜索（神经紫）、读取（天蓝）配语义图标；已完成状态保持静默（绿色 `Check` + `text-dim`「已完成」）；工具组展开后子项以扁平 `border-divider` 分隔，绝不出现双层嵌套边框。
- **权限审批卡片**：左侧 `border-l-2 border-l-warning` 竖条 + 柔和阴影，主按钮使用品牌渐变，内部 `<kbd>` 保证高对比可读。

## 5. 动效、响应式与校验门禁

- **动效**：时长采用 `--duration-fast`（120ms）/ `--duration`（160ms）/ `--duration-slow`（220ms），入场位移动效 ≤ 2px；`prefers-reduced-motion` 下自动降级为 `0.01ms`。
- **断点**：`max-wide`（≤1100px）、`max-narrow`（≤960px）、`max-compact`（≤720px）。
- **合并前门禁**：每次 UI 改动后必须运行 `pnpm check`（`typecheck` + `vitest` + `stylelint` + `check:no-emoji` + `vite build`），确保暗色与浅色主题均无裸 hex、无 Emoji、无测试回归。
