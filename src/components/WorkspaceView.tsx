import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { open } from '@tauri-apps/plugin-dialog';
import { openUrl } from '@tauri-apps/plugin-opener';
import {
  ArrowUp,
  Check,
  ChevronDown,
  Clapperboard,
  Cloud,
  CloudUpload,
  Copy,
  Cpu,
  FolderOpen,
  Laptop,
  Loader2,
  Newspaper,
  PanelRight,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Square,
  Terminal,
  Wand2,
  Wrench,
} from 'lucide-react';
import { PRISM_AI_BASE, useAppStore } from '../store/app-store';
import { formatFriendlyModelError } from '../lib/friendly-error';
import type { ToolCallTrace } from '../types/prism';

const QUICK_PROMPTS = [
  {
    icon: ShoppingBag,
    title: '三平台实时比价',
    desc: '自然语言查棱创现货、京东与淘宝实时报价与采购表',
    prompt: '/prism-smart-shop 帮我对比 1500 元左右适合程序员的静音机械键盘，输出三平台对比表并给采购建议。',
  },
  {
    icon: Newspaper,
    title: '全球热点研报',
    desc: '拉取棱视资讯今日 AI / 科技热点并在本地生成 Markdown 日报',
    prompt: '/prism-news-analyst 拉取今天棱视资讯最新 AI 与科技热点，整理成结构化日报并保存到当前目录 reports/daily.md。',
  },
  {
    icon: FolderOpen,
    title: '整理本机工作目录',
    desc: '只读盘点目录结构并给出可回滚的分类命名归档方案',
    prompt: '/local-office-organizer 请先只读扫描当前工作目录的文件结构与分类，给我一份可回滚的整理方案。',
  },
  {
    icon: CloudUpload,
    title: '本地全栈开发并推云',
    desc: '本机编码自测后一键 SHA-256 增量推云并发布公网链接',
    prompt: '/fullstack-cloud-publisher 在当前目录帮我搭一个带后端数据持久化的轻量 Web 应用，写完自测并准备推云发布。',
  },
  {
    icon: Clapperboard,
    title: 'Seedance 视频分镜',
    desc: '策划 AI 短视频提示词并自动匹配棱视发现 7 大频道',
    prompt: '/prism-video-publisher 帮我策划一条 10 秒科技产品宣传短视频的 Seedance 分镜提示词，并给出棱视发现归类建议。',
  },
  {
    icon: Terminal,
    title: '接入本机 Claude / Codex',
    desc: '让外部 CLI 共享棱创 3 折直连通道与多端共享记忆 MCP',
    prompt: '/cli-memory-bootstrapper 帮我检查本机 Claude Code 和 Codex CLI 配置状态并说明如何一键接入。',
  },
];

function ToolTraceCard({ trace }: { trace: ToolCallTrace }) {
  const [expanded, setExpanded] = useState(false);
  const statusText =
    trace.status === 'running'
      ? '执行中…'
      : trace.status === 'pending_approval'
        ? '等待审批'
        : trace.status === 'completed'
          ? '已完成'
          : trace.status === 'denied'
            ? '已拒绝'
            : '出错';

  return (
    <div className="lc-tool-card">
      <div className="lc-tool-summary" onClick={() => setExpanded((v) => !v)}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
          {trace.status === 'running' ? (
            <Loader2 size={13} className="spin" aria-hidden="true" />
          ) : (
            <Wrench size={13} aria-hidden="true" />
          )}
          <code>{trace.name}</code>
        </span>
        <span className="lc-badge" data-tone={trace.status === 'completed' ? 'success' : undefined}>
          {statusText}
        </span>
      </div>
      {expanded && (
        <div className="lc-tool-body">
          {trace.argsJson && <div>输入：{trace.argsJson}</div>}
          {trace.output && <div style={{ marginTop: 6 }}>输出：{trace.output}</div>}
        </div>
      )}
    </div>
  );
}

export function WorkspaceView() {
  const auth = useAppStore((s) => s.auth);
  const engine = useAppStore((s) => s.engine);
  const setEngine = useAppStore((s) => s.setEngine);
  const models = useAppStore((s) => s.models);
  const selectedModel = useAppStore((s) => s.selectedModel);
  const setSelectedModel = useAppStore((s) => s.setSelectedModel);
  const workdir = useAppStore((s) => s.workdir);
  const linkedCloudProjects = useAppStore((s) => s.linkedCloudProjects);
  const openCloudProject = useAppStore((s) => s.openCloudProject);
  const setWorkdir = useAppStore((s) => s.setWorkdir);
  const sessions = useAppStore((s) => s.sessions);
  const activeSessionId = useAppStore((s) => s.activeSessionId);
  const isStreaming = useAppStore((s) => s.isStreaming);
  const pendingApproval = useAppStore((s) => s.pendingApproval);
  const resolveApproval = useAppStore((s) => s.resolveApproval);
  const sendMessage = useAppStore((s) => s.sendMessage);
  const stopStreaming = useAppStore((s) => s.stopStreaming);
  const installedSkills = useAppStore((s) => s.installedSkills);
  const mcpConnected = useAppStore((s) => s.mcpConnected);
  const mcpTools = useAppStore((s) => s.mcpTools);
  const rightDrawerOpen = useAppStore((s) => s.rightDrawerOpen);
  const setRightDrawerOpen = useAppStore((s) => s.setRightDrawerOpen);
  const setShowPushModal = useAppStore((s) => s.setShowPushModal);
  const setShowAuthModal = useAppStore((s) => s.setShowAuthModal);
  const showToast = useAppStore((s) => s.showToast);
  const pendingPromptDraft = useAppStore((s) => s.pendingPromptDraft);
  const setPendingPromptDraft = useAppStore((s) => s.setPendingPromptDraft);

  const [input, setInput] = useState('');
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [skillMenuOpen, setSkillMenuOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const modelRef = useRef<HTMLDivElement>(null);
  const skillRef = useRef<HTMLDivElement>(null);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;
  const activeModel = models.find((m) => m.id === selectedModel) ?? models[0];
  const enabledSkills = installedSkills.filter((s) => s.enabled !== false);
  const shortWorkdir = workdir ? workdir.split(/[/\\]/).filter(Boolean).pop() || workdir : '选择目录';
  const linkedCloud = workdir ? linkedCloudProjects[workdir] ?? null : null;

  useEffect(() => {
    if (pendingPromptDraft) {
      setInput(pendingPromptDraft);
      setPendingPromptDraft('');
      textareaRef.current?.focus();
    }
  }, [pendingPromptDraft, setPendingPromptDraft]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSession?.messages.length, isStreaming, pendingApproval]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (modelRef.current && !modelRef.current.contains(target)) setModelMenuOpen(false);
      if (skillRef.current && !skillRef.current.contains(target)) setSkillMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const handlePickWorkdir = async () => {
    const selected = await open({ directory: true, multiple: false, defaultPath: workdir || undefined });
    if (typeof selected === 'string' && selected) {
      setWorkdir(selected);
    }
  };

  const handleSubmit = async () => {
    const text = input.trim();
    if (!text || isStreaming) return;
    setInput('');
    await sendMessage(text);
  };

  const handleCopy = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  return (
    <div className="lc-main">
      {/* Clean Topbar */}
      <header className="lc-topbar" data-tauri-drag-region>
        <div className="lc-topbar-title">
          {activeSession ? activeSession.title : '棱创 AI · 本地与云沙箱工作区'}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {linkedCloud && (
            <button
              type="button"
              className="lc-status-pill"
              style={{ cursor: 'pointer', borderColor: 'color-mix(in oklab, var(--action) 40%, var(--line))', color: 'var(--action)' }}
              title={`当前本地文件夹关联云项目「${linkedCloud.title}」，点击切到云服务器查看`}
              onClick={() => openCloudProject(linkedCloud.projectId)}
            >
              <Cloud size={12} />
              已关联云项目：{linkedCloud.title}
            </button>
          )}
          <span className="lc-status-pill" title="lengchuang-memory 共享记忆 MCP 连接状态">
            <span className="lc-dot" data-ok={mcpConnected ? 'true' : 'false'} />
            {mcpConnected ? `共享记忆 MCP (${mcpTools.length} 工具)` : 'MCP 未连接'}
          </span>
          <button
            type="button"
            className="lc-btn-ghost"
            onClick={() => setRightDrawerOpen(!rightDrawerOpen)}
            aria-pressed={rightDrawerOpen}
            title="展开或收起右侧文件与 MCP 面板"
          >
            <PanelRight size={14} aria-hidden="true" />
            工作区面板
          </button>
        </div>
      </header>

      {/* Scrollable Chat or Welcome */}
      <div className="lc-scroll">
        {!activeSession ? (
          <div className="lc-welcome">
            <div className="lc-welcome-head">
              <img src="/logo.png" alt="棱创 AI" className="lc-welcome-logo" />
              <div>
                <h1>棱创 AI 桌面版</h1>
                <p className="lc-welcome-sub">
                  本机直操文件夹与终端 · 可选棱创云沙箱 · 3 折直连 13 款模型 · 共享记忆 MCP
                </p>
              </div>
            </div>

            {!auth.signedIn && (
              <div
                className="lc-card"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                  marginTop: 14,
                }}
              >
                <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                  一键免密登录棱创 AI 账号，自动接通 3 折模型通道（无需手填 Key）与多端共享记忆。
                </div>
                <button
                  type="button"
                  className="lc-btn-cta"
                  onClick={() => setShowAuthModal(true)}
                >
                  登录 / 注册棱创 AI
                </button>
              </div>
            )}

            <div className="lc-quick-grid">
              {QUICK_PROMPTS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.title}
                    type="button"
                    className="lc-quick-card"
                    onClick={() => {
                      setInput(item.prompt);
                      textareaRef.current?.focus();
                    }}
                  >
                    <div className="lc-quick-title">
                      <Icon size={15} style={{ color: 'var(--action)' }} aria-hidden="true" />
                      {item.title}
                    </div>
                    <div className="lc-quick-desc">{item.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="lc-messages">
            {activeSession.messages.map((msg) =>
              msg.role === 'user' ? (
                <div key={msg.id} className="lc-msg-user">
                  {msg.content}
                </div>
              ) : (
                <article key={msg.id} className="lc-msg-assistant">
                  {msg.toolTraces && msg.toolTraces.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {msg.toolTraces.map((tr) => (
                        <ToolTraceCard key={tr.id} trace={tr} />
                      ))}
                    </div>
                  )}

                  {msg.error ? (
                    (() => {
                      const info = formatFriendlyModelError(msg.error);
                      return (
                        <div role="alert" className="lc-error-box">
                          <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 4 }}>
                            {info.title}
                          </div>
                          <div style={{ fontSize: 12.5, lineHeight: 1.6, color: 'var(--ink)' }}>
                            {info.message}
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                            {(info.kind === 'tier' || info.kind === 'quota' || info.kind === 'rate_limit' || info.kind === 'upstream') && (
                              <button
                                type="button"
                                className="lc-btn"
                                style={{ minBlockSize: 28, fontSize: 12 }}
                                onClick={() => {
                                  const fallback =
                                    models.find((m) => m.id.includes('deepseek-v4.1-flash')) ||
                                    models.find((m) => m.id.includes('gemini-2.5-flash')) ||
                                    models.find((m) => m.id !== selectedModel);
                                  if (fallback) {
                                    setSelectedModel(fallback.id);
                                    showToast('success', `已切换为 ${fallback.label}，可直接重新发送`);
                                  }
                                }}
                              >
                                切换轻量模型继续
                              </button>
                            )}
                            {(info.kind === 'credits' || info.kind === 'quota') && (
                              <button
                                type="button"
                                className="lc-btn lc-btn-primary"
                                style={{ minBlockSize: 28, fontSize: 12 }}
                                onClick={() => void openUrl(`${PRISM_AI_BASE}/workspace?view=billing&tab=credits`)}
                              >
                                前往积分充值
                              </button>
                            )}
                            {info.kind === 'tier' && (
                              <button
                                type="button"
                                className="lc-btn lc-btn-primary"
                                style={{ minBlockSize: 28, fontSize: 12 }}
                                onClick={() => void openUrl(`${PRISM_AI_BASE}/workspace?view=billing&tab=plans`)}
                              >
                                查看会员方案
                              </button>
                            )}
                            {info.kind === 'auth' && (
                              <button
                                type="button"
                                className="lc-btn lc-btn-primary"
                                style={{ minBlockSize: 28, fontSize: 12 }}
                                onClick={() => setShowAuthModal(true)}
                              >
                                重新登录
                              </button>
                            )}
                          </div>
                          {info.rawDetail && (
                            <details style={{ marginTop: 8, fontSize: 11.5, color: 'var(--muted)' }}>
                              <summary style={{ cursor: 'pointer', userSelect: 'none' }}>查看技术详情</summary>
                              <div className="lc-error-raw">{info.rawDetail}</div>
                            </details>
                          )}
                        </div>
                      );
                    })()
                  ) : msg.content ? (
                    <div className="lc-md">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                          a: ({ href, children }) => (
                            <a
                              href={href || '#'}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                const raw = (href || '').trim();
                                if (!raw || raw === '#') return;
                                const resolved = /^https?:\/\//i.test(raw)
                                  ? raw
                                  : raw.startsWith('/ai/')
                                    ? `https://www.prism-ai.cn${raw}`
                                    : raw.startsWith('/')
                                      ? `https://www.prism-ai.cn/ai${raw}`
                                      : raw;
                                void openUrl(resolved);
                              }}
                              style={{ color: 'var(--action)', textDecoration: 'underline', cursor: 'pointer' }}
                            >
                              {children}
                            </a>
                          ),
                        }}
                      >
                        {msg.content}
                      </ReactMarkdown>
                    </div>
                  ) : isStreaming ? (
                    <div style={{ fontSize: 13, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Loader2 size={14} className="spin" aria-hidden="true" />
                      思考与执行中…
                    </div>
                  ) : null}

                  {msg.content && !isStreaming && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <button
                        type="button"
                        className="lc-icon-btn"
                        aria-label="复制回复"
                        onClick={() => void handleCopy(msg.id, msg.content)}
                      >
                        {copiedId === msg.id ? (
                          <Check size={13} style={{ color: 'var(--success)' }} aria-hidden="true" />
                        ) : (
                          <Copy size={13} aria-hidden="true" />
                        )}
                      </button>
                      {msg.model && (
                        <span style={{ fontSize: 11, color: 'var(--muted)' }}>{msg.model}</span>
                      )}
                    </div>
                  )}
                </article>
              )
            )}

            {/* Inline Dangerous Command Approval Guardrail */}
            {pendingApproval && (
              <div className="lc-approval-card" role="alertdialog" aria-label="本机命令审批">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 13.5 }}>
                  <ShieldAlert size={16} style={{ color: 'var(--action)' }} aria-hidden="true" />
                  {pendingApproval.summary}
                </div>
                <div className="lc-approval-cmd">{pendingApproval.detail}</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="lc-btn-cta"
                    onClick={() => resolveApproval('allow')}
                  >
                    允许本次执行
                  </button>
                  <button
                    type="button"
                    className="lc-btn-ghost"
                    onClick={() => resolveApproval('allow_session')}
                  >
                    本会话信任普通命令
                  </button>
                  <button
                    type="button"
                    className="lc-btn-ghost"
                    style={{ color: 'var(--danger)' }}
                    onClick={() => resolveApproval('deny')}
                  >
                    拒绝执行
                  </button>
                </div>
              </div>
            )}

            <div ref={endRef} />
          </div>
        )}
      </div>

      {/* Composer */}
      <div className="lc-composer-wrap">
        <div className="lc-composer">
          {/* Dual-Engine & Model Toolbar */}
          <div className="lc-composer-bar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div className="lc-seg" role="group" aria-label="执行环境">
                <button
                  type="button"
                  aria-pressed={engine === 'local'}
                  onClick={() => setEngine('local')}
                >
                  <Laptop size={13} aria-hidden="true" />
                  本机电脑
                </button>
                <button
                  type="button"
                  aria-pressed={engine === 'cloud'}
                  onClick={() => setEngine('cloud')}
                >
                  <Cloud size={13} aria-hidden="true" />
                  棱创云沙箱
                </button>
              </div>

              <button
                type="button"
                className="lc-btn-ghost"
                onClick={() => void handlePickWorkdir()}
                title={workdir || '选择本地工作文件夹'}
                style={{ minBlockSize: 28, fontSize: 12 }}
              >
                <FolderOpen size={13} aria-hidden="true" />
                <span style={{ maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {shortWorkdir}
                </span>
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {/* /skill picker */}
              <div ref={skillRef} style={{ position: 'relative' }}>
                <button
                  type="button"
                  className="lc-btn-ghost"
                  style={{ minBlockSize: 28, fontSize: 12 }}
                  onClick={() => setSkillMenuOpen((v) => !v)}
                >
                  <Wand2 size={13} style={{ color: 'var(--action)' }} aria-hidden="true" />
                  /skill
                </button>
                {skillMenuOpen && (
                  <div className="lc-popover">
                    <div style={{ padding: '4px 8px 6px', fontSize: 11, color: 'var(--muted)' }}>
                      点名激活技能（渐进式按需加载）
                    </div>
                    {enabledSkills.map((sk) => (
                      <button
                        key={sk.slug}
                        type="button"
                        className="lc-popover-item"
                        onClick={() => {
                          setInput((prev) => (prev.trim() ? `/${sk.slug} ${prev}` : `/${sk.slug} `));
                          setSkillMenuOpen(false);
                          textareaRef.current?.focus();
                        }}
                      >
                        <div style={{ fontSize: 12.5, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}>
                          <Sparkles size={12} style={{ color: 'var(--action)' }} aria-hidden="true" />
                          /{sk.slug}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                          {sk.description}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Live Gateway Model Selector */}
              <div ref={modelRef} style={{ position: 'relative' }}>
                <button
                  type="button"
                  className="lc-btn-ghost"
                  style={{ minBlockSize: 28, fontSize: 12 }}
                  onClick={() => setModelMenuOpen((v) => !v)}
                >
                  <Cpu size={13} style={{ color: 'var(--action)' }} aria-hidden="true" />
                  <span>{activeModel?.label || selectedModel}</span>
                  <ChevronDown size={12} aria-hidden="true" />
                </button>
                {modelMenuOpen && (
                  <div className="lc-popover">
                    <div style={{ padding: '4px 8px 6px', fontSize: 11, color: 'var(--muted)' }}>
                      棱创 3 折直连网关 · 实时可用模型 ({models.length})
                    </div>
                    {models.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className="lc-popover-item"
                        data-selected={m.id === selectedModel ? 'true' : 'false'}
                        onClick={() => {
                          setSelectedModel(m.id);
                          setModelMenuOpen(false);
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <span style={{ fontSize: 12.5, fontWeight: 600 }}>{m.label}</span>
                          <span className="lc-badge">{m.badge}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                className="lc-btn-accent"
                style={{ minBlockSize: 28, fontSize: 12, padding: '0 10px' }}
                onClick={() => setShowPushModal(true, linkedCloud?.projectId ?? null)}
              >
                <CloudUpload size={13} aria-hidden="true" />
                {linkedCloud ? '同步推回云端' : '一键推云发布'}
              </button>
            </div>
          </div>

          <div className="lc-composer-input-row">
            <textarea
              ref={textareaRef}
              className="lc-textarea"
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="输入任务指令、粘贴需求，或输入 / 调用技能…（Enter 发送，Shift+Enter 换行）"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
            />
            {isStreaming ? (
              <button
                type="button"
                className="lc-send-btn"
                data-stop="true"
                aria-label="停止生成"
                onClick={() => void stopStreaming()}
              >
                <Square size={14} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                className="lc-send-btn"
                disabled={!input.trim()}
                aria-label="发送消息"
                onClick={() => void handleSubmit()}
              >
                <ArrowUp size={17} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        <div className="lc-disclaimer">棱创 AI 桌面版 · 重要文件变更与终端命令均受本地审批护栏保护</div>
      </div>
    </div>
  );
}
