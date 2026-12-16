import { useEffect, useState } from 'react';
import { openUrl } from '@tauri-apps/plugin-opener';
import { Cloud, CloudUpload, ExternalLink, Laptop, Loader2, Plus, RefreshCw } from 'lucide-react';
import { desktopAuthHeaders, PRISM_AI_BASE, useAppStore } from '../store/app-store';
import { nativeJson } from '../lib/tauri';
import type { CloudProject } from '../types/prism';

export function CloudSandboxView() {
  const auth = useAppStore((s) => s.auth);
  const setEngine = useAppStore((s) => s.setEngine);
  const setShowPushModal = useAppStore((s) => s.setShowPushModal);
  const openBrowserLogin = useAppStore((s) => s.openBrowserLogin);

  const projects = useAppStore((s) => s.cloudProjects);
  const selectedId = useAppStore((s) => s.selectedCloudProjectId);
  const selectedThreadId = useAppStore((s) => s.selectedCloudThreadId);
  const syncing = useAppStore((s) => s.syncingCloud);
  const syncCloudWorkspace = useAppStore((s) => s.syncCloudWorkspace);
  const openCloudProject = useAppStore((s) => s.openCloudProject);
  const addCloudProject = useAppStore((s) => s.addCloudProject);

  const [creating, setCreating] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [error, setError] = useState('');
  const [frameKey, setFrameKey] = useState(0);

  const selected = projects.find((p) => p.id === selectedId) ?? projects[0] ?? null;

  useEffect(() => {
    if (auth.signedIn && projects.length === 0) {
      void syncCloudWorkspace();
    }
  }, [auth.signedIn, projects.length, syncCloudWorkspace]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || !auth.desktopSessionToken || creating) return;
    setCreating(true);
    setError('');
    try {
      const res = await nativeJson<{
        project?: { id: string; title?: string; updatedAt?: string };
        id?: string;
        projectId?: string;
      }>({
        method: 'POST',
        url: `${PRISM_AI_BASE}/api/projects`,
        headers: desktopAuthHeaders(auth.desktopSessionToken),
        body: { prompt: prompt.trim(), requestId: crypto.randomUUID() },
      });
      const id = res.project?.id || res.projectId || res.id;
      if (!id) throw new Error('云端未返回项目 ID');
      const item: CloudProject = {
        id,
        title: res.project?.title || prompt.trim().slice(0, 32),
        updatedAt: res.project?.updatedAt || new Date().toISOString(),
        workspaceUrl: `${PRISM_AI_BASE}/workspace/${encodeURIComponent(id)}`,
      };
      addCloudProject(item);
      setPrompt('');
      setFrameKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建云沙箱项目失败');
    } finally {
      setCreating(false);
    }
  };

  const previewUrl = selected
    ? selectedThreadId
      ? `${selected.workspaceUrl}?t=${encodeURIComponent(selectedThreadId)}`
      : selected.publishedUrl || selected.workspaceUrl
    : '';

  return (
    <div className="lc-main">
      <header className="lc-topbar" data-tauri-drag-region>
        <div className="lc-topbar-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Cloud size={15} style={{ color: 'var(--action)' }} aria-hidden="true" />
          棱创云沙箱（Cloud Sandbox · 实时预览）
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="lc-btn-accent"
            onClick={() => setShowPushModal(true, selected?.id ?? null)}
          >
            <CloudUpload size={14} aria-hidden="true" />
            推本地目录上云
          </button>
          <button type="button" className="lc-btn-ghost" onClick={() => setEngine('local')}>
            <Laptop size={14} aria-hidden="true" />
            切回本机电脑
          </button>
        </div>
      </header>

      {!auth.signedIn ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div className="lc-card" style={{ maxWidth: 420, textAlign: 'center' }}>
            <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>登录棱创 AI 连接云端沙箱</h2>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--muted)' }}>
              登录后自动同步网页版全部云端项目，支持实时预览与本机文件夹一键推云发布。
            </p>
            <button type="button" className="lc-btn-cta" onClick={() => void openBrowserLogin()}>
              一键免密登录
            </button>
          </div>
        </div>
      ) : (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
          <div
            style={{
              width: 276,
              borderRight: '1px solid var(--line)',
              background: 'var(--surface)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            <form onSubmit={handleCreate} style={{ padding: 12, borderBottom: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label htmlFor="cloud-prompt" style={{ fontSize: 12, fontWeight: 600 }}>
                新建云沙箱全栈项目
              </label>
              <textarea
                id="cloud-prompt"
                rows={3}
                className="lc-input"
                style={{ resize: 'none' }}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="描述想在云端生成的 Web 应用…"
              />
              <button type="submit" className="lc-btn-cta" disabled={creating || !prompt.trim()}>
                {creating ? <Loader2 size={14} className="spin" aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
                {creating ? '创建中…' : '创建云端项目'}
              </button>
            </form>

            <div style={{ padding: '8px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--line)', fontSize: 12, color: 'var(--muted)' }}>
              <span>同步云端项目 ({projects.length})</span>
              <button type="button" className="lc-icon-btn" aria-label="刷新" onClick={() => void syncCloudWorkspace()}>
                <RefreshCw size={12} className={syncing ? 'spin' : ''} aria-hidden="true" />
              </button>
            </div>

            {error && <div className="lc-error-box" style={{ margin: 10 }}>{error}</div>}

            <div style={{ flex: 1, overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="lc-popover-item"
                  data-selected={selected?.id === p.id ? 'true' : 'false'}
                  onClick={() => {
                    openCloudProject(p.id);
                    setFrameKey((k) => k + 1);
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {p.title}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                    {p.publishedUrl ? '已发布公网' : '云端工作区'} · {p.updatedAt.slice(0, 10)}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            {selected ? (
              <>
                <div className="lc-topbar" style={{ height: 42, background: 'var(--tint)' }}>
                  <span style={{ fontSize: 12, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    预览：{selected.title}
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="lc-btn-ghost"
                      style={{ minBlockSize: 26, fontSize: 11.5 }}
                      onClick={() => setShowPushModal(true, selected.id)}
                    >
                      <CloudUpload size={12} aria-hidden="true" /> 推送本地到此项目
                    </button>
                    <button type="button" className="lc-btn-ghost" style={{ minBlockSize: 26, fontSize: 11.5 }} onClick={() => setFrameKey((k) => k + 1)}>
                      <RefreshCw size={12} aria-hidden="true" /> 刷新
                    </button>
                    {selected.publishedUrl && (
                      <button type="button" className="lc-btn-accent" style={{ minBlockSize: 26, fontSize: 11.5 }} onClick={() => void openUrl(selected.publishedUrl!)}>
                        公网链接 <ExternalLink size={12} aria-hidden="true" />
                      </button>
                    )}
                    <button type="button" className="lc-btn-ghost" style={{ minBlockSize: 26, fontSize: 11.5 }} onClick={() => void openUrl(previewUrl)}>
                      浏览器打开 <ExternalLink size={12} aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <iframe
                  key={`${selected.id}-${selectedThreadId || ''}-${frameKey}`}
                  title={`云沙箱预览 - ${selected.title}`}
                  src={previewUrl}
                  style={{ flex: 1, width: '100%', border: 'none', background: 'var(--canvas)' }}
                />
              </>
            ) : (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', fontSize: 13 }}>
                选择左侧云端项目即可在此实时预览。
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
