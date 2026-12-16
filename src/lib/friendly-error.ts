export type FriendlyErrorKind =
  | 'credits'
  | 'tier'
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

  // 1. Main-site credits wallet insufficient
  if (lower.includes('insufficient_credits') || lower.includes('积分余额不足')) {
    return {
      kind: 'credits',
      title: '账户积分余额不足',
      message: '当前主站积分余额不足以发起本次对话，充值或使用兑换码后即可立即继续使用（网页版与桌面版共用同一积分钱包）。',
      rawDetail: raw,
    };
  }

  // 2. Membership tier required for selected model
  if (lower.includes('tier_required') || lower.includes('会员方可使用')) {
    return {
      kind: 'tier',
      title: '当前模型需要更高会员等级',
      message: '所选旗舰模型仅对对应会员等级开放，您可以切换其他全员可用模型，或升级会员套餐后继续使用。',
      rawDetail: raw,
    };
  }

  // 3. External/custom API token quota exhausted
  if (
    lower.includes('pre_consume_token_quota_failed') ||
    lower.includes('token quota is not enough') ||
    lower.includes('insufficient_user_quota') ||
    lower.includes('insufficient_quota') ||
    lower.includes('quota is not enough') ||
    lower.includes('额度不足') ||
    lower.includes('余额不足')
  ) {
    return {
      kind: 'quota',
      title: '当前通道额度不足',
      message: '当前所用模型通道余额不足以完成本次请求，可切换轻量模型或前往充值后重试。',
      rawDetail: raw,
    };
  }

  // 4. Auth / invalid session or key
  if (
    lower.includes('http 401') ||
    lower.includes('invalid token') ||
    lower.includes('invalid_api_key') ||
    lower.includes('unauthorized') ||
    lower.includes('认证失败') ||
    lower.includes('请先登录')
  ) {
    return {
      kind: 'auth',
      title: '登录状态已失效',
      message: '当前账号登录凭证已过期，请点击下方刷新授权或重新登录即可恢复。',
      rawDetail: raw,
    };
  }

  // 5. Rate limit
  if (
    lower.includes('http 429') ||
    lower.includes('rate_limit') ||
    lower.includes('too many requests') ||
    lower.includes('限流')
  ) {
    return {
      kind: 'rate_limit',
      title: '当前模型访问人数较多',
      message: '上游通道触发了临时限流保护，请稍等几秒后再试，或临时切换到其他模型继续任务。',
      rawDetail: raw,
    };
  }

  // 6. Upstream / 5xx / channel unavailable
  if (
    /http 50\d/.test(lower) ||
    lower.includes('bad gateway') ||
    lower.includes('service unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('upstream') ||
    lower.includes('no available channel') ||
    lower.includes('model_not_found') ||
    lower.includes('channel') ||
    lower.includes('已暂停') ||
    lower.includes('已下线')
  ) {
    return {
      kind: 'upstream',
      title: '上游模型服务暂时繁忙',
      message: '当前所选模型的上游服务正在波动或维护中，请稍后再试，或切换其他模型继续对话。',
      rawDetail: raw,
    };
  }

  // 7. Network / timeout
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
      message: '未能顺利连接到棱创服务端，请检查网络环境后稍后再试。',
      rawDetail: raw,
    };
  }

  return {
    kind: 'unknown',
    title: '本次请求未能完成',
    message: '服务暂时出现异常，请稍后再试；若持续出现可尝试切换其他模型。',
    rawDetail: raw,
  };
}
