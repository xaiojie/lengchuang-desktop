import { useCallback, useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { openUrl } from '@tauri-apps/plugin-opener';
import {
  ArrowUp,
  Cloud,
  CloudDownload,
  CloudUpload,
  Code2,
  ExternalLink,
  Eye,
  FileCode,
  Globe,
  Laptop,
  Loader2,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import { desktopAuthHeaders, PRISM_AI_BASE, useAppStore } from '../store/app-store';
import { nativeJson, tauriApi } from '../lib/tauri';
import type { CloudProject } from '../types/prism';

interface CloudProjectMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

interface CloudTaskInfo {
  id: string;
  status: string;
  detail?: string | null;
  model?: string;
}

interface CloudVersionResponse {
  thread?: { id: string; headVersionId?: string | null };
  source?: string | null;
  publication?: { versionId: string; publishedAt: string } | null;
}

function sanitizeFolderSegment(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 48) || '云端项目';
}

export function CloudSandboxView() {
  const auth = useAppStore((s) => s.auth);
  const workdir = useAppStore((s) => s.workdir);
  const setEngine = useAppStore((s) => s.setEngine);
  const setShowPushModal = useAppStore((s) => s.setShowPushModal);
  const openBrowserLogin = useAppStore((s) => s.openBrowserLogin);
  const linkWorkdirToCloudProject = useAppStore((s) => s.linkWorkdirToCloudProject);
  const showToast = useAppStore((s) => s.showToast);

  const projects = useAppStore((s) => s.cloudProjects);
  const selectedId = useAppStore((s) => s.selectedCloudProjectId);
  const selectedThreadId = useAppStore((s) => s.selectedCloudThreadId);
  const syncCloudWorkspace = useAppStore((s) => s.syncCloudWorkspace);
  const addCloudProject = useAppStore((s) => s.addCloudProject);

  const [messages, setMessages] = useState<CloudProjectMessage[]>([]);
  const [activeTask, setActiveTask] = useState<CloudTaskInfo | null>(null);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [sending, setSending] = useState(false);
  const [chatInput, setChatInput] = useState('');

  // Right pane: Live Preview (srcDoc) + Cloud Files
  const [rightTab, setRightTab] = useState<'preview' | 'files'>('preview');
  const [previewHtml, setPreviewHtml] = useState<string>('');
  const [headVersionId, setHeadVersionId] = useState<string | null>(null);
  const [publishedUrl, setPublishedUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [pulling, setPulling] = useState(false);

  const [cloudFiles, setCloudFiles] = useState<string[]>([]);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<string>('');
  const [loadingFiles, setLoadingFiles] = useState(false);

  // New Cloud Project modal bar
  const [showNewForm, setShowNewForm] = useState(false);
  const [newPrompt, setNewPrompt] = useState('');
  const [creating, setCreating] = useState(false);

  const endRef = useRef<HTMLDivElement>(null);
  const selected = projects.find((p) => p.id === selectedId) ?? projects[0] ?? null;
  const headers = desktopAuthHeaders(auth.desktopSessionToken);

  const threadQs = selectedThreadId ? `?thread=${encodeURIComponent(selectedThreadId)}` : '';

  const loadProjectDetail = useCallback(
    async (silent = false) => {
      if (!selected || !auth.desktopSessionToken) return;
      if (!silent) setLoadingMsgs(true);
      try {
        const res = await nativeJson<{
          messages?: CloudProjectMessage[];
          task?: CloudTaskInfo | null;
        }>({
          method: 'GET',
          url: `${PRISM_AI_BASE}/api/projects/${encodeURIComponent(selected.id)}/messages${threadQs}`,
          headers,
        });
        setMessages(Array.isArray(res.messages) ? res.messages : []);
        setActiveTask(res.task ?? null);
      } catch (err) {
        if (!silent) showToast('error', err instanceof Error ? err.message : '加载云端项目对话失败');
      } finally {
        if (!silent) setLoadingMsgs(false);
      }
    },
    [selected?.id, threadQs, auth.desktopSessionToken]
  );

  const loadPreviewAndVersion = useCallback(async () => {
    if (!selected || !auth.desktopSessionToken) return;
    setLoadingPreview(true);
    try {
      const res = await nativeJson<CloudVersionResponse>({
        method: 'GET',
        url: `${PRISM_AI_BASE}/api/projects/${encodeURIComponent(selected.id)}/versions${threadQs}`,
        headers,
      });
      setPreviewHtml(res.source || '');
      setHeadVersionId(res.thread?.headVersionId ?? null);
      setPublishedUrl(
        res.publication?.versionId ? `${PRISM_AI_BASE}/p/${encodeURIComponent(selected.id)}/` : selected.publishedUrl ?? null
      );
    } catch {
      setPreviewHtml('');
    } finally {
      setLoadingPreview(false);
    }
  }, [selected?.id, threadQs, auth.desktopSessionToken]);

  const loadCloudFiles = useCallback(async () => {
    if (!selected || !auth.desktopSessionToken) return;
    setLoadingFiles(true);
    try {
      const res = await nativeJson<{ files?: Array<string | { path?: string; isDir?: boolean }> }>({
        method: 'GET',
        url: `${PRISM_AI_BASE}/api/sandbox/${encodeURIComponent(selected.id)}/files${threadQs}`,
        headers,
      });
      const list = (res.files || [])
        .map((f) => (typeof f === 'string' ? f : !f.isDir ? f.path || '' : ''))
        .filter(Boolean);
      setCloudFiles(list);
    } catch {
      setCloudFiles([]);
    } finally {
      setLoadingFiles(false);
    }
  }, [selected?.id, threadQs, auth.desktopSessionToken]);

  const openCloudFile = async (relPath: string) => {
    if (!selected || !auth.desktopSessionToken) return;
    setSelectedFile(relPath);
    setFileContent('读取中…');
    try {
      const sep = threadQs ? '&' : '?';
      const res = await nativeJson<{ content?: string }>({
        method: 'GET',
        url: `${PRISM_AI_BASE}/api/sandbox/${encodeURIComponent(selected.id)}/files${threadQs}${sep}path=${encodeURIComponent(relPath)}`,
        headers,
      });
      setFileContent(res.content ?? '');
    } catch (err) {
      setFileContent(err instanceof Error ? err.message : '无法读取该文件');
    }
  };

  useEffect(() => {
    if (auth.signedIn && projects.length === 0) {
      void syncCloudWorkspace();
    }
  }, [auth.signedIn, projects.length, syncCloudWorkspace]);

  useEffect(() => {
    if (!selected || !auth.signedIn) return;
    setSelectedFile(null);
    setFileContent('');
    void Promise.all([loadProjectDetail(false), loadPreviewAndVersion()]);
  }, [selected?.id, selectedThreadId, auth.signedIn]);

  useEffect(() => {
    if (rightTab === 'files' && selected && auth.signedIn) {
      void loadCloudFiles();
    }
  }, [rightTab, selected?.id, auth.signedIn]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeTask?.status]);

  // Poll cloud server job while running/queued, then auto-refresh preview
  const isCloudBusy = activeTask?.status === 'running' || activeTask?.status === 'queued';
  useEffect(() => {
    if (!isCloudBusy || !selected) return;
    const timer = window.setInterval(() => {
      void loadProjectDetail(true).then(() => {
        void loadPreviewAndVersion();
      });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [isCloudBusy, selected?.id, loadProjectDetail, loadPreviewAndVersion]);

  const handleSendCloudMessage = async () => {
    const prompt = chatInput.trim();
    if (!prompt || !selected || !auth.desktopSessionToken || sending) return;
    setSending(true);
    setChatInput('');
    try {
      const res = await nativeJson<{
        messages?: CloudProjectMessage[];
        task?: CloudTaskInfo | null;
      }>({
        method: 'POST',
        url: `${PRISM_AI_BASE}/api/projects/${encodeURIComponent(selected.id)}/messages${threadQs}`,
        headers,
        body: {
          prompt,
          requestId: crypto.randomUUID(),
        },
        timeoutMs: 45_000,
      });
      if (Array.isArray(res.messages)) setMessages(res.messages);
      if (res.task) setActiveTask(res.task);
      showToast('info', '已发送至棱创云服务器执行，完成后自动刷新预览');
    } catch (err) {
      setChatInput(prompt);
      showToast('error', err instanceof Error ? err.message : '发送云端指令失败');
    } finally {
      setSending(false);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPrompt.trim() || !auth.desktopSessionToken || creating) return;
    setCreating(true);
    try {
      const res = await nativeJson<{
        project?: { id: string; title?: string; updatedAt?: string };
        id?: string;
        projectId?: string;
      }>({
        method: 'POST',
        url: `${PRISM_AI_BASE}/api/projects`,
        headers,
        body: { prompt: newPrompt.trim(), requestId: crypto.randomUUID() },
      });
      const id = res.project?.id || res.projectId || res.id;
      if (!id) throw new Error('云端未返回项目 ID');
      const item: CloudProject = {
        id,
        title: res.project?.title || newPrompt.trim().slice(0, 32),
        updatedAt: res.project?.updatedAt || new Date().toISOString(),
        workspaceUrl: `${PRISM_AI_BASE}/workspace/${encodeURIComponent(id)}`,
      };
      addCloudProject(item);
      setNewPrompt('');
      setShowNewForm(false);
      showToast('success', '云端项目已创建，云服务器正在生成代码…');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '创建云沙箱项目失败');
    } finally {
      setCreating(false);
    }
  };

  const handlePublishCloud = async () => {
    if (!selected || !headVersionId || !auth.desktopSessionToken || publishing) return;
    setPublishing(true);
    try {
      const res = await nativeJson<{ url?: string }>({
        method: 'POST',
        url: `${PRISM_AI_BASE}/api/projects/${encodeURIComponent(selected.id)}/versions${threadQs}`,
        headers,
        body: { action: 'publish', version: headVersionId, reapply: true },
      });
      const pubUrl = res.url
        ? res.url.startsWith('http')
          ? res.url
          : `https://www.prism-ai.cn${res.url}`
        : `${PRISM_AI_BASE}/p/${encodeURIComponent(selected.id)}/`;
      setPublishedUrl(pubUrl);
      showToast('success', '已发布公网链接！');
      void syncCloudWorkspace();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '发布公网失败');
    } finally {
      setPublishing(false);
    }
  };

  const handlePullToLocal = async () => {
    if (!selected || !auth.desktopSessionToken || pulling) return;
    const basePicked = await openDialog({
      directory: true,
      multiple: false,
      defaultPath: workdir || undefined,
      title: `选择将「${selected.title}」拉取到本机哪个父目录`,
    });
    if (typeof basePicked !== 'string' || !basePicked) return;

    const folderName = sanitizeFolderSegment(selected.title);
    const sep = basePicked.includes('\\') ? '\\' : '/';
    const targetDir = basePicked.endsWith(folderName)
      ? basePicked
      : `${basePicked.replace(/[/\\]+$/, '')}${sep}${folderName}`;

    setPulling(true);
    try {
      const res = await tauriApi.pullProjectToLocal({
        projectId: selected.id,
        threadId: selectedThreadId || undefined,
        targetDir,
        sessionToken: auth.desktopSessionToken,
      });
      if (!res.success) {
        showToast('error', res.error || '拉取失败');
        return;
      }
      linkWorkdirToCloudProject(res.targetDir, selected.id, selected.title);
      setEngine('local');
      showToast(
        'success',
        `已拉取 ${res.fileCount} 个文件到本地「${folderName}」并切换为本机开发，改完可一键推回云端！`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '拉取云端项目失败');
    } finally {
      setPulling(false);
    }
  };

  return (
    <div className="lc-main">
      {/* Unified Cloud Server Workbench Topbar */}
      <header className="lc-topbar" data-tauri-drag-region>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span className="lc-badge" data-tone="accent">
            <Cloud size={11} style={{ marginRight: 4 }} />
            云服务器模式
          </span>
          <span className="lc-topbar-title">
            {selected ? selected.title : '棱创云沙箱工作台'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="lc-btn"
            style={{ minBlockSize: 28, fontSize: 12 }}
            onClick={() => setShowNewForm((v) => !v)}
          >
            <Plus size={13} />
            新建云项目
          </button>
          {selected && (
            <>
              <button
                type="button"
                className="lc-btn lc-btn-primary"
                style={{ minBlockSize: 28, fontSize: 12 }}
                disabled={pulling}
                onClick={() => void handlePullToLocal()}
                title="拉取该云端项目源码到本地指定文件夹，无缝切到本机电脑开发"
              >
                {pulling ? <Loader2 size={13} className="spin" /> : <CloudDownload size={13} />}
                {pulling ? '拉取中…' : '拉取到本地开发'}
              </button>
              <button
                type="button"
                className="lc-btn"
                style={{ minBlockSize: 28, fontSize: 12 }}
                onClick={() => setShowPushModal(true, selected.id)}
                title="把本机目录改动 SHA-256 增量推回当前云端项目"
              >
                <CloudUpload size={13} />
                推本地上云
              </button>
            </>
          )}
          <button
            type="button"
            className="lc-btn"
            style={{ minBlockSize: 28, fontSize: 12 }}
            onClick={() => setEngine('local')}
          >
            <Laptop size={13} />
            切回本机电脑
          </button>
        </div>
      </header>

      {/* Collapsible New Cloud Project Bar */}
      {showNewForm && (
        <form
          onSubmit={handleCreateProject}
          style={{
            padding: '10px 18px',
            borderBottom: '1px solid var(--line)',
            background: 'var(--tint)',
            display: 'flex',
            gap: 8,
            alignItems: 'center',
          }}
        >
          <input
            className="lc-input"
            style={{ background: 'var(--surface)' }}
            placeholder="输入需求描述，在棱创云服务器新建全栈 Web 应用…"
            value={newPrompt}
            onChange={(e) => setNewPrompt(e.target.value)}
            autoFocus
          />
          <button type="submit" className="lc-btn lc-btn-primary" disabled={creating || !newPrompt.trim()}>
            {creating ? <Loader2 size={13} className="spin" /> : <Plus size={13} />}
            {creating ? '创建中…' : '立即创建'}
          </button>
          <button type="button" className="lc-icon-btn" onClick={() => setShowNewForm(false)} aria-label="收起">
            <X size={14} />
          </button>
        </form>
      )}

      {!auth.signedIn ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div className="lc-card" style={{ maxWidth: 420, textAlign: 'center' }}>
            <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>登录棱创 AI 连接云服务器</h2>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--muted)' }}>
              登录后可直接在桌面端与云端项目对话、实时预览效果，或一键拉取到本地电脑文件夹继续开发。
            </p>
            <button type="button" className="lc-btn-cta" onClick={() => void openBrowserLogin()}>
              一键免密登录
            </button>
          </div>
        </div>
      ) : !selected ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', fontSize: 13 }}>
          请在左侧「最近项目」选择一个云端项目，或点击上方「新建云项目」。
        </div>
      ) : (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
          {/* Left Split: Cloud Server Conversation */}
          <div
            style={{
              width: '45%',
              minWidth: 320,
              borderRight: '1px solid var(--line)',
              display: 'flex',
              flexDirection: 'column',
              background: 'var(--canvas)',
            }}
          >
            <div style={{ padding: '8px 14px', borderBottom: '1px solid var(--line)', background: 'var(--surface)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
              <span style={{ color: 'var(--muted)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span className="lc-dot" data-ok={isCloudBusy ? 'true' : 'true'} />
                {isCloudBusy
                  ? `云服务器执行中：${activeTask?.detail || activeTask?.status}`
                  : `云服务器对话历史 (${messages.length} 条)`}
              </span>
              <button
                type="button"
                className="lc-icon-btn"
                title="刷新云端对话与预览"
                onClick={() => void Promise.all([loadProjectDetail(false), loadPreviewAndVersion()])}
              >
                <RefreshCw size={12} className={loadingMsgs ? 'spin' : undefined} />
              </button>
            </div>

            <div className="lc-scroll" style={{ padding: '16px 16px 20px' }}>
              {loadingMsgs && messages.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 32, color: 'var(--muted)', fontSize: 13 }}>
                  <Loader2 size={15} className="spin" /> 正在同步云端项目对话…
                </div>
              ) : messages.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 32, color: 'var(--muted)', fontSize: 13 }}>
                  暂无对话记录，在下方输入指令即可直接驱动棱创云服务器开发。
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {messages.map((m) =>
                    m.role === 'user' ? (
                      <div key={m.id} className="lc-msg-user" style={{ maxWidth: '88%', fontSize: 13.5 }}>
                        {m.content}
                      </div>
                    ) : (
                      <div key={m.id} className="lc-md" style={{ fontSize: 13.5 }}>
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                      </div>
                    )
                  )}
                  {isCloudBusy && (
                    <div className="lc-card" style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--action)' }}>
                      <Loader2 size={14} className="spin" />
                      <span>棱创云服务器正在构建修改并更新实时预览…</span>
                    </div>
                  )}
                  <div ref={endRef} />
                </div>
              )}
            </div>

            {/* Cloud Chat Composer */}
            <div style={{ padding: '10px 12px 12px', borderTop: '1px solid var(--line)', background: 'var(--surface)' }}>
              <div className="lc-composer" style={{ maxWidth: 'none' }}>
                <div className="lc-composer-input-row">
                  <textarea
                    className="lc-textarea"
                    rows={2}
                    placeholder="直接向棱创云服务器发送需求或修改指令…（Enter 发送）"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        void handleSendCloudMessage();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="lc-send-btn"
                    disabled={sending || !chatInput.trim()}
                    aria-label="发送到云服务器"
                    onClick={() => void handleSendCloudMessage()}
                  >
                    {sending ? <Loader2 size={15} className="spin" /> : <ArrowUp size={16} />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right Split: Live HTML Preview (srcDoc) + Cloud Files */}
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: 'var(--surface)' }}>
            <div
              style={{
                height: 40,
                padding: '0 12px',
                borderBottom: '1px solid var(--line)',
                background: 'var(--tint)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div className="lc-seg">
                <button
                  type="button"
                  aria-pressed={rightTab === 'preview'}
                  onClick={() => setRightTab('preview')}
                  style={{ fontSize: 11.5, padding: '3px 9px' }}
                >
                  <Eye size={12} />
                  实时预览
                </button>
                <button
                  type="button"
                  aria-pressed={rightTab === 'files'}
                  onClick={() => setRightTab('files')}
                  style={{ fontSize: 11.5, padding: '3px 9px' }}
                >
                  <Code2 size={12} />
                  云端文件
                </button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className="lc-btn"
                  style={{ minBlockSize: 26, fontSize: 11.5, padding: '0 8px' }}
                  onClick={() => (rightTab === 'preview' ? void loadPreviewAndVersion() : void loadCloudFiles())}
                >
                  <RefreshCw size={11} className={loadingPreview || loadingFiles ? 'spin' : undefined} />
                  刷新
                </button>
                {headVersionId && (
                  <button
                    type="button"
                    className="lc-btn-accent"
                    style={{ minBlockSize: 26, fontSize: 11.5, padding: '0 9px' }}
                    disabled={publishing}
                    onClick={() => void handlePublishCloud()}
                  >
                    <Globe size={11} />
                    {publishing ? '发布中…' : publishedUrl ? '更新公网' : '发布公网'}
                  </button>
                )}
                {publishedUrl && (
                  <button
                    type="button"
                    className="lc-btn"
                    style={{ minBlockSize: 26, fontSize: 11.5, padding: '0 8px' }}
                    onClick={() => void openUrl(publishedUrl)}
                  >
                    访问公网 <ExternalLink size={11} />
                  </button>
                )}
              </div>
            </div>

            {rightTab === 'preview' ? (
              previewHtml ? (
                <iframe
                  key={`${selected.id}-${headVersionId || 'v0'}-${previewHtml.length}`}
                  title={`实时预览 - ${selected.title}`}
                  srcDoc={previewHtml}
                  sandbox="allow-scripts allow-forms allow-modals allow-popups allow-same-origin"
                  style={{ flex: 1, width: '100%', border: 'none', background: '#ffffff' }}
                />
              ) : publishedUrl ? (
                <iframe
                  title={`公网预览 - ${selected.title}`}
                  src={publishedUrl}
                  style={{ flex: 1, width: '100%', border: 'none', background: '#ffffff' }}
                />
              ) : (
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, color: 'var(--muted)', padding: 24, textAlign: 'center' }}>
                  {loadingPreview ? (
                    <>
                      <Loader2 size={18} className="spin" />
                      <span style={{ fontSize: 13 }}>正在加载云端最新版本预览…</span>
                    </>
                  ) : (
                    <>
                      <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink)' }}>当前版本暂无可直接渲染的静态预览</div>
                      <div style={{ fontSize: 12.5, maxWidth: 340 }}>
                        你可以直接在左侧发送指令生成/构建页面，或点击上方「拉取到本地开发」在本地电脑完整运行调试。
                      </div>
                    </>
                  )}
                </div>
              )
            ) : (
              <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
                <div style={{ width: 210, borderRight: '1px solid var(--line)', overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {loadingFiles ? (
                    <div style={{ fontSize: 12, color: 'var(--muted)', padding: 10 }}>读取云端文件树…</div>
                  ) : cloudFiles.length === 0 ? (
                    <div style={{ fontSize: 12, color: 'var(--muted)', padding: 10 }}>
                      云端容器休眠或无源码文件，发送指令即可唤醒。
                    </div>
                  ) : (
                    cloudFiles.map((f) => (
                      <button
                        key={f}
                        type="button"
                        className="lc-popover-item"
                        data-selected={selectedFile === f ? 'true' : 'false'}
                        style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}
                        onClick={() => void openCloudFile(f)}
                      >
                        <FileCode size={12} style={{ flexShrink: 0, color: 'var(--muted)' }} />
                        <span className="lc-ellipsis">{f}</span>
                      </button>
                    ))
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 0, overflow: 'auto', padding: 14, background: 'var(--canvas)' }}>
                  {selectedFile ? (
                    <pre style={{ margin: 0, fontSize: 12, lineHeight: 1.55, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', whiteSpace: 'pre-wrap' }}>
                      {fileContent}
                    </pre>
                  ) : (
                    <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>点击左侧云端文件查看源码，或点击顶部「拉取到本地开发」将整个工程同步至本机文件夹。</div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
