import { useEffect, useRef, useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import { openUrl } from '@tauri-apps/plugin-opener';
import { CheckCircle2, CloudUpload, ExternalLink, FolderOpen, Loader2, X } from 'lucide-react';
import { PRISM_AI_BASE, useAppStore } from '../store/app-store';
import { nativeJson, tauriApi } from '../lib/tauri';
import type { CloudProject } from '../types/prism';

export function PushToCloudModal() {
  const show = useAppStore((s) => s.showPushModal);
  const setShow = useAppStore((s) => s.setShowPushModal);
  const auth = useAppStore((s) => s.auth);
  const workdir = useAppStore((s) => s.workdir);
  const openBrowserLogin = useAppStore((s) => s.openBrowserLogin);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const [dirPath, setDirPath] = useState(workdir);
  const [title, setTitle] = useState('');
  const [existingId, setExistingId] = useState('');
  const [autoPublish, setAutoPublish] = useState(true);
  const [projects, setProjects] = useState<CloudProject[]>([]);
  const [pushing, setPushing] = useState(false);
  const [result, setResult] = useState<{
    success: boolean;
    workspaceUrl?: string;
    publishedUrl?: string;
    uploadedCount?: number;
    skippedUnchangedCount?: number;
    error?: string;
  } | null>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (show) {
      setDirPath(workdir);
      const base = workdir.split(/[/\\]/).filter(Boolean).pop() || '桌面端项目';
      setTitle(base);
      setResult(null);
      if (!el.open) el.showModal();
      if (auth.signedIn && auth.desktopSessionToken) {
        nativeJson<{ projects?: Array<{ id: string; title?: string; updatedAt?: string }> }>({
          method: 'GET',
          url: `${PRISM_AI_BASE}/api/projects`,
          headers: {
            Authorization: `Bearer ${auth.desktopSessionToken}`,
            'X-LC-Desktop-Session': auth.desktopSessionToken,
          },
        })
          .then((d) =>
            setProjects(
              (d.projects || []).map((p) => ({
                id: p.id,
                title: p.title || '未命名',
                updatedAt: p.updatedAt || '',
                workspaceUrl: `${PRISM_AI_BASE}/workspace/${p.id}`,
              }))
            )
          )
          .catch(() => setProjects([]));
      }
    } else if (el.open) {
      el.close();
    }
  }, [show, workdir, auth.signedIn, auth.desktopSessionToken]);

  const handlePickDir = async () => {
    const picked = await open({ directory: true, multiple: false, defaultPath: dirPath || undefined });
    if (typeof picked === 'string' && picked) {
      setDirPath(picked);
      const base = picked.split(/[/\\]/).filter(Boolean).pop();
      if (base) setTitle(base);
    }
  };

  const handlePush = async () => {
    if (!auth.desktopSessionToken || !dirPath.trim() || pushing) return;
    setPushing(true);
    setResult(null);
    try {
      const res = await tauriApi.pushWorkspaceToCloud({
        dirPath: dirPath.trim(),
        sessionToken: auth.desktopSessionToken,
        title: title.trim() || undefined,
        existingProjectId: existingId || undefined,
        autoPublish,
      });
      setResult(res);
    } catch (err) {
      setResult({ success: false, error: err instanceof Error ? err.message : '推送失败' });
    } finally {
      setPushing(false);
    }
  };

  return (
    <dialog ref={dialogRef} className="lc-dialog" onClose={() => setShow(false)} aria-labelledby="push-dlg-title">
      <div className="lc-topbar" style={{ borderRadius: '16px 16px 0 0' }}>
        <span id="push-dlg-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 600 }}>
          <CloudUpload size={16} style={{ color: 'var(--action)' }} aria-hidden="true" />
          一键推送到棱创云沙箱并发布
        </span>
        <button type="button" className="lc-icon-btn" aria-label="关闭" onClick={() => setShow(false)}>
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {!auth.signedIn ? (
          <div className="lc-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>
              请先免密登录棱创 AI 账号后再将本机项目同步至云端沙箱。
            </div>
            <button type="button" className="lc-btn-cta" onClick={() => void openBrowserLogin()}>
              前往浏览器一键登录
            </button>
          </div>
        ) : (
          <>
            <div>
              <label htmlFor="push-dir" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
                本地项目文件夹（SHA-256 增量同步，自动排除 node_modules / .git / dist）
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input id="push-dir" className="lc-input" value={dirPath} onChange={(e) => setDirPath(e.target.value)} />
                <button type="button" className="lc-btn-ghost" onClick={() => void handlePickDir()}>
                  <FolderOpen size={14} aria-hidden="true" /> 选择
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="push-proj" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
                同步目标
              </label>
              <select id="push-proj" className="lc-select" value={existingId} onChange={(e) => setExistingId(e.target.value)}>
                <option value="">新建棱创云沙箱项目</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    增量更新已有项目：{p.title}
                  </option>
                ))}
              </select>
            </div>

            {!existingId && (
              <div>
                <label htmlFor="push-name" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
                  新项目名称
                </label>
                <input id="push-name" className="lc-input" value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
            )}

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
              <input type="checkbox" checked={autoPublish} onChange={(e) => setAutoPublish(e.target.checked)} />
              同步后立即构建并发布公网可访问链接（/p/&lt;id&gt;/）
            </label>

            {result && (
              <div className={result.success ? 'lc-card' : 'lc-error-box'} role={result.success ? 'status' : 'alert'}>
                {result.success ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--success)', fontWeight: 600, fontSize: 13 }}>
                      <CheckCircle2 size={15} aria-hidden="true" />
                      同步完成（上传 {result.uploadedCount} 个文件，跳过未改动 {result.skippedUnchangedCount} 个）
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {result.publishedUrl && (
                        <button type="button" className="lc-btn-accent" onClick={() => void openUrl(result.publishedUrl!)}>
                          打开公网链接 <ExternalLink size={13} aria-hidden="true" />
                        </button>
                      )}
                      {result.workspaceUrl && (
                        <button type="button" className="lc-btn-ghost" onClick={() => void openUrl(result.workspaceUrl!)}>
                          打开云端工作台 <ExternalLink size={13} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  result.error
                )}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="lc-btn-ghost" onClick={() => setShow(false)}>
                关闭
              </button>
              <button type="button" className="lc-btn-cta" disabled={pushing || !dirPath.trim()} onClick={() => void handlePush()}>
                {pushing ? <Loader2 size={14} className="spin" aria-hidden="true" /> : <CloudUpload size={14} aria-hidden="true" />}
                {pushing ? '分批同步中…' : `开始推云${autoPublish ? '并发布' : ''}`}
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
