import { useCallback, useEffect, useState } from 'react';
import { openUrl } from '@tauri-apps/plugin-opener';
import {
  ArrowUpRight,
  Brain,
  ChartNoAxesColumn,
  Check,
  Coins,
  Copy,
  Eye,
  EyeOff,
  Gift,
  HardDrive,
  KeyRound,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  ReceiptText,
  RefreshCw,
  Search,
  Trash2,
  UserCircle2,
  Wallet,
} from 'lucide-react';
import { nativeJson } from '../lib/tauri';
import {
  desktopAuthHeaders,
  PRISM_AI_BASE,
  PRISM_FASTAPI_BASE,
  useAppStore,
} from '../store/app-store';

type ProfileTab = 'wallet' | 'usage' | 'tokens';

interface AccountModelRes {
  account: {
    id: string;
    email: string;
    displayName: string | null;
    avatarUrl?: string | null;
    createdAt: string;
    membershipTier: string;
  } | null;
  counts?: {
    projects: number | string;
    published: number | string;
    bytes: number | string;
  };
}

interface WalletRes {
  wallet: {
    balanceCredits: number;
    frozenCredits: number;
    totalRechargedFen: number;
    totalSpentCredits: number;
    membershipTier: string;
    effectiveTier: string;
    membershipExpiresAt: string | null;
  };
  settings: {
    creditsPerYuan: number;
    trialFreeMode: boolean;
    minCreditsToStart: number;
  };
  ledger: Array<{
    id: string;
    kind: string;
    deltaCredits: number;
    balanceAfter: number;
    remark: string | null;
    createdAt: string;
  }>;
  nextCursor: string | null;
}

interface CreatorWalletRes {
  account?: {
    balanceFen: number;
    frozenFen: number;
    totalEarnedFen: number;
    totalWithdrawnFen: number;
  };
  listedApps?: Array<{ projectId: string; title: string }>;
}

interface UsageRow {
  id: string;
  projectId: string;
  projectTitle: string;
  provider: string;
  model: string;
  status: string;
  inputTokens: number;
  outputTokens: number;
  costCny: string;
  createdAt: string;
}

interface MemoryEntry {
  id: string;
  title: string;
  content: string;
  kind: string;
  agentSource: string;
  projectName?: string | null;
  tags?: string[];
  createdAt: string;
}

const TIER_LABELS: Record<string, string> = {
  free: '基础体验版',
  starter: '启航版',
  pro: '专业版 Pro',
  max: '旗舰版 Max',
  team: '团队版',
  enterprise: '企业版',
};

const LEDGER_LABELS: Record<string, string> = {
  register_bonus: '注册赠分',
  recharge: '积分充值',
  subscription_grant: '会员赠分',
  usage_deduct: '模型扣费',
  admin_adjust: '人工调账',
  refund: '订单退款',
  redeem: '兑换码',
};

function formatBytes(raw: number | string | undefined): string {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = n;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  return `${val.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function resolveAvatarUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  return `${PRISM_AI_BASE}${raw.startsWith('/') ? '' : '/'}${raw}`;
}

export function ProfileView() {
  const auth = useAppStore((s) => s.auth);
  const cloudProjects = useAppStore((s) => s.cloudProjects);
  const openBrowserLogin = useAppStore((s) => s.openBrowserLogin);
  const refreshAuth = useAppStore((s) => s.refreshAuth);
  const updateAccountLocal = useAppStore((s) => s.updateAccountLocal);
  const logout = useAppStore((s) => s.logout);
  const mcpConnected = useAppStore((s) => s.mcpConnected);
  const mcpTools = useAppStore((s) => s.mcpTools);
  const connectMemoryMcp = useAppStore((s) => s.connectMemoryMcp);
  const showToast = useAppStore((s) => s.showToast);

  const [tab, setTab] = useState<ProfileTab>('wallet');
  const [loading, setLoading] = useState(false);

  const [profile, setProfile] = useState<AccountModelRes | null>(null);
  const [wallet, setWallet] = useState<WalletRes | null>(null);
  const [creator, setCreator] = useState<CreatorWalletRes | null>(null);
  const [usageRows, setUsageRows] = useState<UsageRow[]>([]);
  const [usageProjectFilter, setUsageProjectFilter] = useState('');
  const [loadingUsage, setLoadingUsage] = useState(false);

  // Edit nickname
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [savingName, setSavingName] = useState(false);

  // Redeem code
  const [redeemCode, setRedeemCode] = useState('');
  const [redeeming, setRedeeming] = useState(false);

  // Tokens & Memory
  const [showApiToken, setShowApiToken] = useState(false);
  const [showMcpToken, setShowMcpToken] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [memories, setMemories] = useState<MemoryEntry[]>([]);
  const [memoryQuery, setMemoryQuery] = useState('');
  const [loadingMemory, setLoadingMemory] = useState(false);
  const [newMemTitle, setNewMemTitle] = useState('');
  const [newMemContent, setNewMemContent] = useState('');
  const [addingMem, setAddingMem] = useState(false);

  const headers = desktopAuthHeaders(auth.desktopSessionToken);

  const loadCore = useCallback(async () => {
    if (!auth.signedIn || !auth.desktopSessionToken) return;
    setLoading(true);
    try {
      const [pRes, wRes, cRes] = await Promise.allSettled([
        nativeJson<AccountModelRes>({
          method: 'GET',
          url: `${PRISM_AI_BASE}/api/account/model`,
          headers,
        }),
        nativeJson<WalletRes>({
          method: 'GET',
          url: `${PRISM_AI_BASE}/api/account/wallet?limit=25`,
          headers,
        }),
        nativeJson<CreatorWalletRes>({
          method: 'GET',
          url: `${PRISM_AI_BASE}/api/account/creator-wallet`,
          headers,
        }),
      ]);
      if (pRes.status === 'fulfilled') setProfile(pRes.value);
      if (wRes.status === 'fulfilled') {
        setWallet(wRes.value);
        updateAccountLocal({
          balanceCredits: wRes.value.wallet.balanceCredits,
          membershipTier: wRes.value.wallet.effectiveTier,
        });
      }
      if (cRes.status === 'fulfilled') setCreator(cRes.value);
    } finally {
      setLoading(false);
    }
  }, [auth.signedIn, auth.desktopSessionToken]);

  const loadUsage = useCallback(
    async (projectId = usageProjectFilter) => {
      if (!auth.signedIn || !auth.desktopSessionToken) return;
      setLoadingUsage(true);
      try {
        const qs = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
        const res = await nativeJson<{ usage?: UsageRow[] }>({
          method: 'GET',
          url: `${PRISM_AI_BASE}/api/account/usage${qs}`,
          headers,
        });
        setUsageRows(Array.isArray(res.usage) ? res.usage : []);
      } catch {
        setUsageRows([]);
      } finally {
        setLoadingUsage(false);
      }
    },
    [auth.signedIn, auth.desktopSessionToken, usageProjectFilter]
  );

  const loadMemories = useCallback(
    async (q = memoryQuery) => {
      if (!auth.signedIn || !auth.desktopSessionToken) return;
      setLoadingMemory(true);
      try {
        const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}&limit=40` : '?limit=40';
        const res = await nativeJson<{ entries?: MemoryEntry[] }>({
          method: 'GET',
          url: `${PRISM_AI_BASE}/api/agent-memory/entries${qs}`,
          headers,
        });
        setMemories(Array.isArray(res.entries) ? res.entries : []);
      } catch {
        setMemories([]);
      } finally {
        setLoadingMemory(false);
      }
    },
    [auth.signedIn, auth.desktopSessionToken, memoryQuery]
  );

  useEffect(() => {
    if (auth.signedIn) void loadCore();
  }, [auth.signedIn, loadCore]);

  useEffect(() => {
    if (!auth.signedIn) return;
    if (tab === 'usage') void loadUsage(usageProjectFilter);
    if (tab === 'tokens') void loadMemories('');
  }, [tab, auth.signedIn]);

  const handleSaveName = async () => {
    const clean = nameInput.trim();
    if (!clean || !auth.desktopSessionToken) return;
    setSavingName(true);
    try {
      await nativeJson<{ saved: boolean }>({
        method: 'POST',
        url: `${PRISM_AI_BASE}/api/account/model`,
        headers,
        body: { displayName: clean },
      });
      updateAccountLocal({ displayName: clean });
      setEditingName(false);
      showToast('success', '昵称已更新并同步到云端');
      void loadCore();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '修改昵称失败');
    } finally {
      setSavingName(false);
    }
  };

  const handleRedeem = async () => {
    const code = redeemCode.trim();
    if (!code || !auth.desktopSessionToken) return;
    setRedeeming(true);
    try {
      await nativeJson<Record<string, unknown>>({
        method: 'POST',
        url: `${PRISM_AI_BASE}/api/billing/redeem`,
        headers,
        body: { code },
      });
      setRedeemCode('');
      showToast('success', '兑换成功！积分与权益已实时入账');
      await Promise.all([loadCore(), refreshAuth()]);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '兑换码无效或已使用');
    } finally {
      setRedeeming(false);
    }
  };

  const handleAddMemory = async () => {
    if (!newMemTitle.trim() || !newMemContent.trim()) return;
    setAddingMem(true);
    try {
      await nativeJson<{ entry: MemoryEntry }>({
        method: 'POST',
        url: `${PRISM_AI_BASE}/api/agent-memory/entries`,
        headers,
        body: {
          title: newMemTitle.trim(),
          content: newMemContent.trim(),
          agentSource: 'lengchuang',
          kind: 'fact',
        },
      });
      setNewMemTitle('');
      setNewMemContent('');
      showToast('success', '已写入多端共享记忆');
      void loadMemories(memoryQuery);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '写入记忆失败');
    } finally {
      setAddingMem(false);
    }
  };

  const handleDeleteMemory = async (id: string) => {
    try {
      await nativeJson<{ ok: boolean }>({
        method: 'DELETE',
        url: `${PRISM_AI_BASE}/api/agent-memory/entries`,
        headers,
        body: { id },
      });
      setMemories((prev) => prev.filter((item) => item.id !== id));
      showToast('info', '已删除该记忆条目');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '删除记忆失败');
    }
  };

  const copyText = async (key: string, value: string | null | undefined) => {
    if (!value) return;
    await navigator.clipboard.writeText(value).catch(() => {});
    setCopiedKey(key);
    showToast('success', '已复制到剪贴板');
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  };

  const avatarSrc = resolveAvatarUrl(profile?.account?.avatarUrl ?? auth.account?.avatarUrl);
  const displayName = profile?.account?.displayName || auth.account?.displayName || '开发者';
  const tierKey = wallet?.wallet.effectiveTier || auth.account?.membershipTier || 'free';
  const tierLabel = TIER_LABELS[tierKey] || tierKey;

  if (!auth.signedIn) {
    return (
      <div className="lc-main">
        <header className="lc-topbar" data-tauri-drag-region>
          <div className="lc-topbar-title">个人中心</div>
        </header>
        <div className="lc-page">
          <div className="lc-page-inner">
            <div className="lc-card" style={{ textAlign: 'center', padding: '44px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
              <UserCircle2 size={40} style={{ color: 'var(--muted)' }} />
              <h2 style={{ margin: 0, fontSize: 18 }}>登录你的棱创 AI 账号</h2>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)', maxWidth: 420 }}>
                登录后自动同步网页版历史对话、云端项目、积分钱包与流水、模型用量、3 折网关令牌及多端共享记忆。
              </p>
              <button type="button" className="lc-btn-cta" onClick={() => void openBrowserLogin()}>
                前往浏览器一键免密登录
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="lc-main">
      <header className="lc-topbar" data-tauri-drag-region>
        <div className="lc-topbar-title">个人中心 · 账户与云端资产</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="lc-btn"
            onClick={() => void Promise.all([loadCore(), refreshAuth()])}
            disabled={loading}
          >
            <RefreshCw size={13} className={loading ? 'spin' : undefined} />
            刷新数据
          </button>
          <button
            type="button"
            className="lc-btn lc-btn-primary"
            onClick={() => void openUrl(`${PRISM_AI_BASE}/workspace?view=billing&tab=credits`)}
          >
            <Wallet size={13} />
            充值 / 升级会员
            <ArrowUpRight size={13} />
          </button>
        </div>
      </header>

      <div className="lc-page">
        <div className="lc-page-inner">
          {/* Identity & Storage Overview */}
          <div className="lc-grid-2">
            <div className="lc-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div className="lc-avatar lc-avatar-lg">
                  {avatarSrc ? <img src={avatarSrc} alt={displayName} /> : displayName.slice(0, 1).toUpperCase()}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 16, fontWeight: 700 }}>{displayName}</span>
                    <span className="lc-badge" data-tone="accent">
                      {tierLabel}
                    </span>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 2 }}>
                    {profile?.account?.email || auth.account?.email}
                  </div>
                </div>
              </div>

              {editingName ? (
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    className="lc-input"
                    value={nameInput}
                    maxLength={40}
                    onChange={(e) => setNameInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleSaveName();
                      if (e.key === 'Escape') setEditingName(false);
                    }}
                  />
                  <button type="button" className="lc-btn lc-btn-primary" disabled={savingName} onClick={() => void handleSaveName()}>
                    保存
                  </button>
                  <button type="button" className="lc-btn" onClick={() => setEditingName(false)}>
                    取消
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 6, borderTop: '1px solid var(--line)' }}>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="lc-btn"
                      style={{ fontSize: 12, padding: '4px 9px' }}
                      onClick={() => {
                        setNameInput(displayName);
                        setEditingName(true);
                      }}
                    >
                      <Pencil size={12} />
                      修改昵称
                    </button>
                    <button
                      type="button"
                      className="lc-btn"
                      style={{ fontSize: 12, padding: '4px 9px' }}
                      onClick={() => void openUrl(`${PRISM_AI_BASE}/workspace?view=profile`)}
                    >
                      网页完整资料 <ArrowUpRight size={12} />
                    </button>
                  </div>
                  <button
                    type="button"
                    className="lc-btn"
                    style={{ fontSize: 12, padding: '4px 9px', color: 'var(--danger)' }}
                    onClick={logout}
                  >
                    <LogOut size={12} />
                    退出登录
                  </button>
                </div>
              )}
            </div>

            <div className="lc-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                <HardDrive size={15} />
                云端项目与源码存储
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                <div className="lc-stat-box">
                  <div className="lc-stat-label">云端项目</div>
                  <div className="lc-stat-value">{profile?.counts?.projects ?? cloudProjects.length}</div>
                </div>
                <div className="lc-stat-box">
                  <div className="lc-stat-label">已发布公网</div>
                  <div className="lc-stat-value">{profile?.counts?.published ?? '—'}</div>
                </div>
                <div className="lc-stat-box">
                  <div className="lc-stat-label">版本存储</div>
                  <div className="lc-stat-value" style={{ fontSize: 16 }}>
                    {formatBytes(profile?.counts?.bytes)}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Sub-tabs */}
          <div className="lc-seg" role="tablist" aria-label="个人中心板块" style={{ alignSelf: 'flex-start' }}>
            {(
              [
                ['wallet', '积分钱包与流水'],
                ['usage', '模型用量与收益'],
                ['tokens', 'API Token 与共享记忆'],
              ] as Array<[ProfileTab, string]>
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

          {/* Tab 1: Wallet & Ledger */}
          {tab === 'wallet' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="lc-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ fontWeight: 600, fontSize: 14.5, display: 'flex', alignItems: 'center', gap: 7 }}>
                    <Coins size={16} />
                    积分钱包与会员权益
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="lc-btn"
                      onClick={() => void openUrl(`${PRISM_AI_BASE}/workspace?view=billing&tab=plans`)}
                    >
                      查看会员方案 <ArrowUpRight size={12} />
                    </button>
                    <button
                      type="button"
                      className="lc-btn lc-btn-primary"
                      onClick={() => void openUrl(`${PRISM_AI_BASE}/workspace?view=billing&tab=credits`)}
                    >
                      积分充值 <ArrowUpRight size={12} />
                    </button>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10 }}>
                  <div className="lc-stat-box">
                    <div className="lc-stat-label">可用积分</div>
                    <div className="lc-stat-value">
                      {(wallet?.wallet.balanceCredits ?? auth.account?.balanceCredits ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="lc-stat-box">
                    <div className="lc-stat-label">当前会员</div>
                    <div className="lc-stat-value" style={{ fontSize: 15 }}>
                      {tierLabel}
                    </div>
                  </div>
                  <div className="lc-stat-box">
                    <div className="lc-stat-label">累计消耗</div>
                    <div className="lc-stat-value">
                      {(wallet?.wallet.totalSpentCredits ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="lc-stat-box">
                    <div className="lc-stat-label">累计充值</div>
                    <div className="lc-stat-value">
                      ¥{((wallet?.wallet.totalRechargedFen ?? 0) / 100).toFixed(2)}
                    </div>
                  </div>
                </div>

                {/* Direct redeem code */}
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', paddingTop: 10, borderTop: '1px solid var(--line)' }}>
                  <Gift size={15} style={{ color: 'var(--action)', flexShrink: 0 }} />
                  <input
                    className="lc-input"
                    placeholder="输入棱创积分或会员兑换码，即时入账…"
                    value={redeemCode}
                    onChange={(e) => setRedeemCode(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleRedeem();
                    }}
                  />
                  <button
                    type="button"
                    className="lc-btn lc-btn-primary"
                    disabled={redeeming || !redeemCode.trim()}
                    onClick={() => void handleRedeem()}
                    style={{ flexShrink: 0 }}
                  >
                    {redeeming ? '兑换中…' : '立即兑换'}
                  </button>
                </div>
              </div>

              {/* Ledger table */}
              <div className="lc-card">
                <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <ReceiptText size={15} />
                  近期积分变动流水 ({wallet?.ledger.length ?? 0})
                </div>
                {!wallet || wallet.ledger.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>暂无积分变动记录。</div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table className="lc-table">
                      <thead>
                        <tr>
                          <th>时间</th>
                          <th>类型</th>
                          <th>说明</th>
                          <th style={{ textAlign: 'right' }}>变动</th>
                          <th style={{ textAlign: 'right' }}>余额</th>
                        </tr>
                      </thead>
                      <tbody>
                        {wallet.ledger.map((row) => (
                          <tr key={row.id}>
                            <td style={{ whiteSpace: 'nowrap', color: 'var(--muted)' }}>{formatDate(row.createdAt)}</td>
                            <td>
                              <span className="lc-badge">{LEDGER_LABELS[row.kind] || row.kind}</span>
                            </td>
                            <td>{row.remark || '系统记录'}</td>
                            <td
                              style={{
                                textAlign: 'right',
                                fontWeight: 600,
                                color: row.deltaCredits >= 0 ? 'var(--success)' : 'var(--ink)',
                              }}
                            >
                              {row.deltaCredits >= 0 ? `+${row.deltaCredits}` : row.deltaCredits}
                            </td>
                            <td style={{ textAlign: 'right', color: 'var(--muted)' }}>
                              {row.balanceAfter.toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Tab 2: Usage & Creator Earnings */}
          {tab === 'usage' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="lc-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>创作者应用变现收益</div>
                  <button
                    type="button"
                    className="lc-btn"
                    style={{ fontSize: 12 }}
                    onClick={() => void openUrl(`${PRISM_AI_BASE}/workspace?view=profile`)}
                  >
                    提现与明细 <ArrowUpRight size={12} />
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10 }}>
                  <div className="lc-stat-box">
                    <div className="lc-stat-label">可提现收益</div>
                    <div className="lc-stat-value">
                      ¥{((creator?.account?.balanceFen ?? 0) / 100).toFixed(2)}
                    </div>
                  </div>
                  <div className="lc-stat-box">
                    <div className="lc-stat-label">累计创收</div>
                    <div className="lc-stat-value">
                      ¥{((creator?.account?.totalEarnedFen ?? 0) / 100).toFixed(2)}
                    </div>
                  </div>
                  <div className="lc-stat-box">
                    <div className="lc-stat-label">已提现</div>
                    <div className="lc-stat-value">
                      ¥{((creator?.account?.totalWithdrawnFen ?? 0) / 100).toFixed(2)}
                    </div>
                  </div>
                  <div className="lc-stat-box">
                    <div className="lc-stat-label">已上架应用</div>
                    <div className="lc-stat-value">{creator?.listedApps?.length ?? 0}</div>
                  </div>
                </div>
              </div>

              <div className="lc-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
                  <div style={{ fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <ChartNoAxesColumn size={15} />
                    云端模型调用用量明细
                  </div>
                  <select
                    className="lc-select"
                    style={{ width: 220 }}
                    value={usageProjectFilter}
                    onChange={(e) => {
                      const next = e.target.value;
                      setUsageProjectFilter(next);
                      void loadUsage(next);
                    }}
                  >
                    <option value="">全部项目</option>
                    {cloudProjects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>

                {loadingUsage ? (
                  <div style={{ textAlign: 'center', padding: 24, color: 'var(--muted)' }}>
                    <Loader2 size={16} className="spin" /> 加载用量中…
                  </div>
                ) : usageRows.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>暂无云端项目调用记录。</div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table className="lc-table">
                      <thead>
                        <tr>
                          <th>时间</th>
                          <th>项目</th>
                          <th>模型</th>
                          <th style={{ textAlign: 'right' }}>输入 / 输出 Token</th>
                          <th style={{ textAlign: 'right' }}>费用 (CNY)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {usageRows.map((u) => (
                          <tr key={u.id}>
                            <td style={{ whiteSpace: 'nowrap', color: 'var(--muted)' }}>{formatDate(u.createdAt)}</td>
                            <td>{u.projectTitle}</td>
                            <td>
                              <code>{u.model}</code>
                            </td>
                            <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                              {(u.inputTokens || 0).toLocaleString()} / {(u.outputTokens || 0).toLocaleString()}
                            </td>
                            <td style={{ textAlign: 'right' }}>¥{Number(u.costCny || 0).toFixed(4)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Tab 3: API Token & Shared Memory Entries */}
          {tab === 'tokens' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="lc-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <KeyRound size={15} />
                    我的 3 折模型网关 &amp; 共享记忆 MCP 令牌
                  </div>
                  <button type="button" className="lc-btn" onClick={() => void connectMemoryMcp()}>
                    <RefreshCw size={12} />
                    检测 MCP ({mcpConnected ? `${mcpTools.length} 工具在线` : '未连接'})
                  </button>
                </div>

                <div className="lc-grid-2">
                  <div style={{ padding: 12, borderRadius: 10, border: '1px solid var(--line)', background: 'var(--canvas)' }}>
                    <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>3 折 OpenAI 兼容网关</div>
                    <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 6 }}>
                      Base URL：<code>{auth.apiBaseUrl || PRISM_FASTAPI_BASE}</code>
                    </div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <code style={{ flex: 1, fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', background: 'var(--tint)', padding: '5px 8px', borderRadius: 6 }}>
                        {showApiToken
                          ? auth.apiToken || '未获取到令牌'
                          : auth.apiToken
                            ? `${auth.apiToken.slice(0, 10)}••••••••••••••••••••`
                            : '未获取到令牌'}
                      </code>
                      <button type="button" className="lc-icon-btn" onClick={() => setShowApiToken((v) => !v)} aria-label="显示或隐藏 API Token">
                        {showApiToken ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                      <button type="button" className="lc-icon-btn" onClick={() => void copyText('api', auth.apiToken)} aria-label="复制 API Token">
                        {copiedKey === 'api' ? <Check size={14} style={{ color: 'var(--success)' }} /> : <Copy size={14} />}
                      </button>
                    </div>
                  </div>

                  <div style={{ padding: 12, borderRadius: 10, border: '1px solid var(--line)', background: 'var(--canvas)' }}>
                    <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>多端共享记忆 MCP</div>
                    <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 6 }}>
                      Endpoint：<code>{auth.mcpMemoryUrl}</code>
                    </div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <code style={{ flex: 1, fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', background: 'var(--tint)', padding: '5px 8px', borderRadius: 6 }}>
                        {showMcpToken
                          ? auth.mcpMemoryToken || '未获取到令牌'
                          : auth.mcpMemoryToken
                            ? `${auth.mcpMemoryToken.slice(0, 10)}••••••••••••••••••••`
                            : '未获取到令牌'}
                      </code>
                      <button type="button" className="lc-icon-btn" onClick={() => setShowMcpToken((v) => !v)} aria-label="显示或隐藏 MCP Token">
                        {showMcpToken ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                      <button type="button" className="lc-icon-btn" onClick={() => void copyText('mcp', auth.mcpMemoryToken)} aria-label="复制 MCP Token">
                        {copiedKey === 'mcp' ? <Check size={14} style={{ color: 'var(--success)' }} /> : <Copy size={14} />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Cloud shared memory entries */}
              <div className="lc-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Brain size={15} />
                    多端共享记忆库 ({memories.length})
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      className="lc-input"
                      style={{ width: 220 }}
                      placeholder="搜索云端记忆条目…"
                      value={memoryQuery}
                      onChange={(e) => setMemoryQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void loadMemories(memoryQuery);
                      }}
                    />
                    <button type="button" className="lc-btn" onClick={() => void loadMemories(memoryQuery)} disabled={loadingMemory}>
                      <Search size={13} />
                    </button>
                  </div>
                </div>

                {/* Quick append */}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    className="lc-input"
                    style={{ width: 200 }}
                    placeholder="新记忆标题（如：代码规范）"
                    value={newMemTitle}
                    onChange={(e) => setNewMemTitle(e.target.value)}
                  />
                  <input
                    className="lc-input"
                    style={{ flex: 1, minWidth: 220 }}
                    placeholder="输入希望桌面端、网页版、Claude/Codex 共同记住的偏好或背景…"
                    value={newMemContent}
                    onChange={(e) => setNewMemContent(e.target.value)}
                  />
                  <button
                    type="button"
                    className="lc-btn lc-btn-primary"
                    disabled={addingMem || !newMemTitle.trim() || !newMemContent.trim()}
                    onClick={() => void handleAddMemory()}
                  >
                    <Plus size={13} />
                    存入记忆
                  </button>
                </div>

                {loadingMemory ? (
                  <div style={{ textAlign: 'center', padding: 20, color: 'var(--muted)' }}>
                    <Loader2 size={15} className="spin" /> 同步共享记忆中…
                  </div>
                ) : memories.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>暂无共享记忆条目。</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {memories.map((m) => (
                      <div
                        key={m.id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          border: '1px solid var(--line)',
                          background: 'var(--canvas)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: 12,
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 600, fontSize: 13 }}>{m.title}</span>
                            <span className="lc-badge">{m.agentSource}</span>
                            <span className="lc-badge">{m.kind}</span>
                            <span style={{ fontSize: 11, color: 'var(--muted)' }}>{formatDate(m.createdAt)}</span>
                          </div>
                          <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 4, whiteSpace: 'pre-wrap' }}>
                            {m.content}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="lc-icon-btn"
                          title="删除记忆"
                          aria-label={`删除 ${m.title}`}
                          onClick={() => void handleDeleteMemory(m.id)}
                        >
                          <Trash2 size={13} />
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
