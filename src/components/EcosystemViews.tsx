import { useEffect, useState } from 'react';
import { openUrl } from '@tauri-apps/plugin-opener';
import {
  ArrowUpRight,
  Bot,
  CheckCircle2,
  ExternalLink,
  Film,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Newspaper,
  RefreshCw,
  Search,
  Send,
  ShoppingBag,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-react';
import { nativeJson, tauriApi } from '../lib/tauri';
import { desktopAuthHeaders, PRISM_AI_BASE, useAppStore } from '../store/app-store';
import type { ExternalCliStatus } from '../types/prism';

interface MallProductItem {
  sku: string;
  name: string;
  category: string;
  priceYuan: string;
  stock: number | null;
  productUrl: string;
}

interface ExternalCompareOffer {
  platform: 'jd' | 'taobao';
  platformLabel: string;
  title: string;
  priceText: string;
  originalPriceText?: string;
  couponText?: string;
  priceNote: string;
  url: string;
  merchant?: string;
}

interface AiShopCompareResult {
  query: string;
  aiAdvice: string;
  mallItems: MallProductItem[];
  jdOffers: ExternalCompareOffer[];
  taobaoOffers: ExternalCompareOffer[];
  disclaimer: string;
}

interface PrismNewsItem {
  id: string;
  title: string;
  summary: string;
  category: string;
  source: string;
  publishedAt: string;
  url: string;
}

interface PrismNewsDigest {
  items: PrismNewsItem[];
  categories: string[];
  dailySummary: string | null;
  portalUrl: string;
  fetchedAt: string;
}

/* ── 1. 棱创商城（AI 三平台比价） ────────────────────────────────────────── */
export function PrismMallView() {
  const auth = useAppStore((s) => s.auth);
  const setPendingPromptDraft = useAppStore((s) => s.setPendingPromptDraft);
  const setNav = useAppStore((s) => s.setNav);
  const setEngine = useAppStore((s) => s.setEngine);
  const showToast = useAppStore((s) => s.showToast);

  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AiShopCompareResult | null>(null);

  const runCompare = async (text = prompt) => {
    const q = text.trim();
    if (!q) return;
    setLoading(true);
    try {
      const headers: Record<string, string> = {};
      if (auth.desktopSessionToken) {
        headers.Authorization = `Bearer ${auth.desktopSessionToken}`;
        headers['X-LC-Desktop-Session'] = auth.desktopSessionToken;
      }
      const data = await nativeJson<AiShopCompareResult>({
        method: 'POST',
        url: `${PRISM_AI_BASE}/api/ecosystem/mall/ai-shop`,
        headers,
        body: { prompt: q },
        timeoutMs: 45_000,
      });
      setResult(data);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '三平台比价查询失败');
    } finally {
      setLoading(false);
    }
  };

  const sendToAgent = () => {
    if (!result) return;
    const summaryLines = [
      `/prism-smart-shop 请根据以下棱创三平台比价结果，为我做深度选型对比并在当前工作目录生成一份 Markdown 选购报告：`,
      `需求：${prompt}`,
      `AI 导购建议：${result.aiAdvice}`,
      `棱创自有现货：${result.mallItems.slice(0, 4).map((i) => `${i.name} (¥${i.priceYuan})`).join('；') || '无'}`,
      `京东比价：${result.jdOffers.slice(0, 4).map((i) => `${i.title} (${i.priceText})`).join('；') || '无'}`,
      `淘宝比价：${result.taobaoOffers.slice(0, 4).map((i) => `${i.title} (${i.priceText})`).join('；') || '无'}`,
    ].join('\n');
    setPendingPromptDraft(summaryLines);
    setNav('workspace');
    setEngine('local');
  };

  return (
    <div className="lc-main">
      <header className="lc-topbar" data-tauri-drag-region>
        <div className="lc-topbar-title">棱创商城 · AI 三平台自然语言比价</div>
        <div style={{ display: 'flex', gap: 8 }}>
          {result && (
            <button type="button" className="lc-btn" onClick={sendToAgent}>
              <Send size={13} />
              发回本地 Agent 生成选购报告
            </button>
          )}
          <button
            type="button"
            className="lc-btn"
            onClick={() => void openUrl(auth.ssoUrls.mallUrl || 'https://www.prism-ai.cn/mall/')}
          >
            <ExternalLink size={13} />
            打开棱创商城
          </button>
        </div>
      </header>

      <div className="lc-page">
        <div className="lc-page-inner">
          <div className="lc-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', gap: 7 }}>
              <ShoppingBag size={16} />
              一句话同时比价：棱创现货 + 京东 + 淘宝
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="lc-input"
                placeholder="例如：预算 500 元左右，通勤降噪蓝牙耳机，续航长一点..."
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void runCompare();
                }}
              />
              <button
                type="button"
                className="lc-btn lc-btn-primary"
                disabled={loading || !prompt.trim()}
                onClick={() => void runCompare()}
                style={{ flexShrink: 0 }}
              >
                {loading ? <Loader2 size={14} className="spin" /> : <Search size={14} />}
                {loading ? '比价中...' : 'AI 三平台比价'}
              </button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {['300元以内机械键盘，静音红轴', '适合出差的氮化镓 100W 充电器', '夏季透气男士运动短袖'].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  className="lc-btn"
                  style={{ fontSize: 11.5, padding: '3px 9px' }}
                  onClick={() => {
                    setPrompt(sample);
                    void runCompare(sample);
                  }}
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>

          {result && (
            <>
              {result.aiAdvice && (
                <div className="lc-card" style={{ borderLeft: '3px solid var(--action)' }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--action)', marginBottom: 4 }}>
                    AI 导购结论
                  </div>
                  <div style={{ fontSize: 13.5, lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>
                    {result.aiAdvice}
                  </div>
                </div>
              )}

              {/* Prism Mall */}
              {result.mallItems.length > 0 && (
                <div className="lc-card">
                  <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 10 }}>
                    棱创商城自有现货 ({result.mallItems.length})
                  </div>
                  <div className="lc-grid-2">
                    {result.mallItems.map((item) => (
                      <div key={item.sku} style={{ padding: 12, borderRadius: 10, border: '1px solid var(--line)', background: 'var(--canvas)' }}>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{item.name}</div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                          <span style={{ fontWeight: 700, color: 'var(--action)' }}>¥{item.priceYuan}</span>
                          <button
                            type="button"
                            className="lc-btn"
                            style={{ padding: '3px 8px', fontSize: 11.5 }}
                            onClick={() => void openUrl(item.productUrl)}
                          >
                            去下单 <ArrowUpRight size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* JD + Taobao */}
              <div className="lc-grid-2">
                <div className="lc-card">
                  <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 10 }}>
                    京东比价 ({result.jdOffers.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {result.jdOffers.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>暂无京东候选条目</div>
                    ) : (
                      result.jdOffers.map((o, idx) => (
                        <div key={`jd-${idx}`} style={{ padding: 10, borderRadius: 9, border: '1px solid var(--line)', background: 'var(--canvas)' }}>
                          <div style={{ fontSize: 12.5, fontWeight: 500, lineHeight: 1.45 }}>{o.title}</div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
                            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--action)' }}>
                              {o.priceText} {o.couponText ? `· ${o.couponText}` : ''}
                            </span>
                            <button
                              type="button"
                              className="lc-btn"
                              style={{ padding: '3px 8px', fontSize: 11.5 }}
                              onClick={() => void openUrl(o.url)}
                            >
                              直达 <ArrowUpRight size={12} />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="lc-card">
                  <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 10 }}>
                    淘宝比价 ({result.taobaoOffers.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {result.taobaoOffers.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>暂无淘宝候选条目</div>
                    ) : (
                      result.taobaoOffers.map((o, idx) => (
                        <div key={`tb-${idx}`} style={{ padding: 10, borderRadius: 9, border: '1px solid var(--line)', background: 'var(--canvas)' }}>
                          <div style={{ fontSize: 12.5, fontWeight: 500, lineHeight: 1.45 }}>{o.title}</div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
                            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--action)' }}>
                              {o.priceText} {o.couponText ? `· ${o.couponText}` : ''}
                            </span>
                            <button
                              type="button"
                              className="lc-btn"
                              style={{ padding: '3px 8px', fontSize: 11.5 }}
                              onClick={() => void openUrl(o.url)}
                            >
                              直达 <ArrowUpRight size={12} />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {result.disclaimer && (
                <div style={{ fontSize: 11.5, color: 'var(--muted)', textAlign: 'center' }}>
                  {result.disclaimer}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── 2. 棱视资讯（全球热点速览） ────────────────────────────────────────── */
export function PrismNewsView() {
  const auth = useAppStore((s) => s.auth);
  const setPendingPromptDraft = useAppStore((s) => s.setPendingPromptDraft);
  const setNav = useAppStore((s) => s.setNav);
  const setEngine = useAppStore((s) => s.setEngine);
  const showToast = useAppStore((s) => s.showToast);

  const [query, setQuery] = useState('');
  const [digest, setDigest] = useState<PrismNewsDigest | null>(null);
  const [loading, setLoading] = useState(false);

  const loadNews = async (q = query, refresh = false) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (refresh) params.set('refresh', '1');
      const qs = params.toString() ? `?${params.toString()}` : '';
      const data = await nativeJson<PrismNewsDigest>({
        method: 'GET',
        url: `${PRISM_AI_BASE}/api/ecosystem/news${qs}`,
      });
      setDigest(data);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '加载棱视资讯失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadNews('', false);
  }, []);

  const analyzeInAgent = (item?: PrismNewsItem) => {
    if (item) {
      setPendingPromptDraft(
        `/prism-news-analyst 请结合这条棱视热点为我深度拆解背景、影响与机会，并在当前工作目录保存为 Markdown 研报：\n标题：${item.title}\n摘要：${item.summary}\n来源：${item.source} (${item.url})`
      );
    } else if (digest) {
      const top = digest.items
        .slice(0, 8)
        .map((i, idx) => `${idx + 1}. [${i.category}] ${i.title} — ${i.summary}`)
        .join('\n');
      setPendingPromptDraft(
        `/prism-news-analyst 请基于以下今日棱视热点，提炼一份结构化早报与行业洞察，并保存到本地工作目录：\n${top}`
      );
    }
    setNav('workspace');
    setEngine('local');
  };

  return (
    <div className="lc-main">
      <header className="lc-topbar" data-tauri-drag-region>
        <div className="lc-topbar-title">棱视资讯 · 全球科技与产业热点速览</div>
        <div style={{ display: 'flex', gap: 8 }}>
          {digest && digest.items.length > 0 && (
            <button type="button" className="lc-btn" onClick={() => analyzeInAgent()}>
              <Send size={13} />
              一键生成本地研报
            </button>
          )}
          <button
            type="button"
            className="lc-btn"
            onClick={() => void openUrl(auth.ssoUrls.newsUrl || 'https://www.prism-ai.cn/prism_news/')}
          >
            <ExternalLink size={13} />
            打开棱视完整版
          </button>
        </div>
      </header>

      <div className="lc-page">
        <div className="lc-page-inner">
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="lc-input"
              placeholder="按关键词筛选全球科技、AI、财经快讯..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void loadNews(query, false);
              }}
            />
            <button type="button" className="lc-btn" onClick={() => void loadNews(query, true)} disabled={loading}>
              <RefreshCw size={14} className={loading ? 'spin' : undefined} />
              刷新
            </button>
          </div>

          {digest?.dailySummary && (
            <div className="lc-card" style={{ borderLeft: '3px solid var(--action)' }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--action)', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Newspaper size={14} />
                今日热点导读
              </div>
              <div style={{ fontSize: 13.5, lineHeight: 1.65 }}>{digest.dailySummary}</div>
            </div>
          )}

          {loading && !digest ? (
            <div className="lc-card" style={{ textAlign: 'center', color: 'var(--muted)', padding: 36 }}>
              <Loader2 size={18} className="spin" /> 正在获取棱视全球快讯...
            </div>
          ) : (
            <div className="lc-grid-2">
              {(digest?.items || []).map((item) => (
                <article key={item.id} className="lc-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span className="lc-badge" data-tone="accent">
                      {item.category}
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--muted)' }}>{item.source}</span>
                  </div>
                  <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600, lineHeight: 1.45 }}>
                    {item.title}
                  </h3>
                  <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.55, flex: 1 }}>
                    {item.summary}
                  </p>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 6, borderTop: '1px solid var(--line)' }}>
                    <button
                      type="button"
                      className="lc-btn"
                      style={{ padding: '4px 9px', fontSize: 11.5 }}
                      onClick={() => analyzeInAgent(item)}
                    >
                      <Bot size={12} />
                      交给 Agent 拆解
                    </button>
                    <button
                      type="button"
                      className="lc-btn"
                      style={{ padding: '4px 9px', fontSize: 11.5 }}
                      onClick={() => void openUrl(item.url)}
                    >
                      原文 <ArrowUpRight size={12} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface VideoModelItem {
  id: string;
  displayName: string;
  creditsPerVideo: number;
  defaultResolution?: string;
  defaultDuration?: number;
}

interface VideoHistoryItem {
  id: string;
  modelDisplayName: string;
  prompt: string;
  resolution: string;
  duration: number;
  videoUrl: string | null;
  status: string;
  createdAt: string;
}

interface ImageModelItem {
  id: string;
  displayName: string;
  creditsPerImage: number;
  defaultSize?: string;
}

interface ImageHistoryItem {
  id: string;
  modelDisplayName: string;
  prompt: string;
  size: string;
  imageUrl: string;
  status: string;
  createdAt: string;
}

function resolvePrismMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('/ai/')) return `https://www.prism-ai.cn${url}`;
  return `${PRISM_AI_BASE}${url.startsWith('/') ? '' : '/'}${url}`;
}

/* ── 3. AI 创意工坊（视频 / 生图）& 外部 CLI 协同 ──────────────────────────── */
export function PrismStudioView() {
  const auth = useAppStore((s) => s.auth);
  const redeemTicket = useAppStore((s) => s.redeemTicket);
  const openBrowserLogin = useAppStore((s) => s.openBrowserLogin);
  const setPendingPromptDraft = useAppStore((s) => s.setPendingPromptDraft);
  const setNav = useAppStore((s) => s.setNav);
  const setEngine = useAppStore((s) => s.setEngine);
  const showToast = useAppStore((s) => s.showToast);

  const [tab, setTab] = useState<'videos' | 'images' | 'cli'>('videos');

  // Video Studio state
  const [videoModels, setVideoModels] = useState<VideoModelItem[]>([]);
  const [videoModelId, setVideoModelId] = useState('');
  const [videoPrompt, setVideoPrompt] = useState('');
  const [videoHistory, setVideoHistory] = useState<VideoHistoryItem[]>([]);
  const [loadingVideos, setLoadingVideos] = useState(false);
  const [generatingVideo, setGeneratingVideo] = useState(false);

  // Image Studio state
  const [imageModels, setImageModels] = useState<ImageModelItem[]>([]);
  const [imageModelId, setImageModelId] = useState('');
  const [imagePrompt, setImagePrompt] = useState('');
  const [imageHistory, setImageHistory] = useState<ImageHistoryItem[]>([]);
  const [loadingImages, setLoadingImages] = useState(false);
  const [generatingImage, setGeneratingImage] = useState(false);

  // External CLI state
  const [clis, setClis] = useState<ExternalCliStatus[]>([]);
  const [loadingCli, setLoadingCli] = useState(false);
  const [bootstrapping, setBootstrapping] = useState<'claude' | 'codex' | null>(null);
  const [manualTicket, setManualTicket] = useState('');
  const [redeeming, setRedeeming] = useState(false);

  const headers = desktopAuthHeaders(auth.desktopSessionToken);

  const loadVideos = async () => {
    setLoadingVideos(true);
    try {
      const [mRes, hRes] = await Promise.allSettled([
        nativeJson<{ models?: VideoModelItem[] }>({
          method: 'GET',
          url: `${PRISM_AI_BASE}/api/video-studio/models`,
          headers,
        }),
        nativeJson<{ items?: VideoHistoryItem[] }>({
          method: 'GET',
          url: `${PRISM_AI_BASE}/api/video-studio/history`,
          headers,
        }),
      ]);
      if (mRes.status === 'fulfilled' && Array.isArray(mRes.value.models)) {
        setVideoModels(mRes.value.models);
        if (!videoModelId && mRes.value.models[0]) setVideoModelId(mRes.value.models[0].id);
      }
      if (hRes.status === 'fulfilled' && Array.isArray(hRes.value.items)) {
        setVideoHistory(hRes.value.items);
      }
    } finally {
      setLoadingVideos(false);
    }
  };

  const loadImages = async () => {
    setLoadingImages(true);
    try {
      const [mRes, hRes] = await Promise.allSettled([
        nativeJson<{ models?: ImageModelItem[] }>({
          method: 'GET',
          url: `${PRISM_AI_BASE}/api/image-studio/models`,
          headers,
        }),
        nativeJson<{ items?: ImageHistoryItem[] }>({
          method: 'GET',
          url: `${PRISM_AI_BASE}/api/image-studio/history`,
          headers,
        }),
      ]);
      if (mRes.status === 'fulfilled' && Array.isArray(mRes.value.models)) {
        setImageModels(mRes.value.models);
        if (!imageModelId && mRes.value.models[0]) setImageModelId(mRes.value.models[0].id);
      }
      if (hRes.status === 'fulfilled' && Array.isArray(hRes.value.items)) {
        setImageHistory(hRes.value.items);
      }
    } finally {
      setLoadingImages(false);
    }
  };

  const detectClis = async () => {
    setLoadingCli(true);
    try {
      const list = await tauriApi.detectExternalClis();
      setClis(list);
    } catch {
      setClis([]);
    } finally {
      setLoadingCli(false);
    }
  };

  useEffect(() => {
    if (tab === 'videos') void loadVideos();
    if (tab === 'images') void loadImages();
    if (tab === 'cli') void detectClis();
  }, [tab, auth.signedIn]);

  const handleGenerateVideo = async () => {
    if (!auth.signedIn) {
      showToast('error', '请先登录棱创 AI 账号后再发起视频生成');
      return;
    }
    if (!videoPrompt.trim()) return;
    setGeneratingVideo(true);
    try {
      await nativeJson<Record<string, unknown>>({
        method: 'POST',
        url: `${PRISM_AI_BASE}/api/video-studio/generate`,
        headers,
        body: {
          prompt: videoPrompt.trim(),
          modelId: videoModelId || undefined,
          mode: 't2v',
        },
        timeoutMs: 60_000,
      });
      setVideoPrompt('');
      showToast('success', '视频任务已提交！稍后点击刷新即可查看成片');
      void loadVideos();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '提交视频任务失败');
    } finally {
      setGeneratingVideo(false);
    }
  };

  const handleDeleteVideo = async (id: string) => {
    try {
      await nativeJson<{ ok: boolean }>({
        method: 'DELETE',
        url: `${PRISM_AI_BASE}/api/video-studio/history`,
        headers,
        body: { id },
      });
      setVideoHistory((prev) => prev.filter((item) => item.id !== id));
      showToast('info', '已删除该视频记录');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '删除失败');
    }
  };

  const handleGenerateImage = async () => {
    if (!auth.signedIn) {
      showToast('error', '请先登录棱创 AI 账号后再发起生图');
      return;
    }
    if (!imagePrompt.trim()) return;
    setGeneratingImage(true);
    try {
      await nativeJson<Record<string, unknown>>({
        method: 'POST',
        url: `${PRISM_AI_BASE}/api/image-studio/generate`,
        headers,
        body: {
          prompt: imagePrompt.trim(),
          modelId: imageModelId || undefined,
        },
        timeoutMs: 90_000,
      });
      setImagePrompt('');
      showToast('success', '图片已生成并同步到云端画廊');
      void loadImages();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '生图失败');
    } finally {
      setGeneratingImage(false);
    }
  };

  const handleDeleteImage = async (id: string) => {
    try {
      await nativeJson<{ ok: boolean }>({
        method: 'DELETE',
        url: `${PRISM_AI_BASE}/api/image-studio/history`,
        headers,
        body: { id },
      });
      setImageHistory((prev) => prev.filter((item) => item.id !== id));
      showToast('info', '已删除该生图记录');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '删除失败');
    }
  };

  const handleBootstrap = async (tool: 'claude' | 'codex') => {
    if (!auth.signedIn || !auth.apiToken) {
      showToast('error', '请先登录棱创 AI 账号以自动写入 3 折网关与共享记忆令牌');
      return;
    }
    setBootstrapping(tool);
    try {
      const res = await tauriApi.bootstrapExternalCli(
        tool,
        auth.apiToken,
        auth.mcpMemoryToken || undefined
      );
      if (res.success) {
        showToast('success', `${tool === 'claude' ? 'Claude Code' : 'Codex CLI'} 已接入棱创 3 折网关与共享记忆`);
        await detectClis();
      } else {
        showToast('error', res.error || '配置写入失败');
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '配置写入失败');
    } finally {
      setBootstrapping(null);
    }
  };

  const handleRedeemManual = async () => {
    if (!manualTicket.trim()) return;
    setRedeeming(true);
    try {
      const ok = await redeemTicket(manualTicket.trim());
      if (ok) setManualTicket('');
    } finally {
      setRedeeming(false);
    }
  };

  return (
    <div className="lc-main">
      <header className="lc-topbar" data-tauri-drag-region>
        <div className="lc-topbar-title">AI 创意工坊（视频 / 生图）· 外部 CLI 协同</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="lc-btn"
            onClick={() => void openUrl(auth.ssoUrls.mediaUrl || `${PRISM_AI_BASE}/media`)}
          >
            完整网页工坊 <ArrowUpRight size={13} />
          </button>
          <button
            type="button"
            className="lc-btn"
            onClick={() => void openUrl(`${PRISM_AI_BASE}/cases`)}
          >
            应用案例广场 <ArrowUpRight size={13} />
          </button>
        </div>
      </header>

      <div className="lc-page">
        <div className="lc-page-inner">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div className="lc-seg" role="tablist" aria-label="工坊与协同切换">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'videos'}
                aria-pressed={tab === 'videos'}
                onClick={() => setTab('videos')}
              >
                <Film size={13} />
                AI 视频 ({videoHistory.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'images'}
                aria-pressed={tab === 'images'}
                onClick={() => setTab('images')}
              >
                <ImageIcon size={13} />
                AI 生图 ({imageHistory.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'cli'}
                aria-pressed={tab === 'cli'}
                onClick={() => setTab('cli')}
              >
                <Terminal size={13} />
                本机 CLI 协同 &amp; 票据
              </button>
            </div>
            {tab === 'videos' && (
              <button type="button" className="lc-btn" onClick={() => void loadVideos()} disabled={loadingVideos}>
                <RefreshCw size={13} className={loadingVideos ? 'spin' : undefined} />
                同步视频历史
              </button>
            )}
            {tab === 'images' && (
              <button type="button" className="lc-btn" onClick={() => void loadImages()} disabled={loadingImages}>
                <RefreshCw size={13} className={loadingImages ? 'spin' : undefined} />
                同步生图历史
              </button>
            )}
            {tab === 'cli' && (
              <button type="button" className="lc-btn" onClick={() => void detectClis()} disabled={loadingCli}>
                <RefreshCw size={13} className={loadingCli ? 'spin' : undefined} />
                重新检测本机 CLI
              </button>
            )}
          </div>

          {/* Tab 1: Native AI Video Studio */}
          {tab === 'videos' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="lc-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ fontWeight: 600, fontSize: 14.5, display: 'flex', alignItems: 'center', gap: 7 }}>
                    <Film size={16} />
                    Seedance AI 文生视频（与网页工坊云端同步）
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    {videoModels.length > 0 && (
                      <select
                        className="lc-select"
                        style={{ width: 220 }}
                        value={videoModelId}
                        onChange={(e) => setVideoModelId(e.target.value)}
                      >
                        {videoModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.displayName} ({m.creditsPerVideo} 积分)
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      className="lc-btn"
                      onClick={() => {
                        setPendingPromptDraft('/prism-video-publisher 帮我构思一段 10 秒电影级产品展示短视频分镜提示词：');
                        setNav('workspace');
                        setEngine('local');
                      }}
                    >
                      <Sparkles size={13} />
                      让 Agent 写分镜
                    </button>
                  </div>
                </div>
                <textarea
                  className="lc-input"
                  rows={3}
                  style={{ resize: 'none' }}
                  placeholder="描述镜头运动、光影氛围、主体动作（支持中文或英文分镜词）…"
                  value={videoPrompt}
                  onChange={(e) => setVideoPrompt(e.target.value)}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                    如需首帧图生视频或一键 7 频道发棱视发现，可点击右上角「完整网页工坊」。
                  </span>
                  {auth.signedIn ? (
                    <button
                      type="button"
                      className="lc-btn lc-btn-primary"
                      disabled={generatingVideo || !videoPrompt.trim()}
                      onClick={() => void handleGenerateVideo()}
                    >
                      {generatingVideo ? <Loader2 size={13} className="spin" /> : <Film size={13} />}
                      {generatingVideo ? '提交中…' : '立即生成视频'}
                    </button>
                  ) : (
                    <button type="button" className="lc-btn lc-btn-primary" onClick={() => void openBrowserLogin()}>
                      登录后生成
                    </button>
                  )}
                </div>
              </div>

              {loadingVideos && videoHistory.length === 0 ? (
                <div className="lc-card" style={{ textAlign: 'center', color: 'var(--muted)', padding: 32 }}>
                  <Loader2 size={16} className="spin" /> 正在同步云端视频作品…
                </div>
              ) : videoHistory.length === 0 ? (
                <div className="lc-card" style={{ textAlign: 'center', color: 'var(--muted)', padding: 32 }}>
                  暂无云端视频作品记录，输入提示词即可生成。
                </div>
              ) : (
                <div className="lc-grid-2">
                  {videoHistory.map((item) => {
                    const src = resolvePrismMediaUrl(item.videoUrl);
                    return (
                      <div key={item.id} className="lc-media-card">
                        {src && item.status === 'ready' ? (
                          <video className="lc-media-preview" src={src} controls preload="metadata" />
                        ) : (
                          <div className="lc-media-preview" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', fontSize: 12.5 }}>
                            {item.status === 'failed' ? '生成失败（已自动退还积分）' : `渲染状态：${item.status}`}
                          </div>
                        )}
                        <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                            <span className="lc-badge" data-tone={item.status === 'ready' ? 'success' : 'accent'}>
                              {item.modelDisplayName} · {item.resolution} · {item.duration}s
                            </span>
                            <button
                              type="button"
                              className="lc-icon-btn"
                              title="删除作品"
                              onClick={() => void handleDeleteVideo(item.id)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                          <div style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5 }}>
                            {item.prompt}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Native AI Image Studio */}
          {tab === 'images' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="lc-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ fontWeight: 600, fontSize: 14.5, display: 'flex', alignItems: 'center', gap: 7 }}>
                    <ImageIcon size={16} />
                    AI 创意生图（云端画廊实时同步）
                  </div>
                  {imageModels.length > 0 && (
                    <select
                      className="lc-select"
                      style={{ width: 240 }}
                      value={imageModelId}
                      onChange={(e) => setImageModelId(e.target.value)}
                    >
                      {imageModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.displayName} ({m.creditsPerImage} 积分)
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <textarea
                  className="lc-input"
                  rows={3}
                  style={{ resize: 'none' }}
                  placeholder="描述画面构图、风格、主体与材质细节…"
                  value={imagePrompt}
                  onChange={(e) => setImagePrompt(e.target.value)}
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  {auth.signedIn ? (
                    <button
                      type="button"
                      className="lc-btn lc-btn-primary"
                      disabled={generatingImage || !imagePrompt.trim()}
                      onClick={() => void handleGenerateImage()}
                    >
                      {generatingImage ? <Loader2 size={13} className="spin" /> : <ImageIcon size={13} />}
                      {generatingImage ? '生图中…' : '立即生成图片'}
                    </button>
                  ) : (
                    <button type="button" className="lc-btn lc-btn-primary" onClick={() => void openBrowserLogin()}>
                      登录后生成
                    </button>
                  )}
                </div>
              </div>

              {loadingImages && imageHistory.length === 0 ? (
                <div className="lc-card" style={{ textAlign: 'center', color: 'var(--muted)', padding: 32 }}>
                  <Loader2 size={16} className="spin" /> 正在同步云端生图画廊…
                </div>
              ) : imageHistory.length === 0 ? (
                <div className="lc-card" style={{ textAlign: 'center', color: 'var(--muted)', padding: 32 }}>
                  暂无生图历史记录。
                </div>
              ) : (
                <div className="lc-grid-2">
                  {imageHistory.map((item) => {
                    const src = resolvePrismMediaUrl(item.imageUrl);
                    return (
                      <div key={item.id} className="lc-media-card">
                        {src && (
                          <img
                            className="lc-media-preview"
                            src={src}
                            alt={item.prompt.slice(0, 60)}
                            loading="lazy"
                            onClick={() => void openUrl(src)}
                            style={{ cursor: 'pointer' }}
                          />
                        )}
                        <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                            <span className="lc-badge">
                              {item.modelDisplayName} · {item.size}
                            </span>
                            <button
                              type="button"
                              className="lc-icon-btn"
                              title="删除作品"
                              onClick={() => void handleDeleteImage(item.id)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                          <div style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5 }}>
                            {item.prompt}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Tab 3: External CLI collaboration & Manual Ticket */}
          {tab === 'cli' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="lc-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', gap: 7 }}>
                    <Terminal size={16} />
                    本机外部 AI CLI 一键协同（Claude Code / Codex）
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                    自动备份原有配置，并将棱创 3 折直连网关与多端共享记忆 MCP 写入本机 CLI，让多端工具共享同一套记忆与额度。
                  </div>
                </div>

                <div className="lc-grid-2">
                  {clis.map((cli) => (
                    <div
                      key={cli.tool}
                      style={{
                        padding: 14,
                        borderRadius: 11,
                        border: '1px solid var(--line)',
                        background: 'var(--canvas)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontWeight: 600, fontSize: 14 }}>{cli.label}</span>
                        <span className="lc-badge" data-tone={cli.installed ? 'success' : undefined}>
                          {cli.installed ? '已安装' : '未检测到命令'}
                        </span>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--muted)', wordBreak: 'break-all' }}>
                        配置文件：<code>{cli.configPath}</code>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <span className="lc-badge" data-tone={cli.gatewayConfigured ? 'success' : undefined}>
                          {cli.gatewayConfigured ? '✓ 3折网关已接入' : '网关未接入'}
                        </span>
                        <span className="lc-badge" data-tone={cli.memoryMcpConfigured ? 'success' : undefined}>
                          {cli.memoryMcpConfigured ? '✓ 共享记忆已挂载' : '共享记忆未挂载'}
                        </span>
                      </div>
                      <div style={{ marginTop: 4 }}>
                        <button
                          type="button"
                          className={cli.gatewayConfigured && cli.memoryMcpConfigured ? 'lc-btn' : 'lc-btn lc-btn-primary'}
                          style={{ width: '100%', justifyContent: 'center', fontSize: 12.5 }}
                          disabled={bootstrapping === cli.tool}
                          onClick={() => void handleBootstrap(cli.tool)}
                        >
                          {bootstrapping === cli.tool ? (
                            <Loader2 size={13} className="spin" />
                          ) : (
                            <CheckCircle2 size={13} />
                          )}
                          {cli.gatewayConfigured && cli.memoryMcpConfigured
                            ? '重新同步最新令牌'
                            : '一键写入 3 折网关 + 共享记忆'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lc-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontWeight: 600, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <KeyRound size={14} />
                  手动粘贴授权票据（Deep Link 备用通道）
                </div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  若浏览器未自动唤起 <code>lengchuang://</code> 协议，可在主站授权页复制一次性登录票据粘贴到下方完成登录。
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="lc-input"
                    placeholder="粘贴一次性桌面端授权票据..."
                    value={manualTicket}
                    onChange={(e) => setManualTicket(e.target.value)}
                  />
                  <button
                    type="button"
                    className="lc-btn lc-btn-primary"
                    disabled={redeeming || !manualTicket.trim()}
                    onClick={() => void handleRedeemManual()}
                    style={{ flexShrink: 0 }}
                  >
                    {redeeming ? '校验中...' : '兑换登录'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
