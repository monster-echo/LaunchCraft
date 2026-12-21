import { accountFetch, type AuthUser } from '../lib/apiClient';
import { useEffect, useState } from 'react';
import type { Locale } from '../i18n/dictionary';
import type { BillingSku, BillingSkuId } from '../utils/billingProvider';
import {
  COMPARE_DIAGNOSE_CREDITS,
  IMAGE_PRICES,
  PROMO_1080P_CENTS,
  PROMO_720P_CENTS,
  TRANSLATE_BATCH_FREE_MAX_LOCALES,
  TRANSLATE_BATCH_TIERS,
  WELCOME_CREDITS,
  formatCredits,
} from '../utils/renderPrice';

type Props = { locale: Locale; user: AuthUser | null; onSignIn: () => void; onStart: () => void };

function skuHighlight(sku: BillingSku, zh: boolean): { badge?: string; detail: string } {
  const renders2k = Math.floor(sku.creditGrantCents / IMAGE_PRICES['2K']);
  const map: Partial<Record<BillingSkuId, { badgeZh?: string; badgeEn?: string; zh: string; en: string }>> = {
    pack_10: {
      zh: `含 ${formatCredits(sku.creditGrantCents, true)}（约 ${renders2k} 张 2K 宣传图），永不过期。够 1 款应用完成三端出图与多轮精修。`,
      en: `${formatCredits(sku.creditGrantCents, false)} (~${renders2k} 2K renders), never expires. Covers a full multi-store launch plus revisions.`,
    },
    pack_30: {
      badgeZh: '最受欢迎 · 省 16%',
      badgeEn: 'Most Popular · Save 16%',
      zh: `含 ${formatCredits(sku.creditGrantCents, true)}（约 ${renders2k} 张 2K 图，或 100 张图 + 6 条 6s 预览视频），永不过期。`,
      en: `${formatCredits(sku.creditGrantCents, false)} (~${renders2k} 2K renders, or 100 renders + 6 preview videos), never expires.`,
    },
    pack_100: {
      badgeZh: '最佳性价比 · 省 25%',
      badgeEn: 'Best Value · Save 25%',
      zh: `含 ${formatCredits(sku.creditGrantCents, true)}（约 ${renders2k} 张 2K 宣传图），适合多应用工作室与 MCP 自动化，永不过期。`,
      en: `${formatCredits(sku.creditGrantCents, false)} (~${renders2k} 2K renders) for multi-app studios & MCP workflows, never expires.`,
    },
  };
  const custom = map[sku.id];
  if (custom) {
    return {
      badge: zh ? custom.badgeZh : custom.badgeEn,
      detail: zh ? custom.zh : custom.en,
    };
  }
  return {
    badge: sku.badge,
    detail: zh
      ? `含 ${formatCredits(sku.creditGrantCents, true)}（约 ${renders2k} 张 2K 图）${sku.neverExpires ? '，永不过期' : ''}`
      : `${formatCredits(sku.creditGrantCents, false)} (~${renders2k} 2K renders)${sku.neverExpires ? ', never expires' : ''}`,
  };
}

export function PricingView({ locale, user, onSignIn, onStart }: Props) {
  const zh = locale === 'zh';
  const [catalog, setCatalog] = useState<{
    configured: boolean;
    skus: (BillingSku & { available?: boolean })[];
  }>();
  const [cycle, setCycle] = useState('credit_pack');
  const [pending, setPending] = useState('');
  const [failed, setFailed] = useState(false);
  const [retries, setRetries] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    fetch('/api/billing/skus', { signal: controller.signal })
      .then((resp) => resp.json())
      .then((data) => {
        if (!Array.isArray(data.skus)) throw new Error();
        setCatalog(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [retries]);

  async function checkout(skuId: string) {
    if (!user) return onSignIn();
    if (pending) return;
    setPending(skuId);
    setError('');
    try {
      const response = await accountFetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ skuId, ownerId: user.uid, ownerEmail: user.email }),
      });
      const data = await response.json();
      if (
        !response.ok ||
        !data.ok ||
        !data.checkoutUrl ||
        new URL(data.checkoutUrl).protocol !== 'https:'
      )
        throw new Error();
      window.location.assign(data.checkoutUrl);
    } catch {
      setError(
        zh ? '暂时无法打开结算页面，请稍后重试。' : 'Could not open checkout. Please try again later.'
      );
    } finally {
      setPending('');
    }
  }

  const hasAvailableSubscriptions = Boolean(
    catalog?.skus.some((sku) => sku.kind === 'subscription' && sku.available)
  );
  const activeCycle = hasAvailableSubscriptions ? cycle : 'credit_pack';

  const rateItems = zh
    ? [
        [`2K 宣传图 / 精修`, `${IMAGE_PRICES['2K']} 积分 / 张（1K: ${IMAGE_PRICES['1K']} · 4K: ${IMAGE_PRICES['4K']}）`],
        [`对比诊断`, `${COMPARE_DIAGNOSE_CREDITS} 积分 / 次`],
        [`6s 预览视频`, `${PROMO_720P_CENTS} 积分 (720p) · ${PROMO_1080P_CENTS} 积分 (1080p)`],
        [`多语言翻译`, `≤${TRANSLATE_BATCH_FREE_MAX_LOCALES} 语种免费 · 6–30 语种 ${TRANSLATE_BATCH_TIERS.upTo30} 积分 · 31–85 语种 ${TRANSLATE_BATCH_TIERS.upTo85} 积分`],
      ]
    : [
        [`2K Visual / Edit`, `${IMAGE_PRICES['2K']} credits (1K: ${IMAGE_PRICES['1K']} · 4K: ${IMAGE_PRICES['4K']})`],
        [`Benchmark Audit`, `${COMPARE_DIAGNOSE_CREDITS} credits`],
        [`6s Preview Video`, `${PROMO_720P_CENTS} credits (720p) · ${PROMO_1080P_CENTS} credits (1080p)`],
        [`Batch Localization`, `≤${TRANSLATE_BATCH_FREE_MAX_LOCALES} locales free · 6–30: ${TRANSLATE_BATCH_TIERS.upTo30} · 31–85: ${TRANSLATE_BATCH_TIERS.upTo85} credits`],
      ];

  return (
    <>
      <h2>{zh ? '免费设计，按需购买永不过期积分' : 'Design for free. Buy non-expiring credits when you ship.'}</h2>
      <p className="pricing-intro">
        {zh
          ? `手动排版、46 项合规检查与 ZIP 导出永久免费。登录即赠 ${WELCOME_CREDITS} 积分（刚好完成 1 个商店的 5 张 2K 商业宣传图），无需按月订阅。`
          : `Manual editing, 46-rule compliance checks, and ZIP exports are free forever. Sign in for ${WELCOME_CREDITS} free credits (a full 5-screen 2K store set) — no monthly lock-in.`}
      </p>
      {failed ? (
        <button className="mt-6 underline" onClick={() => setRetries((r) => r + 1)}>
          {zh ? '价格加载失败，重试' : 'Pricing unavailable. Retry'}
        </button>
      ) : !catalog ? (
        <p role="status">{zh ? '加载中…' : 'Loading…'}</p>
      ) : (
        <>
          {!catalog.skus.some((sku) => sku.available) && (
            <p className="mt-4 text-sm text-slate-600">
              {zh ? '付费服务暂未开放。' : 'Paid plans are currently unavailable. '}
              <button className="underline" onClick={onStart}>
                {zh ? '继续免费设计' : 'Start a free project'}
              </button>
            </p>
          )}
          {hasAvailableSubscriptions && (
            <div className="price-tabs">
              {['credit_pack', 'monthly', 'annual'].map((k, i) => (
                <button
                  key={k}
                  disabled={!!pending}
                  aria-pressed={activeCycle === k}
                  onClick={() => {
                    setCycle(k);
                    setError('');
                  }}
                >
                  {(zh ? ['一次性积分包', '按月订阅', '按年订阅'] : ['Credit Packs', 'Monthly', 'Annual'])[i]}
                </button>
              ))}
            </div>
          )}
          <div className="offer-grid">
            {activeCycle !== 'credit_pack' && (
              <article>
                <h3>{zh ? '免费版' : 'Starter'}</h3>
                <strong>$0</strong>
                <p>
                  {zh
                    ? `手动编辑截图、合规检查与 ZIP 导出永久免费，登录即赠 ${WELCOME_CREDITS} 积分。`
                    : `Manual editing, compliance checks, and ZIP exports free forever, plus ${WELCOME_CREDITS} credits on sign-in.`}
                </p>
                <button className="secondary" onClick={onStart}>
                  {zh ? '新建项目' : 'Create a project'}
                </button>
              </article>
            )}
            {catalog.skus
              .filter((sku) =>
                activeCycle === 'credit_pack' ? sku.kind === activeCycle : sku.id.endsWith('_' + activeCycle)
              )
              .map((sku) => {
                const { badge, detail } = skuHighlight(sku, zh);
                const featured = sku.id === 'pack_30';
                return (
                  <article key={sku.id} className={featured ? 'offer-featured' : undefined}>
                    <div className="offer-head">
                      <h3>{sku.name.split(' (')[0]}</h3>
                      {badge && <span className="offer-badge">{badge}</span>}
                    </div>
                    <div>
                      <strong>${sku.priceUsd}</strong>
                      <small>
                        {' '}
                        USD{' '}
                        {activeCycle === 'annual'
                          ? zh
                            ? '/ 年'
                            : '/ year'
                          : activeCycle === 'monthly'
                            ? zh
                              ? '/ 月'
                              : '/ month'
                            : zh
                              ? '· 一次性'
                              : '· one-time'}
                      </small>
                    </div>
                    <p>{detail}</p>
                    <button
                      className="lc-primary"
                      disabled={!catalog.configured || sku.available !== true || !!pending}
                      onClick={() => void checkout(sku.id)}
                    >
                      {!catalog.configured || sku.available !== true
                        ? zh
                          ? '暂未开放购买'
                          : 'Checkout unavailable'
                        : pending === sku.id
                          ? '…'
                          : !user
                            ? zh
                              ? '登录后购买'
                              : 'Sign in to buy'
                            : zh
                              ? '前往结算'
                              : 'Continue to checkout'}
                    </button>
                  </article>
                );
              })}
          </div>
          <div className="credit-rates" aria-label={zh ? '积分消耗参考' : 'Credit usage guide'}>
            {rateItems.map(([label, rate]) => (
              <div key={label} className="credit-rate-item">
                <span>{label}</span>
                <strong>{rate}</strong>
              </div>
            ))}
          </div>
          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
          <a
            className="text-sm underline"
            href="/refund"
            target="_blank"
            rel="noreferrer noopener"
          >
            {zh ? '查看退款政策' : 'Read the refund policy'}
          </a>
        </>
      )}
    </>
  );
}
