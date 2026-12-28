export type TransportKind = 'rpc' | 'mirror';
export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'disconnected';
export type WorkspaceView = 'command-center' | 'chat' | 'projects' | 'changes' | 'customization' | 'settings';
export type ThemeId = 'dark' | 'light' | 'mono' | 'pine';
export type ThinkingLevel = 'off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max' | string;

export type PlanPhase = 'build' | 'plan' | 'review' | 'executing' | 'complete';
export type PlanStepStatus = 'pending' | 'in_progress' | 'complete' | 'blocked';

export interface PlanStep {
  id: string;
  title: string;
  detail?: string;
  status: PlanStepStatus;
}

/** Persisted by the Pi extension as a session-scoped `plan-mode` custom entry. */
export interface PlanSessionState {
  phase: PlanPhase;
  goal: string;
  steps: PlanStep[];
  updatedAt: string;
}

export interface ImageAttachment {
  type?: 'image';
  data: string;
  mimeType: string;
}

export interface FileAttachment {
  path: string;
  name: string;
  ext: string;
}

export interface TextContentBlock {
  type: 'text';
  text: string;
}

export interface ThinkingContentBlock {
  type: 'thinking';
  thinking: string;
}

export interface ImageContentBlock {
  type: 'image';
  data?: string;
  mime_type?: string;
  source?: { data?: string; media_type?: string };
}

export interface ToolCallContentBlock {
  type: 'toolCall';
  id: string;
  name: string;
  arguments?: Record<string, unknown>;
}

export type MessageContentBlock =
  | TextContentBlock
  | ThinkingContentBlock
  | ImageContentBlock
  | ToolCallContentBlock
  | { type: string; [key: string]: unknown };

export interface UsageCost {
  total?: number;
  [key: string]: number | undefined;
}

export interface Usage {
  input?: number;
  output?: number;
  cacheRead?: number;
  cacheWrite?: number;
  /** Pi reports this separately for Anthropic's one-hour cache retention. */
  cacheWrite1h?: number;
  /** Included in output when a provider exposes a reasoning-token breakdown. */
  reasoning?: number;
  /** The provider's full context total, when it is available. */
  totalTokens?: number;
  cost?: UsageCost;
}

/**
 * Current context estimate reported by Pi. Tokens may be unknown immediately
 * after compaction, until Pi receives the next model response.
 */
export interface ContextUsage {
  tokens: number | null;
  contextWindow: number;
  percent: number | null;
}

export interface PiMessage {
  role: 'user' | 'assistant' | 'toolResult' | 'system' | string;
  content: string | MessageContentBlock[];
  usage?: Usage;
  stopReason?: string;
  errorMessage?: string;
  toolCallId?: string;
  isError?: boolean;
}

export interface SessionEntry {
  type: string;
  message?: PiMessage;
  [key: string]: unknown;
}

export interface RenderedMessage {
  id: string;
  sessionEntryId?: string;
  role: 'user' | 'assistant' | 'system' | 'error';
  content: string;
  thinking?: string;
  images?: ImageAttachment[];
  usage?: Usage;
  streaming?: boolean;
  history?: boolean;
  /** Model in effect when this message was produced, for cost attribution. */
  model?: string;
  /**
   * Marks the new-session starter card.
   *
   * This used to be a sentinel string in `content`, which meant any real
   * message could impersonate it and every check had to compare magic text.
   */
  welcome?: boolean;
}

/** One row of the per-model usage breakdown. */
export interface ModelUsageRow {
  model: string;
  messages: number;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  cost: number;
}

export interface ToolExecution {
  toolCallId: string;
  toolName: string;
  args: Record<string, unknown>;
  status: 'pending' | 'streaming' | 'complete' | 'error';
  output: string;
  isError?: boolean;
  history?: boolean;
  /**
   * Structured `details` a tool attaches to its result, when it has any. Pi
   * streams this on tool events but does not persist it in session files, so it
   * is present for live runs only. `pi-subagents` uses it for child progress.
   */
  resultDetails?: Record<string, unknown>;
}

export type TimelineItem =
  | { id: string; kind: 'message'; message: RenderedMessage }
  | { id: string; kind: 'tool'; tool: ToolExecution };

export interface PiSession {
  filePath: string;
  file?: string;
  dirName?: string;
  name?: string;
  firstMessage?: string;
  timestamp?: string | number;
  sessionTimestamp?: string | number;
  mtime?: number;
  cwd?: string;
  noFolder?: boolean;
  live?: boolean;
  fileExists?: boolean;
  tmux?: boolean;
}

export interface SessionProject {
  path?: string;
  dirName?: string;
  displayName?: string;
  noFolder?: boolean;
  sessions: PiSession[];
}

export interface SessionSearchResult {
  filePath: string;
  sessionName?: string;
  firstMessage?: string;
  sessionTimestamp?: string | number;
  project?: string;
  matches: Array<{ snippet?: string }>;
}

/** A scheduled prompt that runs without anyone at the keyboard. */
export interface Automation {
  id: string;
  name: string;
  prompt: string;
  projectPath: string;
  kind: 'interval' | 'daily';
  minutes: number;
  time: string;
  enabled: boolean;
  lastRunAt: number;
  lastStatus: string;
}

/** A managed git worktree used to isolate one agent session. */
export interface WorktreeInfo {
  path: string;
  name: string;
  head: string;
  branch?: string | null;
  hasChanges: boolean;
  belongsToProject: boolean;
}

export interface ProjectInfo {
  path: string;
  name?: string;
  active?: boolean;
  lastActive?: string | number;
  sessionCount?: number;
}

export interface PiInstance {
  pid?: number;
  port?: number;
  transport?: TransportKind;
  sessionFile?: string;
  session_file?: string;
  projectPath?: string;
  project_path?: string;
  noFolder?: boolean;
  no_folder?: boolean;
  startedAt?: string | number;
  cwd?: string;
}

export interface WorkspaceState {
  path: string;
  noFolder: boolean;
}

export interface ModelInfo {
  id: string;
  modelId?: string;
  name?: string;
  provider?: string;
  contextWindow?: number;
  context_window?: number;
  reasoning?: boolean;
  thinkingLevelMap?: Record<string, unknown>;
}

export interface RpcResponse<T = Record<string, unknown>> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface PiExtensionInfo {
  id: string;
  name: string;
  description: string;
  category: string;
  kind: string;
  source: string;
  sourcePath: string;
  installed: boolean;
  installedPath?: string;
  requiresDependencies: boolean;
}

export interface PiExtensionsCatalog {
  installDir: string;
  catalogRoots: string[];
  extensions: PiExtensionInfo[];
}

export interface PiPackageInfo {
  source: string;
  enabled: boolean;
  name?: string;
  version?: string;
  description?: string;
  installed: boolean;
}

export interface PiPackagesCatalog {
  settingsPath: string;
  packages: PiPackageInfo[];
}

/**
 * A Pi prompt template: a Markdown file whose filename becomes the `/name`
 * command, with optional `description` / `argument-hint` frontmatter.
 */
export interface PiPromptTemplate {
  name: string;
  description: string;
  argumentHint?: string;
  body: string;
  filePath: string;
  /** Where Pi discovered it. Only `user` and `project` are writable. */
  scope: 'user' | 'project' | 'package' | string;
  /** Package name for package-provided templates. */
  origin: string;
  editable: boolean;
  /** Frontmatter `optimize: true`: the body doubles as the AI input-optimizer instruction. */
  optimize?: boolean;
}

export interface PiPromptCatalog {
  userDir: string;
  projectDir?: string | null;
  /** Pi ignores project templates until the project has been trusted. */
  projectTrusted: boolean;
  templates: PiPromptTemplate[];
}

export interface PiPackageCatalogItem {
  name: string;
  description: string;
  packageType: string;
  downloads: string;
}

export interface FileEntry {
  name: string;
  path: string;
  isDirectory?: boolean;
  is_dir?: boolean;
  size?: number;
  modified?: string | number;
  children?: FileEntry[];
}

export interface FileContent {
  path: string;
  name?: string;
  content?: string;
  mimeType?: string;
  language?: string;
  size?: number;
  binary?: boolean;
  truncated?: boolean;
  unsupportedReason?: string;
}

/** Task roles a model can be routed to. */
export type ModelRole = 'plan' | 'build' | 'search';

export interface ModelRoute {
  provider: string;
  modelId: string;
}

export type PermissionMode = 'ask' | 'read-only' | 'full-access';

export interface DesktopSettings {
  tauPort?: number;
  /** Tool permission policy enforced by the bundled Pi extension. */
  permissionMode?: 'ask' | 'read-only' | 'full-access' | string;
  trustedProjectPaths?: string[];
  /** Per-task-type model routing, e.g. plan with one model and build with another. */
  modelRoutes?: Partial<Record<ModelRole, ModelRoute>>;
  updateEndpoint?: string;
  [key: string]: unknown;
}

/** Result of a host-app update check. */
export interface AppUpdateInfo {
  configured: boolean;
  available: boolean;
  currentVersion: string;
  newVersion?: string | null;
  notes?: string | null;
  endpoint?: string | null;
  error?: string | null;
}

export interface GitChange {
  path: string;
  originalPath?: string;
  indexStatus: string;
  worktreeStatus: string;
}

export interface GitStatus {
  root: string;
  branch?: string;
  upstream?: string;
  ahead: number;
  behind: number;
  isRepository: boolean;
  changes: GitChange[];
}

export type GitChangeArea = 'staged' | 'unstaged';

/**
 * What a diff is measured against in the review panel: the index/worktree
 * split, everything since the last commit, since a base branch, or since the
 * snapshot taken when the current agent turn started.
 */
export type GitReviewScope = 'staged' | 'unstaged' | 'head' | 'base' | 'turn';

export interface ReviewComment {
  id: string;
  path: string;
  line: number;
  side: 'old' | 'new';
  text: string;
  code: string;
}

export interface GitFileDiff {
  path: string;
  diff: string;
}

export interface GitOperationResult {
  summary: string;
  output: string;
}

export interface PiRuntimeInfo {
  source?: string;
  bundled?: boolean;
  piVersion?: string;
  nodeVersion?: string;
  platform?: string;
  command?: string;
  error?: string;
  latestVersion?: string;
  updateAvailable?: boolean;
  canUpdateSystem?: boolean;
  canUpdateBundled?: boolean;
  updateChannel?: 'bundled' | 'system' | 'override' | 'web' | string;
}

export interface PiUpdateResult {
  ok: boolean;
  message: string;
  previousVersion?: string;
  newVersion?: string;
  channel?: string;
  log?: string;
}

export interface ModelsProviderModel {
  id: string;
  name?: string;
  api?: string;
  baseUrl?: string;
  reasoning?: boolean;
  reasoningProfile?: string;
  thinkingLevelMap?: Partial<Record<PiReasoningLevel, ProviderReasoningValue | null>>;
  input?: Array<'text' | 'image' | string>;
  contextWindow?: number;
  maxTokens?: number;
  compat?: ModelsProviderCompat;
  [key: string]: unknown;
}

export type PiReasoningLevel = 'off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type ProviderReasoningValue = 'omit' | 'unsupported' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface ReasoningProfile {
  name?: string;
  levelMap: Record<PiReasoningLevel, ProviderReasoningValue>;
}

export interface ModelsProviderCompat {
  supportsDeveloperRole?: boolean;
  supportsReasoningEffort?: boolean;
  supportsUsageInStreaming?: boolean;
  maxTokensField?: 'max_completion_tokens' | 'max_tokens' | string;
  thinkingFormat?: 'reasoning_effort' | 'openrouter' | 'deepseek' | 'together' | 'zai' | 'qwen' | 'chat-template' | 'qwen-chat-template' | string;
  [key: string]: unknown;
}

export interface ModelsProviderConfig {
  name?: string;
  baseUrl?: string;
  api?: string;
  apiKey?: string;
  authHeader?: boolean;
  headers?: Record<string, string>;
  compat?: ModelsProviderCompat;
  reasoningProfiles?: Record<string, ReasoningProfile>;
  models?: ModelsProviderModel[];
  modelOverrides?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface ModelsConfig {
  providers: Record<string, ModelsProviderConfig>;
  [key: string]: unknown;
}

export interface ModelsConfigResponse {
  path: string;
  exists: boolean;
  config: ModelsConfig;
}

export interface PiModelDefaultsResponse {
  path: string;
  defaultProvider?: string;
  defaultModel?: string;
}

export interface McpRuntimeServerStatus {
  name: string;
  status: 'connected' | 'connecting' | 'error' | 'disabled';
  toolCount: number;
  tools: Array<{ name: string; registeredName: string; description?: string }>;
  error?: string;
}

export interface StoredAuthEntry {
  provider: string;
  credentialType: 'oauth' | 'api_key' | string;
  expiresAt?: number;
  expired: boolean;
  enterpriseUrl?: string;
}

export interface AuthSummaryResponse {
  path: string;
  exists: boolean;
  entries: StoredAuthEntry[];
}

export interface AuthProviderInfo {
  id: string;
  name: string;
  authType: 'oauth' | 'api_key';
  isBuiltInOAuth?: boolean;
  isCustomOAuth?: boolean;
  usesCallbackServer?: boolean;
  configured: boolean;
  credentialType?: string;
  source?: string;
  sourceLabel?: string;
  expiresAt?: number;
  expired?: boolean;
  enterpriseUrl?: string;
  modelCount?: number;
}

export type OAuthFlowPhase =
  | 'starting'
  | 'selecting'
  | 'prompting'
  | 'waiting_device_code'
  | 'waiting_browser'
  | 'exchanging'
  | 'success'
  | 'error'
  | 'cancelled';

export interface OAuthSelectOption {
  id: string;
  label: string;
}

export interface OAuthFlowState {
  providerId: string;
  providerName: string;
  phase: OAuthFlowPhase;
  usesCallbackServer?: boolean;
  authUrl?: string;
  instructions?: string;
  userCode?: string;
  verificationUri?: string;
  intervalSeconds?: number;
  expiresInSeconds?: number;
  progressMessage?: string;
  error?: string;
  availableCount?: number;
  selectPrompt?: {
    message: string;
    options: OAuthSelectOption[];
    request?: ExtensionUiRequest;
  };
  textPrompt?: {
    message: string;
    placeholder?: string;
    allowEmpty?: boolean;
    request?: ExtensionUiRequest;
  };
}


export interface ToastMessage {
  id: string;
  title: string;
  message?: string;
  type?: 'success' | 'error' | 'warning' | 'info';
  duration?: number;
}

export interface ExtensionUiRequest {
  id?: string;
  requestId?: string;
  method: 'select' | 'confirm' | 'input' | 'editor' | 'notify' | string;
  title?: string;
  message?: string;
  prompt?: string;
  options?: Array<string | { label: string; value: unknown }>;
  value?: string;
  defaultValue?: string;
  timeout?: number;
  [key: string]: unknown;
}

export interface TransportEnvelope {
  type: string;
  event?: RpcEvent;
  message?: string;
  entries?: SessionEntry[];
  sessionFile?: string;
  model?: ModelInfo | string;
  thinkingLevel?: ThinkingLevel;
  contextUsage?: ContextUsage | null;
  [key: string]: unknown;
}

export interface RpcEvent {
  type: string;
  message?: PiMessage;
  assistantMessageEvent?: {
    type: string;
    delta?: string;
    content?: string;
    partial?: PiMessage;
  };
  toolCallId?: string;
  toolName?: string;
  args?: Record<string, unknown>;
  partialResult?: unknown;
  result?: unknown;
  isError?: boolean;
  method?: ExtensionUiRequest['method'];
  name?: string;
  summary?: string;
  error?: string;
  [key: string]: unknown;
}

/** Slash command shown in composer autocomplete (mirrors Pi CLI `/` menu). */
export interface SlashCommand {
  name: string;
  description: string;
  /** builtin | extension | prompt | skill */
  source?: 'builtin' | 'extension' | 'prompt' | 'skill' | string;
  argumentHint?: string;
}

export interface AppSnapshot {
  view: WorkspaceView;
  connection: ConnectionStatus;
  isStreaming: boolean;
  hasActivePiSession: boolean;
  workspace: WorkspaceState;
  selectedSessionFile: string | null;
  selectedSessionTitle: string;
  activeSessionFile: string | null;
  plan: PlanSessionState;
  timeline: TimelineItem[];
  sessionProjects: SessionProject[];
  sessionSearchResults: SessionSearchResult[];
  sessionsLoading: boolean;
  /** True while a session switch is loading history / resuming Pi. */
  sessionSwitching: boolean;
  projects: ProjectInfo[];
  projectsLoading: boolean;
  projectError: string;
  projectBusyPath: string | null;
  noFolderActive: boolean;
  liveInstances: PiInstance[];
  models: ModelInfo[];
  currentModelId: string;
  currentModelProvider: string;
  thinkingLevel: ThinkingLevel;
  contextWindowSize: number;
  /** Undefined means the active Pi runtime did not provide an estimate yet. */
  contextUsage?: ContextUsage;
  lastUsage: Usage | null;
  sessionTotalCost: number;
  queue: Array<{ id: string; message: string; images?: ImageAttachment[]; queuedAt?: number }>;
  slashCommands: SlashCommand[];
  modelsConfig: ModelsConfig | null;
  modelsConfigPath: string;
  piSettingsPath: string;
  defaultProvider: string;
  defaultModel: string;
  modelsConfigLoading: boolean;
  modelsConfigSaving: boolean;
  modelsConfigError: string;
  piUpdating: boolean;
  piUpdateMessage: string;
  extensions: PiExtensionsCatalog | null;
  extensionsLoading: boolean;
  extensionError: string;
  extensionInstallingId: string | null;
  packages: PiPackagesCatalog | null;
  packagesLoading: boolean;
  packageError: string;
  packageInstalling: boolean;
  packageRemovingSource: string | null;
  packageSearchResults: PiPackageCatalogItem[];
  packageSearchLoading: boolean;
  packageSearchError: string;
  prompts: PiPromptCatalog | null;
  promptsLoading: boolean;
  promptError: string;
  promptSaving: boolean;
  settings: DesktopSettings | null;
  runtimeInfo: PiRuntimeInfo | null;
  autostartEnabled: boolean;
  autoCompactionEnabled: boolean;
  showThinking: boolean;
  authConfigured: boolean;
  authEnabled: boolean;
  authProviders: AuthProviderInfo[];
  authProvidersLoading: boolean;
  authConfigPath: string;
  oauthFlow: OAuthFlowState | null;
  loginPickerOpen: boolean;
  mcpRuntimeStatus: McpRuntimeServerStatus[];
  gitStatus: GitStatus | null;
  gitLoading: boolean;
  gitError: string;
  selectedGitPath: string | null;
  selectedGitArea: GitChangeArea | null;
  gitDiff: GitFileDiff | null;
  gitReviewScope: GitReviewScope;
  gitBaseRef: string;
  gitBranches: string[];
  /** Dangling commit captured when the current agent turn started, if any. */
  gitTurnBaseline: string;
  reviewComments: ReviewComment[];
  worktrees: WorktreeInfo[];
  automations: Automation[];
  appUpdate: AppUpdateInfo | null;
  appUpdateChecking: boolean;
  gitDiffLoading: boolean;
  extensionUiRequest: ExtensionUiRequest | null;
}
