import { useCallback, useEffect, useState } from 'react';
import { File, Folder, Plug, RefreshCw, X } from 'lucide-react';
import { useAppStore } from '../store/app-store';
import { tauriApi } from '../lib/tauri';
import type { DirEntry } from '../types/prism';

export function RightDrawer() {
  const open = useAppStore((s) => s.rightDrawerOpen);
  const setOpen = useAppStore((s) => s.setRightDrawerOpen);
  const workdir = useAppStore((s) => s.workdir);
  const mcpConnected = useAppStore((s) => s.mcpConnected);
  const mcpTools = useAppStore((s) => s.mcpTools);
  const mcpError = useAppStore((s) => s.mcpError);
  const connectMemoryMcp = useAppStore((s) => s.connectMemoryMcp);

  const [entries, setEntries] = useState<DirEntry[]>([]);

  const loadFiles = useCallback(async () => {
    if (!workdir) return;
    try {
      const list = await tauriApi.fsListDir(workdir, 80);
      setEntries(list);
    } catch {
      setEntries([]);
    }
  }, [workdir]);

  useEffect(() => {
    if (open) void loadFiles();
  }, [open, loadFiles]);

  if (!open) return null;

  return (
    <aside className="lc-drawer" aria-label="工作区与 MCP 详情">
      <div
        className="lc-topbar"
        data-tauri-drag-region
        style={{ padding: '0 14px' }}
      >
        <span style={{ fontSize: 12.5, fontWeight: 600 }}>工作区与连接器</span>
        <button type="button" className="lc-icon-btn" aria-label="关闭面板" onClick={() => setOpen(false)}>
          <X size={14} aria-hidden="true" />
        </button>
      </div>

      {/* MCP Live Status */}
      <div className="lc-drawer-section">
        <div className="lc-drawer-label">
          <span>MCP 连接器</span>
          <button
            type="button"
            className="lc-icon-btn"
            aria-label="重连 MCP"
            onClick={() => void connectMemoryMcp()}
          >
            <RefreshCw size={12} aria-hidden="true" />
          </button>
        </div>

        <div
          style={{
            padding: '10px 11px',
            borderRadius: 10,
            border: '1px solid var(--line)',
            background: 'var(--tint)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600 }}>
              <Plug size={13} style={{ color: 'var(--action)' }} aria-hidden="true" />
              lengchuang-memory
            </span>
            <span className="lc-badge" data-tone={mcpConnected ? 'success' : undefined}>
              {mcpConnected ? `已连接 (${mcpTools.length})` : '未连接'}
            </span>
          </div>
          {mcpError && (
            <div style={{ fontSize: 11, color: 'var(--danger)', marginTop: 6 }}>{mcpError}</div>
          )}
          {mcpConnected && mcpTools.length > 0 && (
            <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {mcpTools.map((t) => (
                <span key={t.name} className="lc-badge" style={{ fontSize: 10.5 }}>
                  {t.name}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Workspace Files */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div className="lc-drawer-section" style={{ borderBottom: 'none', paddingBottom: 6 }}>
          <div className="lc-drawer-label" style={{ marginBottom: 4 }}>
            <span>本地工作区文件</span>
            <button type="button" className="lc-icon-btn" aria-label="刷新文件" onClick={() => void loadFiles()}>
              <RefreshCw size={12} aria-hidden="true" />
            </button>
          </div>
          <div style={{ fontSize: 11, color: 'var(--muted)', wordBreak: 'break-all' }}>{workdir}</div>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: '0 10px 12px' }}>
          {entries.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--muted)', padding: '8px 4px' }}>当前目录为空</div>
          ) : (
            entries.map((item) => (
              <div
                key={item.path}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '5px 6px',
                  borderRadius: 7,
                  fontSize: 12.5,
                }}
              >
                {item.isDir ? (
                  <Folder size={13} style={{ color: 'var(--action)', flexShrink: 0 }} aria-hidden="true" />
                ) : (
                  <File size={13} style={{ color: 'var(--muted)', flexShrink: 0 }} aria-hidden="true" />
                )}
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {item.name}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </aside>
  );
}
