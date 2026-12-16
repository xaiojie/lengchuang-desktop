export type NavTab = 'workspace' | 'skills' | 'mall' | 'news' | 'studio' | 'profile';
export type EngineMode = 'local' | 'cloud';
export type ThemeMode = 'light' | 'dark' | 'system';

export interface PrismAccount {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  membershipTier: string;
  balanceCredits: number;
}

export interface PrismAuthSession {
  signedIn: boolean;
  account: PrismAccount | null;
  desktopSessionToken: string | null;
  apiBaseUrl: string;
  apiToken: string | null;
  apiTokenPrefix: string | null;
  mcpMemoryUrl: string;
  mcpMemoryToken: string | null;
  ssoUrls: {
    mallUrl: string;
    newsUrl: string;
    mediaUrl: string;
    workspaceUrl: string;
  };
  updatedAt: number | null;
}

export interface GatewayModel {
  id: string;
  label: string;
  badge: string;
  group: string;
}

export const DEFAULT_GATEWAY_MODELS: GatewayModel[] = [
  { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6', badge: 'Auto 推荐', group: 'Claude' },
  { id: 'claude-opus-5', label: 'Claude Opus 5', badge: '旗舰深度', group: 'Claude' },
  { id: 'claude-fable-5', label: 'Claude Fable 5', badge: '创意写作', group: 'Claude' },
  { id: 'gpt-6.2-astra', label: 'GPT-6.2 Astra', badge: '通用旗舰', group: 'OpenAI' },
  { id: 'gpt-6.1-sol', label: 'GPT-6.1 Sol', badge: '全能均衡', group: 'OpenAI' },
  { id: 'gpt-5.5', label: 'GPT-5.5', badge: '高频对话', group: 'OpenAI' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', badge: '超长上下文', group: 'Gemini' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', badge: '极速响应', group: 'Gemini' },
  { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro', badge: '中文推理', group: 'DeepSeek' },
  { id: 'deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash', badge: '极致性价比', group: 'DeepSeek' },
];

export interface ToolCallTrace {
  id: string;
  name: string;
  argsJson: string;
  status: 'pending_approval' | 'running' | 'completed' | 'denied' | 'error';
  output?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string | null;
  toolTraces?: ToolCallTrace[];
  model?: string;
  createdAt: number;
  error?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  workdir: string;
  model: string;
  source?: 'local' | 'cloud';
  cloudSessionId?: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface CloudChatSummary {
  id: string;
  title: string;
  provider: string;
  model: string;
  updatedAt: string;
  createdAt: string;
}

export interface CloudProjectThread {
  id: string;
  projectId: string;
  title: string;
  updatedAt: string;
}

export interface CloudProject {
  id: string;
  title: string;
  updatedAt: string;
  appKind?: 'web' | 'miniprogram';
  publishedUrl?: string | null;
  workspaceUrl: string;
  threads?: CloudProjectThread[];
}

export interface PendingApproval {
  id: string;
  toolName: string;
  summary: string;
  detail: string;
  resolve: (decision: 'allow' | 'allow_session' | 'deny') => void;
}

export interface InstalledSkill {
  slug: string;
  name: string;
  description: string;
  category: string;
  runtime: string;
  path: string;
  isOfficial: boolean;
  enabled?: boolean;
}

export interface CloudSkillItem {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  runtime: 'local' | 'cloud' | 'any';
  authorName: string;
  isOfficial: boolean;
  installCount: number;
  updatedAt: string;
}

export interface DiscoveredLocalSkill {
  slug: string;
  name: string;
  description: string;
  sourceLabel: string;
  sourcePath: string;
  alreadyInstalled: boolean;
}

export interface McpToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface ExternalCliStatus {
  tool: 'claude' | 'codex';
  label: string;
  installed: boolean;
  binaryPath: string | null;
  configPath: string;
  gatewayConfigured: boolean;
  memoryMcpConfigured: boolean;
}

export interface DirEntry {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
}
