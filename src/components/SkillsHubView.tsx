import { useEffect, useState } from 'react';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import {
  Check,
  CloudDownload,
  FolderInput,
  FolderSearch,
  Loader2,
  PlugZap,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { nativeJson, tauriApi } from '../lib/tauri';
import { PRISM_AI_BASE, useAppStore } from '../store/app-store';
import type { CloudSkillItem, DiscoveredLocalSkill } from '../types/prism';

type HubTab = 'installed' | 'market' | 'publish' | 'scan';

const SKILL_TEMPLATE = `---
name: my-custom-skill
description: 用一句话描述这个技能适合什么任务（供 Agent 自动匹配触发）
category: productivity
runtime: local
---

# 我的自定义技能

## 触发场景
当用户需要处理 XXX 任务时自动遵循本工作流。

## 执行步骤
1. 先检查当前工作目录中的相关文件；
2. 按照约定格式输出结构化结果；
3. 完成后向用户汇报关键产物路径。
`;

export function SkillsHubView() {
  const auth = useAppStore((s) => s.auth);
  const installedSkills = useAppStore((s) => s.installedSkills);
  const reloadInstalledSkills = useAppStore((s) => s.reloadInstalledSkills);
  const toggleSkillEnabled = useAppStore((s) => s.toggleSkillEnabled);
  const setPendingPromptDraft = useAppStore((s) => s.setPendingPromptDraft);
  const setNav = useAppStore((s) => s.setNav);
  const setEngine = useAppStore((s) => s.setEngine);
  const mcpConnected = useAppStore((s) => s.mcpConnected);
  const mcpTools = useAppStore((s) => s.mcpTools);
  const mcpError = useAppStore((s) => s.mcpError);
  const connectMemoryMcp = useAppStore((s) => s.connectMemoryMcp);
  const openBrowserLogin = useAppStore((s) => s.openBrowserLogin);
  const showToast = useAppStore((s) => s.showToast);

  const [tab, setTab] = useState<HubTab>('installed');
  const [marketQuery, setMarketQuery] = useState('');
  const [marketItems, setMarketItems] = useState<CloudSkillItem[]>([]);
  const [loadingMarket, setLoadingMarket] = useState(false);
  const [installingSlug, setInstallingSlug] = useState<string | null>(null);

  // Publish state
  const [pubSlug, setPubSlug] = useState('');
  const [pubTitle, setPubTitle] = useState('');
  const [pubDesc, setPubDesc] = useState('');
  const [pubCategory, setPubCategory] = useState('productivity');
  const [pubRuntime, setPubRuntime] = useState<'local' | 'cloud' | 'any'>('local');
  const [pubSkillMd, setPubSkillMd] = useState(SKILL_TEMPLATE);
  const [pubScripts, setPubScripts] = useState<Record<string, string>>({});
  const [publishing, setPublishing] = useState(false);

  // Scan state
  const [discovered, setDiscovered] = useState<DiscoveredLocalSkill[]>([]);
  const [scanning, setScanning] = useState(false);
  const [importingPath, setImportingPath] = useState<string | null>(null);

  const installedSlugSet = new Set(installedSkills.map((s) => s.slug));

  const fetchMarket = async (q = marketQuery) => {
    setLoadingMarket(true);
    try {
      const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
      const headers: Record<string, string> = {};
      if (auth.desktopSessionToken) {
        headers.Authorization = `Bearer ${auth.desktopSessionToken}`;
        headers['X-LC-Desktop-Session'] = auth.desktopSessionToken;
      }
      const data = await nativeJson<{ skills?: CloudSkillItem[] }>({
        method: 'GET',
        url: `${PRISM_AI_BASE}/api/ecosystem/skills${qs}`,
        headers,
      });
      setMarketItems(Array.isArray(data.skills) ? data.skills : []);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '无法加载云端技能广场');
    } finally {
      setLoadingMarket(false);
    }
  };

  const runScan = async () => {
    setScanning(true);
    try {
      const list = await tauriApi.skillsScanExternal();
      setDiscovered(list);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '扫描本机技能失败');
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    if (tab === 'market' && marketItems.length === 0) void fetchMarket('');
    if (tab === 'scan') void runScan();
  }, [tab]);

  const handleInstallCloudSkill = async (slug: string) => {
    setInstallingSlug(slug);
    try {
      const headers: Record<string, string> = {};
      if (auth.desktopSessionToken) {
        headers.Authorization = `Bearer ${auth.desktopSessionToken}`;
        headers['X-LC-Desktop-Session'] = auth.desktopSessionToken;
      }
      const data = await nativeJson<{
        skill: {
          slug: string;
          skillMd: string;
          scripts?: Record<string, string> | null;
        };
      }>({
        method: 'GET',
        url: `${PRISM_AI_BASE}/api/ecosystem/skills?slug=${encodeURIComponent(slug)}&install=1`,
        headers,
      });
      await tauriApi.skillsWritePackage(
        data.skill.slug,
        data.skill.skillMd,
        data.skill.scripts || undefined
      );
      await reloadInstalledSkills();
      showToast('success', `技能 /${slug} 已安装，可在聊天框直接输入 /${slug} 调用`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '安装技能失败');
    } finally {
      setInstallingSlug(null);
    }
  };

  const handleImportLocalFolder = async () => {
    const dir = await openDialog({
      directory: true,
      multiple: false,
      title: '选择包含 SKILL.md 的技能文件夹',
    });
    if (typeof dir !== 'string' || !dir) return;
    try {
      const slug = await tauriApi.skillsImportDir(dir);
      await reloadInstalledSkills();
      showToast('success', `已导入本机技能 /${slug}`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '导入失败，请确认目录内含 SKILL.md');
    }
  };

  const handlePickPublishFolder = async () => {
    const dir = await openDialog({
      directory: true,
      multiple: false,
      title: '读取本地 SKILL.md 目录以发布',
    });
    if (typeof dir !== 'string' || !dir) return;
    try {
      const pkg = await tauriApi.skillsReadFolder(dir);
      setPubSlug(pkg.slug);
      setPubTitle(pkg.title);
      setPubDesc(pkg.description);
      setPubSkillMd(pkg.skillMd);
      setPubScripts(pkg.scripts || {});
      showToast('success', `已加载本地技能 ${pkg.slug}`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '读取目录失败');
    }
  };

  const handlePublishSkill = async () => {
    if (!auth.signedIn || !auth.desktopSessionToken) {
      showToast('error', '请先登录棱创 AI 账号后再发布技能到云端广场');
      return;
    }
    if (!pubSkillMd.trim()) {
      showToast('error', '请填写完整的 SKILL.md 正文');
      return;
    }
    setPublishing(true);
    try {
      const res = await nativeJson<{ skill: { slug: string; title: string } }>({
        method: 'POST',
        url: `${PRISM_AI_BASE}/api/ecosystem/skills`,
        headers: {
          Authorization: `Bearer ${auth.desktopSessionToken}`,
          'X-LC-Desktop-Session': auth.desktopSessionToken,
        },
        body: {
          slug: pubSlug.trim() || undefined,
          title: pubTitle.trim() || undefined,
          description: pubDesc.trim() || undefined,
          category: pubCategory,
          runtime: pubRuntime,
          visibility: 'public',
          skillMd: pubSkillMd,
          scripts: Object.keys(pubScripts).length > 0 ? pubScripts : undefined,
        },
      });
      await tauriApi.skillsWritePackage(
        res.skill.slug,
        pubSkillMd,
        Object.keys(pubScripts).length > 0 ? pubScripts : undefined
      );
      await reloadInstalledSkills();
      showToast('success', `技能「${res.skill.title}」已发布到棱创云端技能广场并同步到本机`);
      setTab('market');
      void fetchMarket('');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '发布失败');
    } finally {
      setPublishing(false);
    }
  };

  const handleImportDiscovered = async (item: DiscoveredLocalSkill) => {
    setImportingPath(item.sourcePath);
    try {
      const slug = await tauriApi.skillsImportDir(item.sourcePath);
      await reloadInstalledSkills();
      await runScan();
      showToast('success', `已导入 /${slug}（来源：${item.sourceLabel}）`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '导入失败');
    } finally {
      setImportingPath(null);
    }
  };

  return (
    <div className="lc-main">
      <header className="lc-topbar" data-tauri-drag-region>
        <div className="lc-topbar-title">技能 &amp; MCP 中心</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="lc-status-pill">
            <span className="lc-dot" data-ok={mcpConnected ? 'true' : 'false'} />
            共享记忆 MCP {mcpConnected ? `在线 (${mcpTools.length})` : '待连接'}
          </span>
          <button type="button" className="lc-btn" onClick={() => void handleImportLocalFolder()}>
            <FolderInput size={14} />
            导入本地目录
          </button>
        </div>
      </header>

      <div className="lc-page">
        <div className="lc-page-inner">
          {/* Sub-tabs */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div className="lc-seg" role="tablist" aria-label="技能中心板块">
              {(
                [
                  ['installed', `已安装 (${installedSkills.length})`],
                  ['market', '云端技能广场'],
                  ['publish', '发布我的技能'],
                  ['scan', '扫描本机 & MCP'],
                ] as Array<[HubTab, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  aria-pressed={tab === id}
                  onClick={() => setTab(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
              遵循标准 <code>SKILL.md</code> 渐进式加载：平时仅注入摘要，命中或 <code>/skill</code> 点名时按需读取全文。
            </div>
          </div>

          {/* Tab 1: Installed & Official 6 */}
          {tab === 'installed' && (
            <div className="lc-grid-2">
              {installedSkills.map((sk) => (
                <div key={sk.slug} className="lc-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                      <span style={{ fontWeight: 600, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {sk.name}
                      </span>
                      {sk.isOfficial && (
                        <span className="lc-badge" data-tone="accent">
                          官方
                        </span>
                      )}
                    </div>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--muted)', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={sk.enabled !== false}
                        onChange={() => toggleSkillEnabled(sk.slug)}
                      />
                      启用
                    </label>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5, flex: 1 }}>
                    {sk.description}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6, borderTop: '1px solid var(--line)' }}>
                    <code style={{ fontSize: 11.5, color: 'var(--muted)' }}>/{sk.slug}</code>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="lc-btn"
                        style={{ padding: '4px 9px', fontSize: 12 }}
                        onClick={() => {
                          setPendingPromptDraft(`/${sk.slug} `);
                          setNav('workspace');
                          setEngine('local');
                        }}
                      >
                        去对话使用
                      </button>
                      {!sk.isOfficial && (
                        <button
                          type="button"
                          className="lc-icon-btn"
                          title="删除此技能"
                          aria-label={`删除 ${sk.slug}`}
                          onClick={async () => {
                            await tauriApi.skillsDelete(sk.slug);
                            await reloadInstalledSkills();
                            showToast('info', `已移除技能 /${sk.slug}`);
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Tab 2: Cloud Skills Market */}
          {tab === 'market' && (
            <>
              <div style={{ display: 'flex', gap: 8 }}>
                <div style={{ position: 'relative', flex: 1 }}>
                  <Search size={14} style={{ position: 'absolute', left: 11, top: 11, color: 'var(--muted)' }} />
                  <input
                    className="lc-input"
                    style={{ paddingLeft: 32 }}
                    placeholder="搜索官方或社区公开的 SKILL.md 技能..."
                    value={marketQuery}
                    onChange={(e) => setMarketQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void fetchMarket(marketQuery);
                    }}
                  />
                </div>
                <button type="button" className="lc-btn" onClick={() => void fetchMarket(marketQuery)} disabled={loadingMarket}>
                  <RefreshCw size={14} className={loadingMarket ? 'spin' : undefined} />
                  搜索
                </button>
              </div>

              {loadingMarket ? (
                <div className="lc-card" style={{ textAlign: 'center', color: 'var(--muted)', padding: 36 }}>
                  <Loader2 size={18} className="spin" /> 正在同步棱创云端技能广场...
                </div>
              ) : marketItems.length === 0 ? (
                <div className="lc-card" style={{ textAlign: 'center', color: 'var(--muted)', padding: 36 }}>
                  暂无匹配的云端技能，可切换到「发布我的技能」上传分享。
                </div>
              ) : (
                <div className="lc-grid-2">
                  {marketItems.map((item) => {
                    const hasInstalled = installedSlugSet.has(item.slug);
                    return (
                      <div key={item.id} className="lc-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <div style={{ fontWeight: 600, fontSize: 14 }}>{item.title}</div>
                          <span className="lc-badge" data-tone={item.isOfficial ? 'accent' : undefined}>
                            {item.isOfficial ? '官方认证' : item.authorName}
                          </span>
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5, flex: 1 }}>
                          {item.description}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 6, borderTop: '1px solid var(--line)' }}>
                          <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                            /{item.slug} · {item.installCount} 次安装
                          </span>
                          <button
                            type="button"
                            className={hasInstalled ? 'lc-btn' : 'lc-btn lc-btn-primary'}
                            style={{ padding: '4px 10px', fontSize: 12 }}
                            disabled={installingSlug === item.slug}
                            onClick={() => void handleInstallCloudSkill(item.slug)}
                          >
                            {installingSlug === item.slug ? (
                              <Loader2 size={13} className="spin" />
                            ) : hasInstalled ? (
                              <Check size={13} />
                            ) : (
                              <CloudDownload size={13} />
                            )}
                            {hasInstalled ? '重新同步' : '一键安装'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* Tab 3: Publish Community Skill */}
          {tab === 'publish' && (
            <div className="lc-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 15 }}>发布自定义 SKILL.md 到棱创技能广场</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                    所有棱创 AI 桌面版与网页用户都可搜索并一键安装你的技能，同名 slug 会更新你自己的版本。
                  </div>
                </div>
                <button type="button" className="lc-btn" onClick={() => void handlePickPublishFolder()}>
                  <FolderInput size={14} />
                  从本地文件夹读取
                </button>
              </div>

              {!auth.signedIn && (
                <div className="lc-error-box" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>发布到云端广场需要先登录棱创 AI 账号。</span>
                  <button type="button" className="lc-btn lc-btn-primary" onClick={() => void openBrowserLogin()}>
                    去登录
                  </button>
                </div>
              )}

              <div className="lc-grid-2">
                <label style={{ fontSize: 12, color: 'var(--muted)' }}>
                  技能标识 (slug，小写字母/数字/连字符)
                  <input
                    className="lc-input"
                    style={{ marginTop: 4 }}
                    placeholder="如 weekly-report-builder"
                    value={pubSlug}
                    onChange={(e) => setPubSlug(e.target.value)}
                  />
                </label>
                <label style={{ fontSize: 12, color: 'var(--muted)' }}>
                  展示标题
                  <input
                    className="lc-input"
                    style={{ marginTop: 4 }}
                    placeholder="如 周报自动整理与汇报助手"
                    value={pubTitle}
                    onChange={(e) => setPubTitle(e.target.value)}
                  />
                </label>
              </div>

              <div className="lc-grid-2">
                <label style={{ fontSize: 12, color: 'var(--muted)' }}>
                  一句话描述
                  <input
                    className="lc-input"
                    style={{ marginTop: 4 }}
                    placeholder="简述技能用途与触发时机"
                    value={pubDesc}
                    onChange={(e) => setPubDesc(e.target.value)}
                  />
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <label style={{ fontSize: 12, color: 'var(--muted)' }}>
                    分类
                    <select className="lc-select" style={{ marginTop: 4 }} value={pubCategory} onChange={(e) => setPubCategory(e.target.value)}>
                      <option value="productivity">效率办公</option>
                      <option value="development">研发编程</option>
                      <option value="research">信息调研</option>
                      <option value="commerce">电商比价</option>
                      <option value="creative">内容创作</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12, color: 'var(--muted)' }}>
                    运行环境
                    <select
                      className="lc-select"
                      style={{ marginTop: 4 }}
                      value={pubRuntime}
                      onChange={(e) => setPubRuntime(e.target.value as 'local' | 'cloud' | 'any')}
                    >
                      <option value="local">本机电脑</option>
                      <option value="cloud">棱创云沙箱</option>
                      <option value="any">本机 + 云端通用</option>
                    </select>
                  </label>
                </div>
              </div>

              <label style={{ fontSize: 12, color: 'var(--muted)' }}>
                SKILL.md 完整正文（含 YAML frontmatter）
                <textarea
                  className="lc-input"
                  rows={12}
                  style={{ marginTop: 4, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12.5, lineHeight: 1.55 }}
                  value={pubSkillMd}
                  onChange={(e) => setPubSkillMd(e.target.value)}
                />
              </label>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                  附属脚本：{Object.keys(pubScripts).length} 个
                </span>
                <button
                  type="button"
                  className="lc-btn lc-btn-primary"
                  disabled={publishing || !auth.signedIn}
                  onClick={() => void handlePublishSkill()}
                >
                  {publishing ? <Loader2 size={14} className="spin" /> : <Upload size={14} />}
                  {publishing ? '正在发布...' : '发布到云端广场'}
                </button>
              </div>
            </div>
          )}

          {/* Tab 4: Scan Local External Skills & MCP Status */}
          {tab === 'scan' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* MCP card */}
              <div className="lc-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <PlugZap size={15} />
                      棱创多端共享记忆 MCP（lengchuang-memory）
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                      与主站网页、Claude Code、Codex 实时互通的 Streamable HTTP MCP 记忆底座。
                    </div>
                  </div>
                  <button type="button" className="lc-btn" onClick={() => void connectMemoryMcp()}>
                    <RefreshCw size={13} />
                    重新握手
                  </button>
                </div>
                {mcpError && <div className="lc-error-box" style={{ marginBottom: 10 }}>{mcpError}</div>}
                {mcpConnected ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {mcpTools.map((t) => (
                      <span key={t.name} className="lc-badge" data-tone="success" title={t.description}>
                        {t.name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                    {auth.signedIn ? '当前未连通，请点击右上角「重新握手」。' : '登录后自动挂载 9 个标准记忆工具。'}
                  </div>
                )}
              </div>

              {/* Scan external local skills */}
              <div className="lc-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <FolderSearch size={15} />
                      扫描本机已有技能目录
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                      自动检索 <code>~/.agents/skills</code>、<code>~/.claude/skills</code>、<code>~/.codex/skills</code>
                    </div>
                  </div>
                  <button type="button" className="lc-btn" onClick={() => void runScan()} disabled={scanning}>
                    <RefreshCw size={13} className={scanning ? 'spin' : undefined} />
                    重新扫描
                  </button>
                </div>

                {discovered.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: 'var(--muted)', padding: '12px 0' }}>
                    未在上述目录发现外部技能，也可点击右上角「导入本地目录」手动选择。
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {discovered.map((item) => (
                      <div
                        key={item.sourcePath}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 12,
                          padding: '10px 12px',
                          borderRadius: 10,
                          border: '1px solid var(--line)',
                          background: 'var(--canvas)',
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontWeight: 600, fontSize: 13 }}>{item.name}</span>
                            <span className="lc-badge">{item.sourceLabel}</span>
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                            {item.description}
                          </div>
                        </div>
                        <button
                          type="button"
                          className={item.alreadyInstalled ? 'lc-btn' : 'lc-btn lc-btn-primary'}
                          style={{ flexShrink: 0, fontSize: 12, padding: '5px 10px' }}
                          disabled={importingPath === item.sourcePath}
                          onClick={() => void handleImportDiscovered(item)}
                        >
                          {item.alreadyInstalled ? '重新导入' : '一键导入'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
