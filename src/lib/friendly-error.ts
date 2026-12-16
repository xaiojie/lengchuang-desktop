export type FriendlyErrorKind =
  | 'quota'
  | 'auth'
  | 'rate_limit'
  | 'upstream'
  | 'network'
  | 'unknown';

export interface FriendlyErrorInfo {
  kind: FriendlyErrorKind;
  title: string;
  message: string;
  rawDetail: string;
}

export function formatFriendlyModelError(rawError: string): FriendlyErrorInfo {
  const raw = (rawError || '').trim();
  const lower = raw.toLowerCase();

  // 1. Token / account quota exhausted
  if (
    lower.includes('pre_consume_token_quota_failed') ||
    lower.includes('token quota is not enough') ||
    lower.includes('insufficient_user_quota') ||
    lower.includes('insufficient_quota') ||
    lower.includes('quota is not enough') ||
    lower.includes('额度不足') ||
    lower.includes('余额不足')
  ) {
    const remainMatch = raw.match(/remain quota:\s*([¥$€]?\s*[0-9.]+)/i);
    const remainHint = remainMatch ? `（当前令牌仅余 ${remainMatch[1].trim()}）` : '';
    return {
      kind: 'quota',
      title: '当前 API 令牌额度不足',
      message: `您的 3 折直连令牌剩余额度不足以完成本次请求${remainHint}。可以先切换到 DeepSeek / Gemini Flash 等轻量模型继续对话，或前往「申请 Token / 充值中心」补充额度。`,
      rawDetail: raw,
    };
  }

  // 2. Auth / invalid token
  if (
    lower.includes('http 401') ||
    lower.includes('invalid token') ||
    lower.includes('invalid_api_key') ||
    lower.includes('unauthorized') ||
    lower.includes('认证失败')
  ) {
    return {
      kind: 'auth',
      title: '登录凭证或令牌已失效',
      message: '当前网关授权已过期，请点击下方「刷新授权」或重新登录棱创 AI 账号即可恢复。',
      rawDetail: raw,
    };
  }

  // 3. Rate limit
  if (
    lower.includes('http 429') ||
    lower.includes('rate_limit') ||
    lower.includes('too many requests') ||
    lower.includes('限流')
  ) {
    return {
      kind: 'rate_limit',
      title: '当前模型访问人数较多',
      message: '模型上游触发了临时限流保护，请稍等几秒后再试，或临时切换到其他模型继续任务。',
      rawDetail: raw,
    };
  }

  // 4. Upstream / 5xx / channel unavailable
  if (
    /http 50\d/.test(lower) ||
    lower.includes('bad gateway') ||
    lower.includes('service unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('upstream') ||
    lower.includes('no available channel') ||
    lower.includes('model_not_found') ||
    lower.includes('channel')
  ) {
    return {
      kind: 'upstream',
      title: '上游模型服务暂时繁忙',
      message: '当前所选模型的上游服务正在波动或维护中，请稍后再试，或切换到其他主力模型继续使用。',
      rawDetail: raw,
    };
  }

  // 5. Network / timeout
  if (
    lower.includes('error sending request') ||
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('connection') ||
    lower.includes('dns') ||
    lower.includes('网络请求失败') ||
    lower.includes('连接模型网关失败')
  ) {
    return {
      kind: 'network',
      title: '网络连接暂时不稳定',
      message: '未能顺利连接到服务端，请检查网络状态后稍后再试。',
      rawDetail: raw,
    };
  }

  return {
    kind: 'unknown',
    title: '本次请求未能完成',
    message: '服务暂时出现异常，请稍后再试；若持续出现可尝试切换模型。',
    rawDetail: raw,
  };
}
