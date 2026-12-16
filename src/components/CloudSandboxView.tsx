import { useCallback, useEffect, useState } from 'react';
import { openUrl } from '@tauri-apps/plugin-opener';
import { Cloud, CloudUpload, ExternalLink, Laptop, Loader2, Plus, RefreshCw } from 'lucide-react';
import { PRISM_AI_BASE, useAppStore } from '../store/app-store';
import { nativeJson } from '../lib/tauri';
import type { CloudProject } from '../types/prism';

export function CloudSandboxView() {
  const auth = useAppStore((s) => s.auth);
  const setEngine = useAppStore((s) => s.setEngine);
  const setShowPushModal = useAppStore((s) => s.setShowPushModal);
  const openBrowserLogin = useAppStore((s) => s.openBrowserLogin);

  const [projects, setProjects] = useState<CloudProject[]>([]);
  const [selected, setSelected] = useState<CloudProject | null>(null);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [error, setError] = useState('');
  const [frameKey, setFrameKey] = useState(0);

  const authHeaders = auth.desktopSessionToken
    ? {
        Authorization: `Bearer ${auth.desktopSessionToken}`,
        'X-LC-Desktop-Session': auth.desktopSessionToken,
      }
    : undefined;

  const loadProjects = useCallback(async () => {
    if (!auth.signedIn || !authHeaders) return;
    setLoading(true);
    setError('');
    try {
      const data = await nativeJson<{
        projects?: Array<{ id: string; title?: string; updatedAt?: string; updated_at?: string; published?: boolean }>;
      }>({
        method: 'GET',
        url: `${PRISM_AI_BASE}/api/projects`,
        headers: authHeaders,
      });
      const list: CloudProject[] = (data.projects || []).map((p) => ({
        id: p.id,
        title: p.title || '未命名云端项目',
        updatedAt: p.updatedAt || p.updated_at || '',
        publishedUrl: p.published ? `${PRISM_AI_BASE}/p/${encodeURIComponent(p.id)}/` : null,
        workspaceUrl: `${PRISM_AI_BASE}/workspace/${encodeURIComponent(p.id)}`,
      }));
      setProjects(list);
      if (list.length > 0 && !selected) setSelected(list[0]);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载云端项目失败');
    } finally {
      setLoading(false);
    }
  }, [auth.signedIn, auth.desktopSessionToken]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || !authHeaders || creating) return;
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
        headers: authHeaders,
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
      setProjects((prev) => [item, ...prev]);
      setSelected(item);
      setPrompt('');
      setFrameKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建云沙箱项目失败');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="lc-main">
      <header className="lc-topbar" data-tauri-drag-region>
        <div className="lc-topbar-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Cloud size={15} style={{ color: 'var(--action)' }} aria-hidden="true" />
          棱创云沙箱（Cloud Sandbox · 实时预览）
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="lc-btn-accent" onClick={() => setShowPushModal(true)}>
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
              登录后可新建云端全栈项目、右侧实时预览，并将本地开发成果一键发布公网链接。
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
              width: 288,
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
              <span>我的云端项目 ({projects.length})</span>
              <button type="button" className="lc-icon-btn" aria-label="刷新" onClick={() => void loadProjects()}>
                <RefreshCw size={12} className={loading ? 'spin' : ''} aria-hidden="true" />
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
                    setSelected(p);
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
                <div className="lc-topbar" style={{ height: 40, background: 'var(--tint)' }}>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>预览：{selected.title}</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="lc-btn-ghost" style={{ minBlockSize: 26, fontSize: 11.5 }} onClick={() => setFrameKey((k) => k + 1)}>
                      <RefreshCw size={12} aria-hidden="true" /> 刷新
                    </button>
                    {selected.publishedUrl && (
                      <button type="button" className="lc-btn-accent" style={{ minBlockSize: 26, fontSize: 11.5 }} onClick={() => void openUrl(selected.publishedUrl!)}>
                        公网链接 <ExternalLink size={12} aria-hidden="true" />
                      </button>
                    )}
                    <button type="button" className="lc-btn-ghost" style={{ minBlockSize: 26, fontSize: 11.5 }} onClick={() => void openUrl(selected.workspaceUrl)}>
                      浏览器打开 <ExternalLink size={12} aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <iframe
                  key={`${selected.id}-${frameKey}`}
                  title={`云沙箱预览 - ${selected.title}`}
                  src={selected.publishedUrl || selected.workspaceUrl}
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
