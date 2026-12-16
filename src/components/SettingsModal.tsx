import { useEffect, useRef, useState } from 'react';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { FolderOpen, Keyboard, PlugZap, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { PRISM_FASTAPI_BASE, useAppStore } from '../store/app-store';
import type { ThemeMode } from '../types/prism';

export function SettingsModal() {
  const showSettings = useAppStore((s) => s.showSettings);
  const setShowSettings = useAppStore((s) => s.setShowSettings);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const workdir = useAppStore((s) => s.workdir);
  const setWorkdir = useAppStore((s) => s.setWorkdir);
  const auth = useAppStore((s) => s.auth);
  const customApiBaseUrl = useAppStore((s) => s.customApiBaseUrl);
  const customApiKey = useAppStore((s) => s.customApiKey);
  const setCustomGateway = useAppStore((s) => s.setCustomGateway);
  const syncLiveModels = useAppStore((s) => s.syncLiveModels);
  const connectMemoryMcp = useAppStore((s) => s.connectMemoryMcp);
  const mcpConnected = useAppStore((s) => s.mcpConnected);
  const mcpTools = useAppStore((s) => s.mcpTools);
  const showToast = useAppStore((s) => s.showToast);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const [baseUrlInput, setBaseUrlInput] = useState(customApiBaseUrl);
  const [apiKeyInput, setApiKeyInput] = useState(customApiKey);
  const [reconnecting, setReconnecting] = useState(false);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (showSettings) {
      setBaseUrlInput(customApiBaseUrl);
      setApiKeyInput(customApiKey);
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [showSettings, customApiBaseUrl, customApiKey]);

  const handlePickWorkdir = async () => {
    const selected = await openDialog({
      directory: true,
      multiple: false,
      defaultPath: workdir || undefined,
      title: '选择默认本地工作目录',
    });
    if (typeof selected === 'string' && selected) {
      setWorkdir(selected);
      showToast('success', '默认工作目录已更新');
    }
  };

  const handleSaveGateway = async () => {
    setCustomGateway(baseUrlInput, apiKeyInput);
    await syncLiveModels();
    showToast('success', '通道设置已保存并同步模型列表');
  };

  const handleReconnectMcp = async () => {
    setReconnecting(true);
    try {
      await connectMemoryMcp();
      showToast('info', '已重新检测共享记忆 MCP 连接');
    } finally {
      setReconnecting(false);
    }
  };

  const isMac = navigator.userAgent.toLowerCase().includes('mac');

  return (
    <dialog
      ref={dialogRef}
      className="lc-dialog"
      aria-labelledby="settings-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        setShowSettings(false);
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) setShowSettings(false);
      }}
    >
      <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 id="settings-modal-title" style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
          桌面端设置
        </h2>
        <button type="button" className="lc-icon-btn" onClick={() => setShowSettings(false)} aria-label="关闭设置">
          <X size={16} />
        </button>
      </div>

      <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 18, maxHeight: '72vh', overflowY: 'auto' }}>
        {/* Theme */}
        <div>
          <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8 }}>外观主题</div>
          <div className="lc-seg" role="group" aria-label="外观主题选择">
            {(
              [
                ['light', '浅色暖纸面'],
                ['dark', '深色石墨'],
                ['system', '跟随系统'],
              ] as Array<[ThemeMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                aria-pressed={theme === mode}
                onClick={() => setTheme(mode)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Default workdir */}
        <div>
          <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>本机默认工作目录</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input className="lc-input" value={workdir} readOnly aria-label="当前工作目录" />
            <button type="button" className="lc-btn" onClick={() => void handlePickWorkdir()}>
              <FolderOpen size={14} />
              更改
            </button>
          </div>
        </div>

        {/* Prism Gateway status & optional override */}
        <div style={{ padding: 12, borderRadius: 12, border: '1px solid var(--line)', background: 'var(--tint)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <ShieldCheck size={14} />
              棱创 3 折直连网关
            </span>
            <span className="lc-badge" data-tone={auth.signedIn && auth.apiToken ? 'success' : undefined}>
              {auth.signedIn && auth.apiToken ? `已免密直连 (${auth.apiTokenPrefix || 'sk-***'})` : '未登录'}
            </span>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--muted)', lineHeight: 1.55 }}>
            默认地址：<code>{PRISM_FASTAPI_BASE}</code>。登录棱创 AI 账号后自动获取专属直连令牌，无需手动填写。
          </div>

          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ fontSize: 11.5, color: 'var(--muted)' }}>
              可选：自定义 OpenAI 兼容网关地址（留空使用棱创官方通道）
              <input
                className="lc-input"
                style={{ marginTop: 4 }}
                placeholder={PRISM_FASTAPI_BASE}
                value={baseUrlInput}
                onChange={(e) => setBaseUrlInput(e.target.value)}
              />
            </label>
            <label style={{ fontSize: 11.5, color: 'var(--muted)' }}>
              可选：自定义 API Key（仅加密保存于本机 0600 配置文件）
              <input
                type="password"
                className="lc-input"
                style={{ marginTop: 4 }}
                placeholder="留空则使用棱创免密通道"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
              />
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              {(customApiBaseUrl || customApiKey) && (
                <button
                  type="button"
                  className="lc-btn"
                  onClick={() => {
                    setBaseUrlInput('');
                    setApiKeyInput('');
                    setCustomGateway('', '');
                    void syncLiveModels();
                    showToast('info', '已恢复使用棱创官方 3 折直连通道');
                  }}
                >
                  恢复官方通道
                </button>
              )}
              <button type="button" className="lc-btn lc-btn-primary" onClick={() => void handleSaveGateway()}>
                保存通道配置
              </button>
            </div>
          </div>
        </div>

        {/* MCP status */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--line)' }}>
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <PlugZap size={14} />
              棱创共享记忆 MCP
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
              {mcpConnected ? `已在线挂载 ${mcpTools.length} 个云端记忆工具` : '登录后自动挂载多端共享记忆'}
            </div>
          </div>
          <button type="button" className="lc-btn" onClick={() => void handleReconnectMcp()} disabled={reconnecting}>
            <RefreshCw size={13} className={reconnecting ? 'spin' : undefined} />
            重连检测
          </button>
        </div>

        {/* Shortcut info */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: 'var(--muted)' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Keyboard size={14} />
            全局呼出快捷键
          </span>
          <code style={{ padding: '2px 8px', borderRadius: 6, background: 'var(--tint)', border: '1px solid var(--line)', color: 'var(--ink)' }}>
            {isMac ? 'Option + Space' : 'Alt + Space'}
          </code>
        </div>
      </div>
    </dialog>
  );
}
