import { accountFetch, type AuthUser } from '../lib/apiClient';
import { useEffect, useState } from 'react';
import type { Locale } from '../i18n/dictionary';
import type { BillingSku } from '../utils/billingProvider';
import { formatCredits } from '../utils/renderPrice';

type Props = { locale: Locale; user: AuthUser | null; onSignIn: () => void; onStart: () => void };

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

  return (
    <>
      <h2>{zh ? '免费设计，按需购买积分' : 'Design for free. Pay for generation.'}</h2>
      <p className="pricing-intro">
        {zh
          ? '手动排版和导出 ZIP 免费。使用智能改图和部分 MCP 工具会消耗积分（$1 USD = 100 积分）。'
          : 'Manual editing and ZIP exports are free. Generative edits and select MCP tools use credits ($1 USD = 100 credits).'}
      </p>
      {failed ? (
        <button className="mt-6 underline" onClick={() => setRetries((r) => r + 1)}>
          {zh ? '价格加载失败，重试' : 'Pricing unavailable. Retry'}
        </button>
      ) : !catalog ? (
        <p role="status">{zh ? '加载中…' : 'Loading…'}</p>
      ) : (
        <>
          {!catalog.skus.some(sku => sku.available) && (
            <p className="mt-4 text-sm text-slate-600">
              {zh ? '付费服务暂未开放。' : 'Paid plans are currently unavailable. '}
              <button className="underline" onClick={onStart}>{zh ? '继续免费设计' : 'Start a free project'}</button>
            </p>
          )}
          <div className="price-tabs">
            {['credit_pack', 'monthly', 'annual'].map((k, i) => (
              <button
                key={k}
                disabled={!!pending}
                aria-pressed={cycle === k}
                onClick={() => {
                  setCycle(k);
                  setError('');
                }}
              >
                {(zh ? ['一次性', '按月', '按年'] : ['One-time', 'Monthly', 'Annual'])[i]}
              </button>
            ))}
          </div>
          <div className="offer-grid">
            {cycle !== 'credit_pack' && (
              <article>
                <h3>{zh ? '基础版' : 'Starter'}</h3>
                <strong>$0</strong>
                <p>
                  {zh
                    ? '编辑截图、预览商店页面，下载素材。'
                    : 'Edit screenshots, preview listings and download files.'}
                </p>
                <button className="secondary" onClick={onStart}>
                  {zh ? '新建项目' : 'Create a project'}
                </button>
              </article>
            )}
            {catalog.skus
              .filter((sku) =>
                cycle === 'credit_pack' ? sku.kind === cycle : sku.id.endsWith('_' + cycle)
              )
              .map((sku) => (
                <article key={sku.id}>
                  <h3>{sku.name.split(' (')[0]}</h3>
                  <div>
                    <strong>${sku.priceUsd}</strong>
                    <small>
                      {' '}
                      USD{' '}
                      {cycle === 'annual'
                        ? zh
                          ? '/ 年'
                          : '/ year'
                        : cycle === 'monthly'
                          ? zh
                            ? '/ 月'
                            : '/ month'
                          : ''}
                    </small>
                  </div>
                  <p>
                    {zh
                      ? `含 ${formatCredits(sku.creditGrantCents, true)}${sku.neverExpires ? '，长期有效' : ''}`
                      : `${formatCredits(sku.creditGrantCents, false)} in ${sku.neverExpires ? 'non-expiring ' : ''}AI and MCP usage`}
                  </p>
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
