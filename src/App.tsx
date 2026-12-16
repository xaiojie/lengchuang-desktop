import { useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import { openUrl } from '@tauri-apps/plugin-opener';
import { X } from 'lucide-react';
import { useAppStore } from './store/app-store';
import { Sidebar } from './components/Sidebar';
import { WorkspaceView } from './components/WorkspaceView';
import { CloudSandboxView } from './components/CloudSandboxView';
import { RightDrawer } from './components/RightDrawer';
import { SkillsHubView } from './components/SkillsHubView';
import { PrismMallView, PrismNewsView, PrismStudioView } from './components/EcosystemViews';
import { ProfileView } from './components/ProfileView';
import { PushToCloudModal } from './components/PushToCloudModal';
import { SettingsModal } from './components/SettingsModal';
import { AuthModal } from './components/AuthModal';

export function App() {
  const bootstrap = useAppStore((s) => s.bootstrap);
  const redeemTicket = useAppStore((s) => s.redeemTicket);
  const newSession = useAppStore((s) => s.newSession);
  const nav = useAppStore((s) => s.nav);
  const engine = useAppStore((s) => s.engine);
  const theme = useAppStore((s) => s.theme);
  const toast = useAppStore((s) => s.toast);
  const clearToast = useAppStore((s) => s.clearToast);

  // Bootstrap persisted state, official skills, live models, and MCP
  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  // Listen to native Tauri events (deep-link SSO & tray new-chat)
  useEffect(() => {
    let unlistenDeepLink: (() => void) | undefined;
    let unlistenNewChat: (() => void) | undefined;

    void listen<string>('prism-deep-link', (event) => {
      const rawUrl = event.payload;
      if (!rawUrl) return;
      try {
        const parsed = new URL(rawUrl);
        const ticket = parsed.searchParams.get('ticket');
        if (ticket) void redeemTicket(ticket);
      } catch {
        // ignore malformed deep link
      }
    }).then((fn) => {
      unlistenDeepLink = fn;
    });

    void listen('prism-new-chat', () => {
      newSession();
    }).then((fn) => {
      unlistenNewChat = fn;
    });

    return () => {
      unlistenDeepLink?.();
      unlistenNewChat?.();
    };
  }, [redeemTicket, newSession]);

  // Global safety net: NEVER allow stray <a> clicks to navigate the Tauri WebView away from the app
  useEffect(() => {
    const onGlobalLinkClick = (e: MouseEvent) => {
      if (e.defaultPrevented) return;
      const anchor = (e.target as HTMLElement | null)?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      const raw = anchor.getAttribute('href')?.trim() || '';
      if (!raw || raw.startsWith('#')) return;
      e.preventDefault();
      const targetUrl = /^https?:\/\//i.test(raw)
        ? raw
        : raw.startsWith('/ai/')
          ? `https://www.prism-ai.cn${raw}`
          : raw.startsWith('/')
            ? `https://www.prism-ai.cn/ai${raw}`
            : raw;
      if (/^https?:\/\//i.test(targetUrl)) {
        void openUrl(targetUrl);
      }
    };
    document.addEventListener('click', onGlobalLinkClick, true);
    return () => document.removeEventListener('click', onGlobalLinkClick, true);
  }, []);

  // Apply light/dark/system theme per Modern Web Guidance
  useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');

    const apply = () => {
      const resolved = theme === 'system' ? (mq.matches ? 'dark' : 'light') : theme;
      root.dataset.theme = resolved;
      root.style.colorScheme = resolved;
    };

    apply();
    if (theme === 'system') {
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
    return undefined;
  }, [theme]);

  const renderMain = () => {
    if (nav === 'skills') return <SkillsHubView />;
    if (nav === 'mall') return <PrismMallView />;
    if (nav === 'news') return <PrismNewsView />;
    if (nav === 'studio') return <PrismStudioView />;
    if (nav === 'profile') return <ProfileView />;
    return engine === 'cloud' ? <CloudSandboxView /> : <WorkspaceView />;
  };

  return (
    <div className="lc-shell">
      <div className="lc-body">
        <Sidebar />
        {renderMain()}
        {nav === 'workspace' && engine === 'local' && <RightDrawer />}
      </div>

      <PushToCloudModal />
      <SettingsModal />
      <AuthModal />

      {toast && (
        <div className="lc-toast" data-kind={toast.kind} role="status" aria-live="polite">
          <span style={{ flex: 1 }}>{toast.text}</span>
          <button
            type="button"
            className="lc-icon-btn"
            style={{ width: 22, height: 22 }}
            onClick={clearToast}
            aria-label="关闭提示"
          >
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  );
}
