import { create } from 'zustand';
import { openUrl } from '@tauri-apps/plugin-opener';
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from '@tauri-apps/plugin-notification';
import { nativeJson, tauriApi } from '../lib/tauri';
import { memoryMcpClient } from '../lib/mcp-client';
import { OFFICIAL_SKILLS, OFFICIAL_SKILL_SLUGS } from '../lib/official-skills';
import { runAgentTurn } from '../lib/agent-loop';
import {
  DEFAULT_GATEWAY_MODELS,
  type ChatMessage,
  type ChatSession,
  type CloudChatSummary,
  type CloudProject,
  type CloudProjectThread,
  type EngineMode,
  type GatewayModel,
  type InstalledSkill,
  type McpToolDef,
  type NavTab,
  type PendingApproval,
  type PrismAuthSession,
  type ThemeMode,
} from '../types/prism';

export const PRISM_AI_BASE = 'https://www.prism-ai.cn/ai';
export const PRISM_DESKTOP_LLM_BASE = `${PRISM_AI_BASE}/api/ecosystem/desktop-llm`;
export const PRISM_FASTAPI_BASE = 'https://www.prism-ai.cn/fastapi/v1';
export const PRISM_MCP_MEMORY_URL = `${PRISM_AI_BASE}/api/mcp/memory`;

const EMPTY_AUTH: PrismAuthSession = {
  signedIn: false,
  account: null,
  desktopSessionToken: null,
  apiBaseUrl: PRISM_FASTAPI_BASE,
  apiToken: null,
  apiTokenPrefix: null,
  mcpMemoryUrl: PRISM_MCP_MEMORY_URL,
  mcpMemoryToken: null,
  ssoUrls: {
    mallUrl: 'https://www.prism-ai.cn/mall/',
    newsUrl: 'https://www.prism-ai.cn/prism_news/',
    mediaUrl: `${PRISM_AI_BASE}/media`,
    workspaceUrl: `${PRISM_AI_BASE}/workspace`,
  },
  updatedAt: null,
};

interface PersistedState {
  auth: PrismAuthSession;
  theme: ThemeMode;
  workdir: string;
  selectedModel: string;
  customApiBaseUrl: string;
  customApiKey: string;
  disabledSkillSlugs: string[];
  sessions: ChatSession[];
  sessionsByAccount?: Record<string, ChatSession[]>;
  linkedCloudProjects?: Record<string, { projectId: string; title: string }>;
}

export function desktopAuthHeaders(token: string | null | undefined): Record<string, string> {
  if (!token) return {};
  return {
    Authorization: `Bearer ${token}`,
    'X-LC-Desktop-Session': token,
  };
}

interface AppStoreState {
  initialized: boolean;
  nav: NavTab;
  engine: EngineMode;
  theme: ThemeMode;
  rightDrawerOpen: boolean;
  showSettings: boolean;
  showAuthModal: boolean;
  showPushModal: boolean;
  pushTargetProjectId: string | null;

  auth: PrismAuthSession;
  customApiBaseUrl: string;
  customApiKey: string;
  models: GatewayModel[];
  selectedModel: string;

  workdir: string;
  linkedCloudProjects: Record<string, { projectId: string; title: string }>;
  sessions: ChatSession[];
  sessionsByAccount: Record<string, ChatSession[]>;
  activeSessionId: string | null;
  pendingPromptDraft: string;

  // Synced cloud workspace items
  cloudChats: CloudChatSummary[];
  cloudProjects: CloudProject[];
  projectThreads: Record<string, CloudProjectThread[]>;
  loadingThreads: Record<string, boolean>;
  selectedCloudProjectId: string | null;
  selectedCloudThreadId: string | null;
  syncingCloud: boolean;
  loadingCloudChatId: string | null;

  isStreaming: boolean;
  activeStreamId: string | null;
  abortedFlag: boolean;
  pendingApproval: PendingApproval | null;

  installedSkills: InstalledSkill[];
  disabledSkillSlugs: string[];

  mcpConnected: boolean;
  mcpTools: McpToolDef[];
  mcpError: string | null;

  toast: { kind: 'info' | 'success' | 'error'; text: string } | null;

  bootstrap: () => Promise<void>;
  persist: () => void;
  setNav: (nav: NavTab) => void;
  setEngine: (engine: EngineMode) => void;
  setTheme: (theme: ThemeMode) => void;
  setRightDrawerOpen: (open: boolean) => void;
  setShowSettings: (open: boolean) => void;
  setShowAuthModal: (open: boolean) => void;
  setShowPushModal: (open: boolean, targetProjectId?: string | null) => void;
  setSelectedModel: (modelId: string) => void;
  setWorkdir: (dir: string) => void;
  linkWorkdirToCloudProject: (dir: string, projectId: string, title: string) => void;
  setPendingPromptDraft: (text: string) => void;
  setCustomGateway: (baseUrl: string, apiKey: string) => void;
  updateAccountLocal: (patch: Partial<NonNullable<PrismAuthSession['account']>>) => void;
  showToast: (kind: 'info' | 'success' | 'error', text: string) => void;
  clearToast: () => void;

  openBrowserLogin: () => Promise<void>;
  loginWithPassword: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  registerWithEmail: (args: {
    email: string;
    password: string;
    emailCode?: string;
    captchaToken?: string;
    captchaCode?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  redeemTicket: (ticket: string) => Promise<boolean>;
  refreshAuth: () => Promise<void>;
  logout: () => void;
  syncLiveModels: () => Promise<void>;
  connectMemoryMcp: () => Promise<void>;

  // Cloud workspace sync
  syncCloudWorkspace: () => Promise<void>;
  openCloudChat: (cloudId: string) => Promise<void>;
  renameCloudChat: (cloudId: string, title: string) => Promise<void>;
  deleteCloudChat: (cloudId: string) => Promise<void>;
  loadProjectThreads: (projectId: string) => Promise<void>;
  openCloudProject: (projectId: string, threadId?: string) => void;
  addCloudProject: (project: CloudProject) => void;

  reloadInstalledSkills: () => Promise<void>;
  toggleSkillEnabled: (slug: string) => void;

  newSession: () => void;
  selectSession: (id: string) => void;
  renameLocalSession: (id: string, title: string) => void;
  deleteSession: (id: string) => void;
  sendMessage: (prompt: string) => Promise<void>;
  stopStreaming: () => Promise<void>;
  resolveApproval: (decision: 'allow' | 'allow_session' | 'deny') => void;
}

const sessionApprovedShellMap = new Map<string, Set<string>>();

function modelLabelMeta(id: string): GatewayModel {
  const preset = DEFAULT_GATEWAY_MODELS.find((m) => m.id === id);
  if (preset) return preset;
  const group = id.startsWith('claude')
    ? 'Claude'
    : id.startsWith('gpt')
      ? 'OpenAI'
      : id.startsWith('gemini')
        ? 'Gemini'
        : id.startsWith('deepseek')
          ? 'DeepSeek'
          : '其他';
  return { id, label: id, badge: group, group };
}

export const useAppStore = create<AppStoreState>((set, get) => ({
  initialized: false,
  nav: 'workspace',
  engine: 'local',
  theme: 'light',
  rightDrawerOpen: false,
  showSettings: false,
  showAuthModal: false,
  showPushModal: false,
  pushTargetProjectId: null,

  auth: EMPTY_AUTH,
  customApiBaseUrl: '',
  customApiKey: '',
  models: DEFAULT_GATEWAY_MODELS,
  selectedModel: 'claude-sonnet-4-6',

  workdir: '',
  linkedCloudProjects: {},
  sessions: [],
  sessionsByAccount: {},
  activeSessionId: null,
  pendingPromptDraft: '',

  cloudChats: [],
  cloudProjects: [],
  projectThreads: {},
  loadingThreads: {},
  selectedCloudProjectId: null,
  selectedCloudThreadId: null,
  syncingCloud: false,
  loadingCloudChatId: null,

  isStreaming: false,
  activeStreamId: null,
  abortedFlag: false,
  pendingApproval: null,

  installedSkills: [],
  disabledSkillSlugs: [],

  mcpConnected: false,
  mcpTools: [],
  mcpError: null,

  toast: null,

  showToast: (kind, text) => {
    set({ toast: { kind, text } });
    window.setTimeout(() => {
      if (get().toast?.text === text) set({ toast: null });
    }, 4500);
  },
  clearToast: () => set({ toast: null }),

  persist: () => {
    const s = get();
    const localSessions = s.sessions.filter((item) => item.source !== 'cloud').slice(0, 40);
    const nextByAccount = { ...s.sessionsByAccount };
    if (s.auth.signedIn && s.auth.account?.id) {
      nextByAccount[s.auth.account.id] = localSessions;
    }
    const payload: PersistedState = {
      auth: s.auth,
      theme: s.theme,
      workdir: s.workdir,
      selectedModel: s.selectedModel,
      customApiBaseUrl: s.customApiBaseUrl,
      customApiKey: s.customApiKey,
      disabledSkillSlugs: s.disabledSkillSlugs,
      linkedCloudProjects: s.linkedCloudProjects,
      sessions: s.auth.signedIn ? localSessions : [],
      sessionsByAccount: nextByAccount,
    };
    void tauriApi.stateSave(JSON.stringify(payload)).catch(() => {});
  },

  bootstrap: async () => {
    if (get().initialized) return;

    for (const sk of OFFICIAL_SKILLS) {
      await tauriApi.skillsWritePackage(sk.slug, sk.skillMd).catch(() => {});
    }

    const defaultDir = await tauriApi.getDefaultWorkdir().catch(() => '');
    let loaded: Partial<PersistedState> = {};
    try {
      const raw = await tauriApi.stateLoad();
      if (raw) loaded = JSON.parse(raw) as Partial<PersistedState>;
    } catch {
      loaded = {};
    }

    const auth = loaded.auth?.desktopSessionToken
      ? {
          ...EMPTY_AUTH,
          ...loaded.auth,
          signedIn: Boolean(loaded.auth.account && loaded.auth.desktopSessionToken),
        }
      : EMPTY_AUTH;

    // Migrate legacy English default folder name to Chinese "棱创工作区"
    const rawLoadedDir = loaded.workdir || '';
    const resolvedWorkdir =
      !rawLoadedDir || /[/\\]LengchuangWorkspace$/i.test(rawLoadedDir)
        ? defaultDir
        : rawLoadedDir;

    const sessionsByAccount = loaded.sessionsByAccount || {};
    const restoredSessions =
      auth.signedIn && auth.account?.id
        ? (sessionsByAccount[auth.account.id] ?? (Array.isArray(loaded.sessions) ? loaded.sessions : [])).map(
            (item) => ({ ...item, source: item.source || 'local' })
          )
        : [];

    set({
      initialized: true,
      auth,
      theme: loaded.theme || 'light',
      workdir: resolvedWorkdir,
      linkedCloudProjects: auth.signedIn ? loaded.linkedCloudProjects || {} : {},
      selectedModel: loaded.selectedModel || 'claude-sonnet-4-6',
      customApiBaseUrl: loaded.customApiBaseUrl || '',
      customApiKey: loaded.customApiKey || '',
      disabledSkillSlugs: Array.isArray(loaded.disabledSkillSlugs) ? loaded.disabledSkillSlugs : [],
      sessions: restoredSessions,
      sessionsByAccount,
    });

    await get().reloadInstalledSkills();

    if (auth.signedIn) {
      await get().refreshAuth();
      void Promise.all([
        get().syncLiveModels(),
        get().connectMemoryMcp(),
        get().syncCloudWorkspace(),
      ]);
    }

    const pendingUrl = await tauriApi.takePendingDeepLink().catch(() => null);
    if (pendingUrl) {
      try {
        const parsed = new URL(pendingUrl);
        const ticket = parsed.searchParams.get('ticket');
        if (ticket) await get().redeemTicket(ticket);
      } catch {
        // ignore invalid deep link
      }
    }
  },

  setNav: (nav) => set({ nav }),
  setEngine: (engine) => set({ engine }),
  setTheme: (theme) => {
    set({ theme });
    get().persist();
  },
  setRightDrawerOpen: (rightDrawerOpen) => set({ rightDrawerOpen }),
  setShowSettings: (showSettings) => set({ showSettings }),
  setShowAuthModal: (showAuthModal) => set({ showAuthModal }),
  setShowPushModal: (showPushModal, targetProjectId) =>
    set({
      showPushModal,
      pushTargetProjectId: showPushModal ? (targetProjectId ?? null) : null,
    }),
  setSelectedModel: (selectedModel) => {
    set({ selectedModel });
    get().persist();
  },
  setWorkdir: (workdir) => {
    set({ workdir });
    get().persist();
  },
  linkWorkdirToCloudProject: (dir, projectId, title) => {
    set((s) => ({
      workdir: dir,
      linkedCloudProjects: {
        ...s.linkedCloudProjects,
        [dir]: { projectId, title },
      },
    }));
    get().persist();
  },
  setPendingPromptDraft: (pendingPromptDraft) => set({ pendingPromptDraft }),
  setCustomGateway: (customApiBaseUrl, customApiKey) => {
    set({ customApiBaseUrl: customApiBaseUrl.trim(), customApiKey: customApiKey.trim() });
    get().persist();
  },
  updateAccountLocal: (patch) => {
    const cur = get().auth;
    if (!cur.account) return;
    set({
      auth: {
        ...cur,
        account: { ...cur.account, ...patch },
      },
    });
    get().persist();
  },

  openBrowserLogin: async () => {
    await openUrl(`${PRISM_AI_BASE}/desktop-auth`);
  },

  loginWithPassword: async (email: string, password: string) => {
    try {
      const { nativeHttp } = await import('../lib/tauri');
      const res = await nativeHttp({
        method: 'POST',
        url: `${PRISM_AI_BASE}/api/auth/login`,
        body: { email, password },
      });
      if (!res.ok) {
        let msg = `登录失败 (HTTP ${res.status})`;
        try {
          const parsed = JSON.parse(res.body) as { error?: string };
          if (parsed.error) msg = parsed.error;
        } catch {
          // ignore
        }
        return { ok: false, error: msg };
      }
      const rawCookie = res.headers['set-cookie'] || '';
      const cookieMatch = rawCookie.match(/(?:__Host-)?lengchuang=([a-f0-9]{64})/i);
      if (!cookieMatch) {
        return { ok: false, error: '服务端未返回会话凭证，请改用浏览器一键授权登录' };
      }
      const cookiePair = cookieMatch[0];
      const issued = await nativeJson<{ ticket?: string }>({
        method: 'POST',
        url: `${PRISM_AI_BASE}/api/ecosystem/desktop-auth`,
        headers: { Cookie: cookiePair },
        body: { action: 'issue' },
      });
      if (!issued.ticket) {
        return { ok: false, error: '签发桌面端授权票据失败' };
      }
      const ok = await get().redeemTicket(issued.ticket);
      return ok ? { ok: true } : { ok: false, error: '兑换登录凭证失败' };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : '网络异常，请重试' };
    }
  },

  registerWithEmail: async (args) => {
    try {
      const { nativeHttp } = await import('../lib/tauri');
      const res = await nativeHttp({
        method: 'POST',
        url: `${PRISM_AI_BASE}/api/auth/register`,
        body: args,
      });
      if (!res.ok) {
        let msg = `注册失败 (HTTP ${res.status})`;
        try {
          const parsed = JSON.parse(res.body) as { error?: string };
          if (parsed.error) msg = parsed.error;
        } catch {
          // ignore
        }
        return { ok: false, error: msg };
      }
      const rawCookie = res.headers['set-cookie'] || '';
      const cookieMatch = rawCookie.match(/(?:__Host-)?lengchuang=([a-f0-9]{64})/i);
      if (!cookieMatch) {
        return { ok: false, error: '注册成功但未返回会话凭证，请直接用该账号密码登录' };
      }
      const issued = await nativeJson<{ ticket?: string }>({
        method: 'POST',
        url: `${PRISM_AI_BASE}/api/ecosystem/desktop-auth`,
        headers: { Cookie: cookieMatch[0] },
        body: { action: 'issue' },
      });
      if (!issued.ticket) {
        return { ok: false, error: '注册成功，请点击登录完成同步' };
      }
      const ok = await get().redeemTicket(issued.ticket);
      return ok ? { ok: true } : { ok: false, error: '兑换登录凭证失败' };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : '网络异常，请重试' };
    }
  },

  redeemTicket: async (ticket: string) => {
    const clean = ticket.trim();
    if (!clean) return false;
    try {
      const data = await nativeJson<{
        account: PrismAuthSession['account'];
        desktopSessionToken: string;
        apiGateway: {
          baseUrl: string;
          tokenPrefix: string | null;
          tokenValue: string | null;
        };
        mcpMemory: {
          url: string;
          token: string | null;
        };
        ssoUrls: PrismAuthSession['ssoUrls'];
      }>({
        method: 'POST',
        url: `${PRISM_AI_BASE}/api/ecosystem/desktop-auth`,
        body: { ticket: clean },
      });

      const nextAuth: PrismAuthSession = {
        signedIn: true,
        account: data.account,
        desktopSessionToken: data.desktopSessionToken,
        apiBaseUrl: data.apiGateway?.baseUrl || PRISM_FASTAPI_BASE,
        apiToken:
          data.apiGateway?.tokenValue && !data.apiGateway.tokenValue.includes('*')
            ? data.apiGateway.tokenValue
            : null,
        apiTokenPrefix: data.apiGateway?.tokenPrefix ?? null,
        mcpMemoryUrl: data.mcpMemory?.url || PRISM_MCP_MEMORY_URL,
        mcpMemoryToken: data.mcpMemory?.token ?? null,
        ssoUrls: data.ssoUrls || EMPTY_AUTH.ssoUrls,
        updatedAt: Date.now(),
      };

      const restoredForAccount =
        data.account?.id && get().sessionsByAccount[data.account.id]
          ? get().sessionsByAccount[data.account.id]
          : [];

      set({
        auth: nextAuth,
        showAuthModal: false,
        sessions: restoredForAccount,
        activeSessionId: null,
      });
      get().persist();
      get().showToast(
        'success',
        `欢迎回来，${data.account?.displayName || '开发者'}！正在同步云端对话、项目与 3 折通道…`
      );
      await Promise.all([
        get().syncLiveModels(),
        get().connectMemoryMcp(),
        get().syncCloudWorkspace(),
      ]);
      return true;
    } catch (err) {
      get().showToast('error', err instanceof Error ? err.message : '登录票据兑换失败');
      return false;
    }
  },

  refreshAuth: async () => {
    const cur = get().auth;
    if (!cur.desktopSessionToken) return;
    try {
      const data = await nativeJson<{
        account: PrismAuthSession['account'];
        apiGateway: {
          baseUrl: string;
          tokenPrefix: string | null;
          tokenValue: string | null;
        };
        ssoUrls: PrismAuthSession['ssoUrls'];
      }>({
        method: 'POST',
        url: `${PRISM_AI_BASE}/api/ecosystem/desktop-auth`,
        headers: desktopAuthHeaders(cur.desktopSessionToken),
        body: { action: 'refresh' },
      });

      const nextToken =
        data.apiGateway?.tokenValue && !data.apiGateway.tokenValue.includes('*')
          ? data.apiGateway.tokenValue
          : cur.apiToken;

      set({
        auth: {
          ...cur,
          signedIn: true,
          account: data.account,
          apiBaseUrl: data.apiGateway?.baseUrl || cur.apiBaseUrl,
          apiToken: nextToken,
          apiTokenPrefix: data.apiGateway?.tokenPrefix ?? cur.apiTokenPrefix,
          ssoUrls: data.ssoUrls || cur.ssoUrls,
          updatedAt: Date.now(),
        },
      });
      get().persist();
    } catch {
      // Keep cached session if offline
    }
  },

  logout: () => {
    memoryMcpClient.disconnect();
    set((s) => {
      const nextByAccount = { ...s.sessionsByAccount };
      if (s.auth.account?.id) {
        nextByAccount[s.auth.account.id] = s.sessions.filter((item) => item.source !== 'cloud').slice(0, 40);
      }
      return {
        auth: EMPTY_AUTH,
        mcpConnected: false,
        mcpTools: [],
        mcpError: null,
        cloudChats: [],
        cloudProjects: [],
        projectThreads: {},
        selectedCloudProjectId: null,
        selectedCloudThreadId: null,
        linkedCloudProjects: {},
        sessions: [],
        sessionsByAccount: nextByAccount,
        activeSessionId: null,
        nav: 'workspace',
        engine: 'local',
      };
    });
    get().persist();
    get().showToast('info', '已退出棱创 AI 账号');
  },

  syncLiveModels: async () => {
    const s = get();
    const useCustom = Boolean(s.customApiKey);
    if (useCustom) {
      const baseUrl = (s.customApiBaseUrl || PRISM_FASTAPI_BASE).replace(/\/+$/, '');
      try {
        const res = await nativeJson<{ data?: Array<{ id: string }> }>({
          method: 'GET',
          url: `${baseUrl}/models`,
          headers: { Authorization: `Bearer ${s.customApiKey}` },
          timeoutMs: 10_000,
        });
        const ids = (res.data || []).map((m) => m.id).filter(Boolean);
        if (ids.length === 0) return;
        const merged: GatewayModel[] = ids.map(modelLabelMeta);
        const nextSelected = ids.includes(s.selectedModel) ? s.selectedModel : merged[0].id;
        set({ models: merged, selectedModel: nextSelected });
      } catch {
        // Keep current models
      }
      return;
    }

    // Default: sync live Cool Admin 8 unified credits model catalog from main site
    try {
      const res = await nativeJson<{
        defaultModel?: string;
        data?: Array<{
          id: string;
          label?: string;
          badge?: string;
          group?: string;
        }>;
      }>({
        method: 'GET',
        url: `${PRISM_DESKTOP_LLM_BASE}/models`,
        headers: desktopAuthHeaders(s.auth.desktopSessionToken),
        timeoutMs: 10_000,
      });
      const items = (res.data || []).filter((m) => Boolean(m.id));
      if (items.length === 0) return;
      const merged: GatewayModel[] = items.map((m) => ({
        id: m.id,
        label: m.label || m.id,
        badge: m.badge || m.group || '平台模型',
        group: m.group || '平台',
      }));
      const curExists = merged.some((m) => m.id === s.selectedModel);
      const nextSelected = curExists
        ? s.selectedModel
        : res.defaultModel && merged.some((m) => m.id === res.defaultModel)
          ? res.defaultModel
          : merged[0].id;
      set({ models: merged, selectedModel: nextSelected });
    } catch {
      // Keep cached models
    }
  },

  connectMemoryMcp: async () => {
    const { mcpMemoryUrl, mcpMemoryToken } = get().auth;
    if (!mcpMemoryUrl || !mcpMemoryToken) {
      set({ mcpConnected: false, mcpTools: [], mcpError: null });
      return;
    }
    try {
      const tools = await memoryMcpClient.connect(mcpMemoryUrl, mcpMemoryToken);
      set({ mcpConnected: true, mcpTools: tools, mcpError: null });
    } catch (err) {
      set({
        mcpConnected: false,
        mcpTools: [],
        mcpError: err instanceof Error ? err.message : '共享记忆 MCP 连接失败',
      });
    }
  },

  syncCloudWorkspace: async () => {
    const token = get().auth.desktopSessionToken;
    if (!token) return;
    set({ syncingCloud: true });
    const headers = desktopAuthHeaders(token);
    try {
      const [chatsRes, projectsRes] = await Promise.allSettled([
        nativeJson<{ sessions?: CloudChatSummary[] }>({
          method: 'GET',
          url: `${PRISM_AI_BASE}/api/chat/sessions`,
          headers,
          timeoutMs: 15_000,
        }),
        nativeJson<{
          projects?: Array<{
            id: string;
            title?: string;
            updatedAt?: string;
            updated_at?: string;
            appKind?: 'web' | 'miniprogram';
            published?: boolean;
            threads?: CloudProjectThread[];
          }>;
        }>({
          method: 'GET',
          url: `${PRISM_AI_BASE}/api/projects`,
          headers,
          timeoutMs: 15_000,
        }),
      ]);

      const nextChats =
        chatsRes.status === 'fulfilled' && Array.isArray(chatsRes.value.sessions)
          ? chatsRes.value.sessions
          : get().cloudChats;

      let nextProjects = get().cloudProjects;
      const nextThreads = { ...get().projectThreads };
      if (projectsRes.status === 'fulfilled' && Array.isArray(projectsRes.value.projects)) {
        nextProjects = projectsRes.value.projects.map((p) => {
          if (Array.isArray(p.threads) && p.threads.length > 0) {
            nextThreads[p.id] = p.threads;
          }
          return {
            id: p.id,
            title: p.title || '未命名项目',
            updatedAt: p.updatedAt || p.updated_at || '',
            appKind: p.appKind,
            publishedUrl: p.published ? `${PRISM_AI_BASE}/p/${encodeURIComponent(p.id)}` : null,
            workspaceUrl: `${PRISM_AI_BASE}/workspace/${encodeURIComponent(p.id)}`,
            threads: p.threads,
          };
        });
      }

      const curSelectedProject = get().selectedCloudProjectId;
      const validSelected =
        curSelectedProject && nextProjects.some((p) => p.id === curSelectedProject)
          ? curSelectedProject
          : nextProjects[0]?.id ?? null;

      set({
        cloudChats: nextChats,
        cloudProjects: nextProjects,
        projectThreads: nextThreads,
        selectedCloudProjectId: validSelected,
      });
    } finally {
      set({ syncingCloud: false });
    }
  },

  openCloudChat: async (cloudId: string) => {
    const token = get().auth.desktopSessionToken;
    if (!token) return;
    const localSessionId = `cloud_${cloudId}`;
    set({ loadingCloudChatId: cloudId, nav: 'workspace', engine: 'local' });
    try {
      const data = await nativeJson<{
        session: CloudChatSummary;
        messages: Array<{
          id: string;
          role: 'user' | 'assistant';
          content: string;
          reasoning?: string | null;
          model?: string | null;
          createdAt: string;
        }>;
      }>({
        method: 'GET',
        url: `${PRISM_AI_BASE}/api/chat/sessions/${encodeURIComponent(cloudId)}`,
        headers: desktopAuthHeaders(token),
      });

      const hydratedMessages: ChatMessage[] = (data.messages || []).map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        reasoning: m.reasoning ?? null,
        model: m.model ?? undefined,
        createdAt: Date.parse(m.createdAt) || Date.now(),
      }));

      const hydratedSession: ChatSession = {
        id: localSessionId,
        title: data.session.title || '云端对话',
        workdir: get().workdir,
        model: get().selectedModel,
        source: 'cloud',
        cloudSessionId: cloudId,
        messages: hydratedMessages,
        createdAt: Date.parse(data.session.createdAt) || Date.now(),
        updatedAt: Date.parse(data.session.updatedAt) || Date.now(),
      };

      set((s) => ({
        sessions: [
          hydratedSession,
          ...s.sessions.filter((item) => item.id !== localSessionId),
        ],
        activeSessionId: localSessionId,
        nav: 'workspace',
        engine: 'local',
      }));
    } catch (err) {
      get().showToast('error', err instanceof Error ? err.message : '加载云端对话记录失败');
    } finally {
      set({ loadingCloudChatId: null });
    }
  },

  renameCloudChat: async (cloudId: string, title: string) => {
    const token = get().auth.desktopSessionToken;
    const clean = title.trim();
    if (!token || !clean) return;
    try {
      await nativeJson<{ ok: boolean }>({
        method: 'PATCH',
        url: `${PRISM_AI_BASE}/api/chat/sessions/${encodeURIComponent(cloudId)}`,
        headers: desktopAuthHeaders(token),
        body: { title: clean },
      });
      set((s) => ({
        cloudChats: s.cloudChats.map((c) => (c.id === cloudId ? { ...c, title: clean } : c)),
        sessions: s.sessions.map((item) =>
          item.cloudSessionId === cloudId ? { ...item, title: clean } : item
        ),
      }));
    } catch (err) {
      get().showToast('error', err instanceof Error ? err.message : '重命名云端对话失败');
    }
  },

  deleteCloudChat: async (cloudId: string) => {
    const token = get().auth.desktopSessionToken;
    if (!token) return;
    try {
      await nativeJson<{ ok: boolean }>({
        method: 'DELETE',
        url: `${PRISM_AI_BASE}/api/chat/sessions/${encodeURIComponent(cloudId)}`,
        headers: desktopAuthHeaders(token),
      });
      const localId = `cloud_${cloudId}`;
      set((s) => ({
        cloudChats: s.cloudChats.filter((c) => c.id !== cloudId),
        sessions: s.sessions.filter((item) => item.id !== localId),
        activeSessionId: s.activeSessionId === localId ? null : s.activeSessionId,
      }));
      get().showToast('info', '已删除云端对话');
    } catch (err) {
      get().showToast('error', err instanceof Error ? err.message : '删除云端对话失败');
    }
  },

  loadProjectThreads: async (projectId: string) => {
    const token = get().auth.desktopSessionToken;
    if (!token || get().loadingThreads[projectId]) return;
    set((s) => ({ loadingThreads: { ...s.loadingThreads, [projectId]: true } }));
    try {
      const data = await nativeJson<{ threads?: CloudProjectThread[] }>({
        method: 'GET',
        url: `${PRISM_AI_BASE}/api/projects/${encodeURIComponent(projectId)}/threads`,
        headers: desktopAuthHeaders(token),
      });
      if (Array.isArray(data.threads)) {
        set((s) => ({
          projectThreads: { ...s.projectThreads, [projectId]: data.threads! },
        }));
      }
    } catch {
      // ignore
    } finally {
      set((s) => ({ loadingThreads: { ...s.loadingThreads, [projectId]: false } }));
    }
  },

  openCloudProject: (projectId: string, threadId?: string) => {
    set({
      selectedCloudProjectId: projectId,
      selectedCloudThreadId: threadId ?? null,
      nav: 'workspace',
      engine: 'cloud',
    });
  },

  addCloudProject: (project: CloudProject) => {
    set((s) => ({
      cloudProjects: [project, ...s.cloudProjects.filter((p) => p.id !== project.id)],
      selectedCloudProjectId: project.id,
      selectedCloudThreadId: null,
    }));
  },

  reloadInstalledSkills: async () => {
    try {
      const list = await tauriApi.skillsListInstalled(OFFICIAL_SKILL_SLUGS);
      const disabled = new Set(get().disabledSkillSlugs);
      set({
        installedSkills: list.map((s) => ({ ...s, enabled: !disabled.has(s.slug) })),
      });
    } catch {
      // ignore
    }
  },

  toggleSkillEnabled: (slug) => {
    const cur = new Set(get().disabledSkillSlugs);
    if (cur.has(slug)) cur.delete(slug);
    else cur.add(slug);
    const nextDisabled = Array.from(cur);
    set({
      disabledSkillSlugs: nextDisabled,
      installedSkills: get().installedSkills.map((s) => ({
        ...s,
        enabled: !cur.has(s.slug),
      })),
    });
    get().persist();
  },

  newSession: () => {
    set({ activeSessionId: null, nav: 'workspace', engine: 'local' });
  },

  selectSession: (id) => {
    set({ activeSessionId: id, nav: 'workspace', engine: 'local' });
  },

  renameLocalSession: (id, title) => {
    const clean = title.trim();
    if (!clean) return;
    set((s) => ({
      sessions: s.sessions.map((item) => (item.id === id ? { ...item, title: clean } : item)),
    }));
    get().persist();
  },

  deleteSession: (id) => {
    const next = get().sessions.filter((s) => s.id !== id);
    set({
      sessions: next,
      activeSessionId: get().activeSessionId === id ? null : get().activeSessionId,
    });
    get().persist();
  },

  resolveApproval: (decision) => {
    const pending = get().pendingApproval;
    if (pending) {
      set({ pendingApproval: null });
      pending.resolve(decision);
    }
  },

  stopStreaming: async () => {
    set({ abortedFlag: true });
    const streamId = get().activeStreamId;
    if (streamId) {
      await tauriApi.chatStreamAbort(streamId).catch(() => {});
    }
    const pending = get().pendingApproval;
    if (pending) {
      set({ pendingApproval: null });
      pending.resolve('deny');
    }
    set({ isStreaming: false, activeStreamId: null });
  },

  sendMessage: async (rawPrompt: string) => {
    const prompt = rawPrompt.trim();
    if (!prompt || get().isStreaming) return;

    const s = get();
    const useCustom = Boolean(s.customApiKey);
    const apiKey = useCustom ? s.customApiKey : s.auth.desktopSessionToken;
    const baseUrl = useCustom
      ? s.customApiBaseUrl || PRISM_FASTAPI_BASE
      : PRISM_DESKTOP_LLM_BASE;
    if (!apiKey) {
      set({ showAuthModal: true });
      get().showToast('error', '请先登录棱创 AI 账号（直接复用主站积分钱包），或在设置中配置自定义 Key。');
      return;
    }

    let sessionId = s.activeSessionId;
    let sessions = [...s.sessions];

    if (!sessionId) {
      sessionId = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const newSess: ChatSession = {
        id: sessionId,
        title: prompt.replace(/^\/[a-z0-9_-]+\s*/i, '').slice(0, 28) || '新任务',
        workdir: s.workdir,
        model: s.selectedModel,
        source: 'local',
        messages: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      sessions = [newSess, ...sessions];
    }

    const userMsg: ChatMessage = {
      id: `m_u_${Date.now()}`,
      role: 'user',
      content: prompt,
      createdAt: Date.now(),
    };
    const assistantMsgId = `m_a_${Date.now() + 1}`;
    const assistantMsg: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      toolTraces: [],
      model: s.selectedModel,
      createdAt: Date.now(),
    };

    const currentSess = sessions.find((item) => item.id === sessionId)!;
    const history = currentSess.messages.map((m) => ({ role: m.role, content: m.content }));

    sessions = sessions.map((item) =>
      item.id === sessionId
        ? {
            ...item,
            model: s.selectedModel,
            updatedAt: Date.now(),
            messages: [...item.messages, userMsg, assistantMsg],
          }
        : item
    );

    set({
      sessions,
      activeSessionId: sessionId,
      isStreaming: true,
      abortedFlag: false,
      pendingPromptDraft: '',
    });

    if (!sessionApprovedShellMap.has(sessionId)) {
      sessionApprovedShellMap.set(sessionId, new Set());
    }

    const updateAssistant = (patch: Partial<ChatMessage>) => {
      set((state) => ({
        sessions: state.sessions.map((sess) =>
          sess.id === sessionId
            ? {
                ...sess,
                updatedAt: Date.now(),
                messages: sess.messages.map((m) =>
                  m.id === assistantMsgId ? { ...m, ...patch } : m
                ),
              }
            : sess
        ),
      }));
    };

    try {
      const enabledSkills = get().installedSkills.filter((sk) => sk.enabled !== false);
      const res = await runAgentTurn({
        baseUrl,
        apiKey,
        model: s.selectedModel,
        workdir: currentSess.workdir || s.workdir,
        history,
        userPrompt: prompt,
        enabledSkills,
        sessionAutoApprovedShell: sessionApprovedShellMap.get(sessionId)!,
        requestApproval: (info) =>
          new Promise((resolve) => {
            set({ pendingApproval: { ...info, resolve } });
          }),
        onStreamId: (streamId) => set({ activeStreamId: streamId }),
        isAborted: () => get().abortedFlag,
        onUpdate: (content, toolTraces) => updateAssistant({ content, toolTraces }),
      });

      updateAssistant({
        content: res.content || (res.toolTraces.length > 0 ? '操作已完成。' : ''),
        toolTraces: res.toolTraces,
      });

      if (document.hidden) {
        let granted = await isPermissionGranted().catch(() => false);
        if (!granted) {
          granted = (await requestPermission().catch(() => 'denied')) === 'granted';
        }
        if (granted) {
          sendNotification({
            title: '棱创 AI 任务已完成',
            body: `「${currentSess.title}」已生成结果，点击查看。`,
          });
        }
      }
    } catch (err) {
      updateAssistant({
        error: err instanceof Error ? err.message : '模型调用失败，请稍后重试。',
      });
    } finally {
      set({ isStreaming: false, activeStreamId: null, pendingApproval: null });
      get().persist();
      if (!useCustom && get().auth.signedIn) {
        void get().refreshAuth();
      }
    }
  },
}));
