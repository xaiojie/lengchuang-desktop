import { useState } from 'react';
import { openUrl } from '@tauri-apps/plugin-opener';
import {
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Cloud,
  CloudUpload,
  Folder,
  FolderOpen,
  Laptop,
  Loader2,
  LogIn,
  MessageCircle,
  MessageSquare,
  Moon,
  Newspaper,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Settings,
  ShoppingBag,
  Sun,
  Trash2,
  Wallet,
} from 'lucide-react';
import { PRISM_AI_BASE, useAppStore } from '../store/app-store';
import type { NavTab } from '../types/prism';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof MessageSquare }> = [
  { id: 'workspace', label: '智能工作区', icon: MessageSquare },
  { id: 'skills', label: '技能 & MCP', icon: Package },
  { id: 'mall', label: '棱创商城比价', icon: ShoppingBag },
  { id: 'news', label: '棱视资讯', icon: Newspaper },
  { id: 'studio', label: 'AI 工坊 & CLI', icon: Clapperboard },
];

const TIER_SHORT: Record<string, string> = {
  free: '体验版',
  starter: '启航版',
  pro: 'Pro',
  max: 'Max',
  team: '团队版',
  enterprise: '企业版',
};

function resolveAvatarUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  return `${PRISM_AI_BASE}${raw.startsWith('/') ? '' : '/'}${raw}`;
}

export function Sidebar() {
  const nav = useAppStore((s) => s.nav);
  const engine = useAppStore((s) => s.engine);
  const setNav = useAppStore((s) => s.setNav);
  const auth = useAppStore((s) => s.auth);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);

  const sessions = useAppStore((s) => s.sessions);
  const activeSessionId = useAppStore((s) => s.activeSessionId);
  const cloudChats = useAppStore((s) => s.cloudChats);
  const cloudProjects = useAppStore((s) => s.cloudProjects);
  const projectThreads = useAppStore((s) => s.projectThreads);
  const loadingThreads = useAppStore((s) => s.loadingThreads);
  const selectedCloudProjectId = useAppStore((s) => s.selectedCloudProjectId);
  const selectedCloudThreadId = useAppStore((s) => s.selectedCloudThreadId);
  const syncingCloud = useAppStore((s) => s.syncingCloud);
  const loadingCloudChatId = useAppStore((s) => s.loadingCloudChatId);

  const newSession = useAppStore((s) => s.newSession);
  const selectSession = useAppStore((s) => s.selectSession);
  const renameLocalSession = useAppStore((s) => s.renameLocalSession);
  const deleteSession = useAppStore((s) => s.deleteSession);
  const openCloudChat = useAppStore((s) => s.openCloudChat);
  const renameCloudChat = useAppStore((s) => s.renameCloudChat);
  const deleteCloudChat = useAppStore((s) => s.deleteCloudChat);
  const loadProjectThreads = useAppStore((s) => s.loadProjectThreads);
  const openCloudProject = useAppStore((s) => s.openCloudProject);
  const setShowPushModal = useAppStore((s) => s.setShowPushModal);

  const setShowAuthModal = useAppStore((s) => s.setShowAuthModal);
  const refreshAuth = useAppStore((s) => s.refreshAuth);
  const syncLiveModels = useAppStore((s) => s.syncLiveModels);
  const connectMemoryMcp = useAppStore((s) => s.connectMemoryMcp);
  const syncCloudWorkspace = useAppStore((s) => s.syncCloudWorkspace);
  const setShowSettings = useAppStore((s) => s.setShowSettings);

  const [chatsOpen, setChatsOpen] = useState(true);
  const [projectsOpen, setProjectsOpen] = useState(true);
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>({});
  const [renaming, setRenaming] = useState<{ kind: 'local' | 'cloud'; id: string; value: string } | null>(null);

  const localOnlySessions = sessions.filter((s) => s.source !== 'cloud');
  const totalChatsCount = localOnlySessions.length + cloudChats.length;

  const toggleProjectExpand = (projectId: string) => {
    const next = !expandedProjects[projectId];
    setExpandedProjects((prev) => ({ ...prev, [projectId]: next }));
    if (next && !projectThreads[projectId]) {
      void loadProjectThreads(projectId);
    }
  };

  const commitRename = async () => {
    if (!renaming) return;
    const val = renaming.value.trim();
    const target = renaming;
    setRenaming(null);
    if (!val) return;
    if (target.kind === 'cloud') {
      await renameCloudChat(target.id, val);
    } else {
      renameLocalSession(target.id, val);
    }
  };

  const handleSyncAll = () => {
    void refreshAuth().then(() => {
      void Promise.all([syncLiveModels(), connectMemoryMcp(), syncCloudWorkspace()]);
    });
  };

  const avatarSrc = resolveAvatarUrl(auth.account?.avatarUrl);
  const displayName = auth.account?.displayName || auth.account?.email?.split('@')[0] || '访客';

  return (
    <aside className="lc-sidebar" aria-label="侧边导航">
      <div className="lc-drag-bar" data-tauri-drag-region />

      {/* Brand */}
      <div className="lc-brand-row">
        <img src="/logo.png" alt="棱创 AI" className="lc-brand-logo" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="lc-brand-title">棱创 AI</div>
          <div className="lc-brand-sub">本机直操 · 云沙箱</div>
        </div>
        {auth.signedIn && (
          <button
            type="button"
            className="lc-icon-btn"
            title="同步云端对话、项目与积分"
            aria-label="同步云端工作台"
            onClick={handleSyncAll}
          >
            <RefreshCw size={13} className={syncingCloud ? 'spin' : undefined} aria-hidden="true" />
          </button>
        )}
      </div>

      <button type="button" className="lc-new-btn" onClick={newSession}>
        <Plus size={15} aria-hidden="true" />
        新建智能任务
      </button>

      {/* Primary Nav */}
      <nav className="lc-nav" aria-label="生态功能">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className="lc-nav-item"
              data-active={nav === item.id ? 'true' : 'false'}
              onClick={() => setNav(item.id)}
            >
              <Icon size={15} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Scrollable Synced History: Recent Chats + Cloud Projects */}
      <div className="lc-sessions">
        {/* Group 1: Recent Chats (Local + Synced Cloud) */}
        <div className="lc-tree-group">
          <div className="lc-tree-head">
            <button
              type="button"
              className="lc-tree-toggle"
              aria-expanded={chatsOpen}
              onClick={() => setChatsOpen((v) => !v)}
            >
              {chatsOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              <span>最近对话</span>
              <span className="lc-tree-count">{totalChatsCount}</span>
            </button>
            <button
              type="button"
              className="lc-icon-btn"
              style={{ width: 22, height: 22 }}
              title="新建对话"
              aria-label="新建对话"
              onClick={newSession}
            >
              <Plus size={12} />
            </button>
          </div>

          {chatsOpen && (
            <div className="lc-tree-list">
              {totalChatsCount === 0 ? (
                <div className="lc-tree-empty">
                  {auth.signedIn ? '暂无对话记录' : '登录后自动同步网页版对话'}
                </div>
              ) : (
                <>
                  {/* Local Desktop Tasks */}
                  {localOnlySessions.map((sess) => {
                    const isActive = nav === 'workspace' && engine === 'local' && activeSessionId === sess.id;
                    const isEditing = renaming?.kind === 'local' && renaming.id === sess.id;
                    return (
                      <div key={sess.id} className="lc-session-row" data-active={isActive ? 'true' : 'false'}>
                        {isEditing ? (
                          <input
                            className="lc-input"
                            style={{ minBlockSize: 26, padding: '2px 6px', fontSize: 12 }}
                            autoFocus
                            value={renaming.value}
                            onChange={(e) => setRenaming({ ...renaming, value: e.target.value })}
                            onBlur={() => void commitRename()}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void commitRename();
                              if (e.key === 'Escape') setRenaming(null);
                            }}
                          />
                        ) : (
                          <>
                            <button
                              type="button"
                              className="lc-session-btn"
                              title={`[本机] ${sess.title}`}
                              onClick={() => selectSession(sess.id)}
                            >
                              <Laptop size={12} style={{ color: 'var(--muted)', flexShrink: 0 }} />
                              <span className="lc-ellipsis">{sess.title}</span>
                            </button>
                            <div className="lc-row-ops">
                              <button
                                type="button"
                                className="lc-icon-btn"
                                style={{ width: 22, height: 22 }}
                                title="重命名"
                                onClick={() => setRenaming({ kind: 'local', id: sess.id, value: sess.title })}
                              >
                                <Pencil size={11} />
                              </button>
                              <button
                                type="button"
                                className="lc-icon-btn"
                                style={{ width: 22, height: 22 }}
                                title="删除"
                                onClick={() => deleteSession(sess.id)}
                              >
                                <Trash2 size={11} />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}

                  {/* Synced Cloud Chats */}
                  {cloudChats.map((chat) => {
                    const isActive =
                      nav === 'workspace' && engine === 'local' && activeSessionId === `cloud_${chat.id}`;
                    const isEditing = renaming?.kind === 'cloud' && renaming.id === chat.id;
                    const isLoadingThis = loadingCloudChatId === chat.id;
                    return (
                      <div key={chat.id} className="lc-session-row" data-active={isActive ? 'true' : 'false'}>
                        {isEditing ? (
                          <input
                            className="lc-input"
                            style={{ minBlockSize: 26, padding: '2px 6px', fontSize: 12 }}
                            autoFocus
                            value={renaming.value}
                            onChange={(e) => setRenaming({ ...renaming, value: e.target.value })}
                            onBlur={() => void commitRename()}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void commitRename();
                              if (e.key === 'Escape') setRenaming(null);
                            }}
                          />
                        ) : (
                          <>
                            <button
                              type="button"
                              className="lc-session-btn"
                              title={`[云端同步] ${chat.title}`}
                              onClick={() => void openCloudChat(chat.id)}
                            >
                              {isLoadingThis ? (
                                <Loader2 size={12} className="spin" style={{ color: 'var(--action)', flexShrink: 0 }} />
                              ) : (
                                <Cloud size={12} style={{ color: 'var(--action)', flexShrink: 0 }} />
                              )}
                              <span className="lc-ellipsis">{chat.title}</span>
                            </button>
                            <div className="lc-row-ops">
                              <button
                                type="button"
                                className="lc-icon-btn"
                                style={{ width: 22, height: 22 }}
                                title="重命名云端对话"
                                onClick={() => setRenaming({ kind: 'cloud', id: chat.id, value: chat.title })}
                              >
                                <Pencil size={11} />
                              </button>
                              <button
                                type="button"
                                className="lc-icon-btn"
                                style={{ width: 22, height: 22 }}
                                title="删除云端对话"
                                onClick={() => void deleteCloudChat(chat.id)}
                              >
                                <Trash2 size={11} />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          )}
        </div>

        {/* Group 2: Synced Cloud Projects */}
        <div className="lc-tree-group" style={{ marginTop: 10 }}>
          <div className="lc-tree-head">
            <button
              type="button"
              className="lc-tree-toggle"
              aria-expanded={projectsOpen}
              onClick={() => setProjectsOpen((v) => !v)}
            >
              {projectsOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              <span>最近项目</span>
              <span className="lc-tree-count">{cloudProjects.length}</span>
            </button>
            <button
              type="button"
              className="lc-icon-btn"
              style={{ width: 22, height: 22 }}
              title="打开棱创云沙箱新建项目"
              aria-label="打开云沙箱"
              onClick={() => {
                setNav('workspace');
                useAppStore.getState().setEngine('cloud');
              }}
            >
              <Plus size={12} />
            </button>
          </div>

          {projectsOpen && (
            <div className="lc-tree-list">
              {cloudProjects.length === 0 ? (
                <div className="lc-tree-empty">
                  {auth.signedIn ? '暂无云端项目' : '登录后自动同步云端项目'}
                </div>
              ) : (
                cloudProjects.map((proj) => {
                  const isExpanded = Boolean(expandedProjects[proj.id]);
                  const isActiveProj =
                    nav === 'workspace' && engine === 'cloud' && selectedCloudProjectId === proj.id;
                  const threads = projectThreads[proj.id] || proj.threads || [];
                  return (
                    <div key={proj.id}>
                      <div className="lc-session-row" data-active={isActiveProj && !selectedCloudThreadId ? 'true' : 'false'}>
                        <button
                          type="button"
                          className="lc-icon-btn"
                          style={{ width: 20, height: 22, flexShrink: 0 }}
                          aria-label={isExpanded ? '收起项目对话' : '展开项目对话'}
                          onClick={() => toggleProjectExpand(proj.id)}
                        >
                          {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                        </button>
                        <button
                          type="button"
                          className="lc-session-btn"
                          style={{ paddingLeft: 2 }}
                          title={proj.title}
                          onClick={() => openCloudProject(proj.id)}
                        >
                          {isExpanded ? (
                            <FolderOpen size={13} style={{ color: 'var(--action)', flexShrink: 0 }} />
                          ) : (
                            <Folder size={13} style={{ color: 'var(--muted)', flexShrink: 0 }} />
                          )}
                          <span className="lc-ellipsis">{proj.title}</span>
                        </button>
                        <div className="lc-row-ops">
                          <button
                            type="button"
                            className="lc-icon-btn"
                            style={{ width: 22, height: 22 }}
                            title="推送本地文件夹到此云项目"
                            onClick={() => setShowPushModal(true, proj.id)}
                          >
                            <CloudUpload size={11} />
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="lc-subthreads">
                          {loadingThreads[proj.id] && threads.length === 0 ? (
                            <div className="lc-tree-empty" style={{ paddingLeft: 6 }}>
                              加载线程中…
                            </div>
                          ) : threads.length === 0 ? (
                            <button
                              type="button"
                              className="lc-subthread-btn"
                              onClick={() => openCloudProject(proj.id)}
                            >
                              <MessageCircle size={11} />
                              <span className="lc-ellipsis">默认对话</span>
                            </button>
                          ) : (
                            threads.map((th) => (
                              <button
                                key={th.id}
                                type="button"
                                className="lc-subthread-btn"
                                data-active={
                                  isActiveProj && selectedCloudThreadId === th.id ? 'true' : 'false'
                                }
                                title={th.title}
                                onClick={() => openCloudProject(proj.id, th.id)}
                              >
                                <MessageCircle size={11} style={{ flexShrink: 0 }} />
                                <span className="lc-ellipsis">{th.title || '默认对话'}</span>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>

      {/* Footer aligned with Web Workspace: Billing + Account Trigger -> Profile + Settings/Theme */}
      <div className="lc-sidebar-bottom">
        {auth.signedIn && auth.account ? (
          <>
            <button
              type="button"
              className="lc-upgrade-bar"
              onClick={() => void openUrl(`${PRISM_AI_BASE}/workspace?view=billing&tab=credits`)}
            >
              <Wallet size={14} style={{ color: 'var(--action)', flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                <div style={{ fontSize: 12, fontWeight: 600 }}>升级会员 · 积分充值</div>
                <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>
                  余额 {auth.account.balanceCredits.toLocaleString()} 积分
                </div>
              </div>
              <ChevronRight size={13} style={{ color: 'var(--muted)' }} />
            </button>

            <div className="lc-account-foot-row">
              <button
                type="button"
                className="lc-profile-trigger"
                data-active={nav === 'profile' ? 'true' : 'false'}
                onClick={() => setNav('profile')}
                title="进入个人中心（资料、钱包、用量、Token、共享记忆）"
              >
                <span className="lc-avatar">
                  {avatarSrc ? <img src={avatarSrc} alt={displayName} /> : displayName.slice(0, 1).toUpperCase()}
                </span>
                <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                  <span style={{ display: 'block', fontSize: 12.5, fontWeight: 600 }} className="lc-ellipsis">
                    {displayName}
                  </span>
                  <span style={{ display: 'block', fontSize: 10.5, color: 'var(--muted)' }}>
                    {TIER_SHORT[auth.account.membershipTier] || auth.account.membershipTier} · 个人中心
                  </span>
                </span>
              </button>

              <button
                type="button"
                className="lc-icon-btn"
                title="桌面端设置"
                aria-label="桌面端设置"
                onClick={() => setShowSettings(true)}
              >
                <Settings size={14} />
              </button>
              <button
                type="button"
                className="lc-icon-btn"
                title={theme === 'dark' ? '切换浅色模式' : '切换深色模式'}
                aria-label="切换主题"
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              >
                {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
              </button>
            </div>
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button
              type="button"
              className="lc-btn-cta"
              style={{ width: '100%' }}
              onClick={() => setShowAuthModal(true)}
            >
              <LogIn size={14} aria-hidden="true" />
              登录 / 注册棱创 AI
            </button>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <button
                type="button"
                className="lc-btn-ghost"
                style={{ flex: 1 }}
                onClick={() => setShowSettings(true)}
              >
                <Settings size={13} />
                设置
              </button>
              <button
                type="button"
                className="lc-icon-btn"
                style={{ marginLeft: 6 }}
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                aria-label="切换主题"
              >
                {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
