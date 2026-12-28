# DESIGN.md — PiCode

> 面向 AI 编码与通用 Agent 工作台的视觉与交互设计规范。默认采用 **Graphite Warm（石墨暖墨）** 暗色系与 **Ivory Paper（温润暖瓷）** 浅色系，辅以 **Monochrome Obsidian（极简冷墨）** 与 **Pine Slate（暗夜松石）** 两套风格主题，参考 Claude Desktop、Linear、Cursor、Zed 与 Raycast 的桌面端审美。
>
> **唯一事实来源（Source of Truth）**：
> - 设计 Token 与四主题调色板：`src/styles/tokens.css`
> - 主题元信息与运行时同步：`src/lib/theme.ts`
> - Tailwind v4 语义映射与动效关键帧：`src/tailwind.css`（`@theme inline`）
> - 跨页面复用原语：`src/styles/ui.css`
> - Markdown / highlight.js / KaTeX 渲染规则：`src/styles/content-renderer.css`

## 1. 视觉原则

1. **同色系中性表面阶梯**：侧栏（`--bg-sidebar`）、主画布（`--bg-canvas`）、悬浮卡片/输入区（`--bg-panel`）与弹层（`--bg-elevated`）构成温润统一的灰阶景深，彻底摒弃高饱和 AI 蓝紫渐变噪音。
2. **克制的单品牌强调色**：默认以赤陶琥珀（`--accent: #d97757`）承担焦点环、激活指示、品牌链接；主要确认按钮统一使用高对比温瓷黑白（`--btn-primary-bg` / `--btn-primary-fg`），互不抢戏。
3. **语义分层而不喧宾夺主**：仅用低饱和色区分代理状态——静墨灰石（`--user-bubble`）承载用户消息、柔和天青（`--tool-accent`）标识工具运行、低饱和紫灰（`--thinking-accent`）标识推理过程、柔和绿/琥珀/红仅在需要用户注意的状态出现。
4. **内容宽度舒展**：`--content-max-width` 与 `--composer-max-width` 扩展至 `820px`，提升长文本报告、Markdown 表格与代码块的阅读效率。

## 2. 四套主题调色板

| 主题 ID | 名称 | 主定位 | 侧栏底色 | 画布底色 | 主强调色 |
|---|---|---|---|---|---|
| `dark`（默认） | 石墨暖墨 | 温润碳墨底色配赤陶琥珀 | `#111110` | `#161614` | `#d97757` |
| `light` | 温润暖瓷 | 象牙纸感画布配暖陶焦点 | `#efece4` | `#f8f6f1` | `#c25d3c` |
| `mono` | 极简冷墨 | 高对比中性纯灰与冷蓝焦点 | `#0a0a0b` | `#111113` | `#3b82f6` |
| `pine` | 暗夜松石 | 深炭青底配合克制松石绿 | `#0d1114` | `#12181c` | `#2dd4bf` |

## 3. 色彩与排版约束

- **禁止裸 hex**：非 `tokens.css` 的 CSS 文件禁止硬编码十六进制色值（由 `stylelint` 拦截）。
- **禁止 Emoji**：UI 代码与文案禁用 Emoji / 象形字符（由 `pnpm check:no-emoji` 拦截），统一使用 `lucide-react` 矢量图标。
- **字重与字距**：大标题（`.pane-header h2`、Markdown `h1/h2/h3`）使用 `600` SemiBold 并微收字距（`-0.02em` / `-0.015em`）；代码、路径、耗时、Token、费用统一使用 `font-mono tabular-nums`。
- **静默成功与流畅交互**：按钮按下统一微缩反馈（`active:scale-[0.985]`），提示通知上限 3 条并带左侧语义色条，全屏子页面支持 `Esc` 返回对话流。
