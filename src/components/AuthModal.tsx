import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { nativeJson } from '../lib/tauri';
import { PRISM_AI_BASE, useAppStore } from '../store/app-store';

type AuthMode = 'login' | 'register' | 'sso';

interface AuthPolicy {
  requireEmailVerify: boolean;
  requireCaptcha: boolean;
  mailReady: boolean;
  registerBonusCredits: number;
}

interface CaptchaChallenge {
  token: string;
  svg: string;
}

export function AuthModal() {
  const showAuthModal = useAppStore((s) => s.showAuthModal);
  const setShowAuthModal = useAppStore((s) => s.setShowAuthModal);
  const openBrowserLogin = useAppStore((s) => s.openBrowserLogin);
  const loginWithPassword = useAppStore((s) => s.loginWithPassword);
  const registerWithEmail = useAppStore((s) => s.registerWithEmail);
  const redeemTicket = useAppStore((s) => s.redeemTicket);
  const showToast = useAppStore((s) => s.showToast);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [captchaCode, setCaptchaCode] = useState('');
  const [ticketInput, setTicketInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState('');

  const [policy, setPolicy] = useState<AuthPolicy | null>(null);
  const [captcha, setCaptcha] = useState<CaptchaChallenge | null>(null);

  const loadCaptchaPolicy = async () => {
    try {
      const res = await nativeJson<{ policy?: AuthPolicy; captcha?: CaptchaChallenge | null }>({
        method: 'GET',
        url: `${PRISM_AI_BASE}/api/auth/captcha`,
      });
      if (res.policy) setPolicy(res.policy);
      setCaptcha(res.captcha ?? null);
      setCaptchaCode('');
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (showAuthModal) {
      setError('');
      if (!el.open) el.showModal();
      void loadCaptchaPolicy();
    } else if (el.open) {
      el.close();
    }
  }, [showAuthModal]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => {
      setCooldown((c) => (c <= 1 ? 0 : c - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  const handleSendEmailCode = async () => {
    if (!email.trim()) {
      setError('请先填写注册邮箱');
      return;
    }
    if (policy?.requireCaptcha && !captchaCode.trim()) {
      setError('请先填写下方图形验证码');
      return;
    }
    setSendingCode(true);
    setError('');
    try {
      const res = await nativeJson<{ cooldownSeconds?: number }>({
        method: 'POST',
        url: `${PRISM_AI_BASE}/api/auth/send-code`,
        body: {
          email: email.trim(),
          captchaToken: captcha?.token,
          captchaCode: captchaCode.trim(),
        },
      });
      setCooldown(res.cooldownSeconds || 60);
      showToast('success', '邮箱验证码已发送，请查收邮件');
      if (policy?.requireCaptcha) void loadCaptchaPolicy();
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送验证码失败');
      if (policy?.requireCaptcha) void loadCaptchaPolicy();
    } finally {
      setSendingCode(false);
    }
  };

  const handleSubmitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const res = await loginWithPassword(email.trim(), password);
      if (!res.ok) {
        setError(res.error || '邮箱或密码错误');
      } else {
        setPassword('');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const res = await registerWithEmail({
        email: email.trim(),
        password,
        emailCode: emailCode.trim() || undefined,
        captchaToken: captcha?.token,
        captchaCode: captchaCode.trim() || undefined,
      });
      if (!res.ok) {
        setError(res.error || '注册失败');
        if (policy?.requireCaptcha) void loadCaptchaPolicy();
      } else {
        setPassword('');
        setEmailCode('');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRedeemManual = async () => {
    if (!ticketInput.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const ok = await redeemTicket(ticketInput.trim());
      if (ok) {
        setTicketInput('');
        setShowAuthModal(false);
      } else {
        setError('票据无效或已过期，请重新授权');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="lc-dialog"
      style={{ width: 'min(448px, calc(100vw - 32px))' }}
      aria-labelledby="auth-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        setShowAuthModal(false);
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) setShowAuthModal(false);
      }}
    >
      {/* Header */}
      <div style={{ padding: '16px 20px 14px', borderBottom: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <img src="/logo.png" alt="棱创 AI" style={{ width: 28, height: 28, borderRadius: 8 }} />
          <div>
            <h2 id="auth-modal-title" style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>
              登录棱创 AI
            </h2>
            <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
              同步云端对话、项目、3 折网关与多端共享记忆
            </div>
          </div>
        </div>
        <button
          type="button"
          className="lc-icon-btn"
          aria-label="关闭登录弹窗"
          onClick={() => setShowAuthModal(false)}
        >
          <X size={16} />
        </button>
      </div>

      <div style={{ padding: '16px 20px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Mode Switcher */}
        <div className="lc-seg" role="tablist" aria-label="登录方式" style={{ width: '100%' }}>
          <button
            type="button"
            role="tab"
            style={{ flex: 1, justifyContent: 'center' }}
            aria-selected={mode === 'login'}
            aria-pressed={mode === 'login'}
            onClick={() => {
              setMode('login');
              setError('');
            }}
          >
            账号密码登录
          </button>
          <button
            type="button"
            role="tab"
            style={{ flex: 1, justifyContent: 'center' }}
            aria-selected={mode === 'register'}
            aria-pressed={mode === 'register'}
            onClick={() => {
              setMode('register');
              setError('');
              void loadCaptchaPolicy();
            }}
          >
            注册账号
          </button>
          <button
            type="button"
            role="tab"
            style={{ flex: 1, justifyContent: 'center' }}
            aria-selected={mode === 'sso'}
            aria-pressed={mode === 'sso'}
            onClick={() => {
              setMode('sso');
              setError('');
            }}
          >
            浏览器授权
          </button>
        </div>

        {error && (
          <div className="lc-error-box" role="alert" style={{ padding: '9px 12px', fontSize: 12.5 }}>
            {error}
          </div>
        )}

        {/* Tab 1: Email & Password Login */}
        {mode === 'login' && (
          <form onSubmit={handleSubmitLogin} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
            <label style={{ fontSize: 12, color: 'var(--muted)', display: 'flex', flexDirection: 'column', gap: 5 }}>
              邮箱地址
              <div style={{ position: 'relative' }}>
                <Mail size={14} style={{ position: 'absolute', left: 11, top: 11, color: 'var(--muted)' }} />
                <input
                  type="email"
                  required
                  className="lc-input"
                  style={{ paddingLeft: 34 }}
                  placeholder="name@example.com"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </label>

            <label style={{ fontSize: 12, color: 'var(--muted)', display: 'flex', flexDirection: 'column', gap: 5 }}>
              登录密码
              <div style={{ position: 'relative' }}>
                <Lock size={14} style={{ position: 'absolute', left: 11, top: 11, color: 'var(--muted)' }} />
                <input
                  type="password"
                  required
                  minLength={8}
                  className="lc-input"
                  style={{ paddingLeft: 34 }}
                  placeholder="请输入 8 位以上密码"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            </label>

            <button
              type="submit"
              className="lc-btn-cta"
              style={{ width: '100%', marginTop: 2 }}
              disabled={busy || !email.trim() || password.length < 8}
            >
              {busy ? <Loader2 size={14} className="spin" /> : <ArrowRight size={14} />}
              {busy ? '登录并同步工作台…' : '立即登录'}
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '2px 0' }}>
              <div style={{ flex: 1, height: 1, background: 'var(--line)' }} />
              <span style={{ fontSize: 11, color: 'var(--muted)' }}>或</span>
              <div style={{ flex: 1, height: 1, background: 'var(--line)' }} />
            </div>

            <button
              type="button"
              className="lc-btn"
              style={{ width: '100%', minBlockSize: 36 }}
              onClick={() => void openBrowserLogin()}
            >
              <ShieldCheck size={14} style={{ color: 'var(--action)' }} />
              浏览器一键免密授权登录
              <ExternalLink size={12} style={{ color: 'var(--muted)' }} />
            </button>
          </form>
        )}

        {/* Tab 2: Register New Account */}
        {mode === 'register' && (
          <form onSubmit={handleSubmitRegister} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {policy?.registerBonusCredits ? (
              <div style={{ padding: '7px 10px', borderRadius: 8, background: 'var(--action-soft)', color: 'var(--action)', fontSize: 12, fontWeight: 500 }}>
                新用户注册即赠 {policy.registerBonusCredits.toLocaleString()} 积分，自动开通 3 折模型通道。
              </div>
            ) : null}

            <label style={{ fontSize: 12, color: 'var(--muted)', display: 'flex', flexDirection: 'column', gap: 4 }}>
              注册邮箱
              <input
                type="email"
                required
                className="lc-input"
                placeholder="推荐使用 QQ / 163 / Gmail / 企业邮箱"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>

            <label style={{ fontSize: 12, color: 'var(--muted)', display: 'flex', flexDirection: 'column', gap: 4 }}>
              设置密码（8 位以上）
              <input
                type="password"
                required
                minLength={8}
                className="lc-input"
                placeholder="至少 8 个字符"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>

            {policy?.requireCaptcha && captcha && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>图形验证码（点击图片可刷新）</span>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input
                    className="lc-input"
                    placeholder="输入右侧字符"
                    value={captchaCode}
                    onChange={(e) => setCaptchaCode(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => void loadCaptchaPolicy()}
                    title="点击刷新验证码"
                    style={{
                      padding: 0,
                      border: '1px solid var(--line)',
                      borderRadius: 8,
                      overflow: 'hidden',
                      background: '#ffffff',
                      flexShrink: 0,
                      height: 36,
                      display: 'inline-flex',
                      alignItems: 'center',
                    }}
                  >
                    <img
                      src={`data:image/svg+xml;utf8,${encodeURIComponent(captcha.svg)}`}
                      alt="图形验证码"
                      style={{ height: 34, display: 'block' }}
                    />
                  </button>
                </div>
              </div>
            )}

            {policy?.requireEmailVerify && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>6 位邮箱验证码</span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="lc-input"
                    placeholder="输入 6 位数字验证码"
                    maxLength={6}
                    value={emailCode}
                    onChange={(e) => setEmailCode(e.target.value)}
                  />
                  <button
                    type="button"
                    className="lc-btn"
                    style={{ flexShrink: 0 }}
                    disabled={sendingCode || cooldown > 0 || !email.trim()}
                    onClick={() => void handleSendEmailCode()}
                  >
                    {sendingCode ? (
                      <Loader2 size={13} className="spin" />
                    ) : cooldown > 0 ? (
                      `${cooldown}s 后重发`
                    ) : (
                      '获取验证码'
                    )}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              className="lc-btn-cta"
              style={{ width: '100%', marginTop: 4 }}
              disabled={busy || !email.trim() || password.length < 8}
            >
              {busy ? <Loader2 size={14} className="spin" /> : <UserPlus size={14} />}
              {busy ? '正在注册并同步…' : '注册并立即登录'}
            </button>
          </form>
        )}

        {/* Tab 3: One-Click Browser SSO Authorization */}
        {mode === 'sso' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ padding: 14, borderRadius: 12, border: '1px solid var(--line)', background: 'var(--tint)', fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.6 }}>
              如果你已在浏览器登录过 <strong>prism-ai.cn</strong>，点击下方按钮即可免输密码完成桌面端授权，浏览器确认后将通过 <code>lengchuang://</code> 协议自动跳回。
            </div>

            <button
              type="button"
              className="lc-btn-cta"
              style={{ width: '100%' }}
              onClick={() => void openBrowserLogin()}
            >
              <ShieldCheck size={15} />
              打开浏览器一键授权登录
              <ExternalLink size={13} />
            </button>

            <div style={{ paddingTop: 10, borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 12, color: 'var(--muted)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <KeyRound size={12} />
                备用方式：粘贴网页授权页的一次性票据
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="lc-input"
                  placeholder="粘贴一次性登录票据…"
                  value={ticketInput}
                  onChange={(e) => setTicketInput(e.target.value)}
                />
                <button
                  type="button"
                  className="lc-btn lc-btn-primary"
                  disabled={busy || !ticketInput.trim()}
                  onClick={() => void handleRedeemManual()}
                >
                  {busy ? <RefreshCw size={13} className="spin" /> : '兑换'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
