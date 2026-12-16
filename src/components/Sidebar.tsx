import {
  Clapperboard,
  LogIn,
  LogOut,
  MessageSquare,
  Moon,
  Newspaper,
  Package,
  Plus,
  RefreshCw,
  Settings,
  ShoppingBag,
  Sun,
  Trash2,
} from 'lucide-react';
import { useAppStore } from '../store/app-store';
import type { NavTab } from '../types/prism';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof MessageSquare }> = [
  { id: 'workspace', label: '智能工作区', icon: MessageSquare },
  { id: 'skills', label: '技能 & MCP', icon: Package },
  { id: 'mall', label: '棱创商城比价', icon: ShoppingBag },
  { id: 'news', label: '棱视资讯', icon: Newspaper },
  { id: 'studio', label: '视频 & CLI', icon: Clapperboard },
];

export function Sidebar() {
  const nav = useAppStore((s) => s.nav);
  const setNav = useAppStore((s) => s.setNav);
  const auth = useAppStore((s) => s.auth);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const sessions = useAppStore((s) => s.sessions);
  const activeSessionId = useAppStore((s) => s.activeSessionId);
  const newSession = useAppStore((s) => s.newSession);
  const selectSession = useAppStore((s) => s.selectSession);
  const deleteSession = useAppStore((s) => s.deleteSession);
  const openBrowserLogin = useAppStore((s) => s.openBrowserLogin);
  const refreshAuth = useAppStore((s) => s.refreshAuth);
  const syncLiveModels = useAppStore((s) => s.syncLiveModels);
  const connectMemoryMcp = useAppStore((s) => s.connectMemoryMcp);
  const logout = useAppStore((s) => s.logout);
  const setShowSettings = useAppStore((s) => s.setShowSettings);

  const toggleTheme = () => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  };

  return (
    <aside className="lc-sidebar" aria-label="侧边导航">
      <div className="lc-drag-bar" data-tauri-drag-region />
      <div className="lc-brand-row">
        <img src="/logo.png" alt="棱创 AI" className="lc-brand-logo" />
        <div>
          <div className="lc-brand-title">棱创 AI</div>
          <div className="lc-brand-sub">本机直操 · 云沙箱</div>
        </div>
      </div>

      {/* Account Card */}
      <div className="lc-account-card">
        {auth.signedIn && auth.account ? (
          <div>
            <div className="lc-account-top">
              <span className="lc-account-name">{auth.account.displayName}</span>
              <div style={{ display: 'flex', gap: 2 }}>
                <button
                  type="button"
                  className="lc-icon-btn"
                  title="刷新积分与连接"
                  aria-label="刷新积分与连接"
                  onClick={() => {
                    void refreshAuth().then(() => {
                      void syncLiveModels();
                      void connectMemoryMcp();
                    });
                  }}
                >
                  <RefreshCw size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="lc-icon-btn"
                  title="退出登录"
                  aria-label="退出登录"
                  onClick={logout}
                >
                  <LogOut size={13} aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="lc-account-meta">
              积分 {auth.account.balanceCredits.toLocaleString()} · 3折网关直连
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="lc-btn-cta"
            style={{ width: '100%' }}
            onClick={() => void openBrowserLogin()}
          >
            <LogIn size={14} aria-hidden="true" />
            登录棱创 AI
          </button>
        )}
      </div>

      <button type="button" className="lc-new-btn" onClick={newSession}>
        <Plus size={15} aria-hidden="true" />
        新建智能任务
      </button>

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

      {/* Recent Sessions */}
      <div className="lc-sessions">
        <div className="lc-sessions-title">最近对话</div>
        {sessions.length === 0 ? (
          <div style={{ padding: '6px 8px', fontSize: 12, color: 'var(--muted)' }}>
            暂无历史任务
          </div>
        ) : (
          sessions.map((sess) => {
            const active = nav === 'workspace' && activeSessionId === sess.id;
            return (
              <div
                key={sess.id}
                className="lc-session-row"
                data-active={active ? 'true' : 'false'}
              >
                <button
                  type="button"
                  className="lc-session-btn"
                  onClick={() => selectSession(sess.id)}
                  title={sess.title}
                >
                  {sess.title}
                </button>
                <button
                  type="button"
                  className="lc-icon-btn"
                  aria-label={`删除 ${sess.title}`}
                  onClick={() => deleteSession(sess.id)}
                >
                  <Trash2 size={12} aria-hidden="true" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Footer */}
      <div className="lc-sidebar-footer">
        <button
          type="button"
          className="lc-btn-ghost"
          style={{ flex: 1 }}
          onClick={() => setShowSettings(true)}
        >
          <Settings size={14} aria-hidden="true" />
          设置
        </button>
        <button
          type="button"
          className="lc-btn-ghost"
          style={{ padding: '0 9px' }}
          onClick={toggleTheme}
          title={theme === 'dark' ? '切换浅色纸面' : '切换深色石墨'}
          aria-label="切换浅深色主题"
        >
          {theme === 'dark' ? (
            <Sun size={14} aria-hidden="true" />
          ) : (
            <Moon size={14} aria-hidden="true" />
          )}
        </button>
      </div>
    </aside>
  );
}
