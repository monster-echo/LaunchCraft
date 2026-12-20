import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import type { Locale, StudioStrings } from '../i18n/dictionary';
import {
  PRICING_TIERS,
  computeAnnualSavings,
  computeTierPrice,
  type BillingCycle,
  type PlanId,
  type PricingTier,
} from '../utils/studioHelpers';

interface PricingViewProps {
  activePlan: PlanId | null;
  locale: Locale;
  strings: StudioStrings['pricing'];
  onSelectPlan: (planId: PlanId) => void;
}

export const PricingView: React.FC<PricingViewProps> = ({
  activePlan,
  locale,
  strings,
  onSelectPlan,
}) => {
  const [cycle, setCycle] = useState<BillingCycle>('annual');
  const [pendingTier, setPendingTier] = useState<PricingTier | null>(null);

  const handleConfirm = () => {
    if (!pendingTier) return;
    onSelectPlan(pendingTier.id);
    setPendingTier(null);
  };

  return (
    <div className="space-y-12 max-w-[1120px] mx-auto">
      {/* Header + Billing Cycle Capsule (Token-Only Monochrome) */}
      <div className="text-center space-y-4 max-w-2xl mx-auto">
        <div className="inline-flex items-center px-3.5 py-1 rounded-full bg-[var(--lc-accent-subtle-bg)] border border-[var(--lc-light-border)] text-[11px] font-mono text-[var(--lc-light-text)]">
          {locale === 'zh'
            ? '新用户注册即赠 $1.00 体验额度 · 透明三档方案'
            : '$1.00 Free Welcome Credit on Sign-Up · 3 Simple Plans'}
        </div>

        <h2 className="text-3xl sm:text-[42px] font-bold tracking-[-0.03em] text-[var(--lc-light-text)] font-display leading-tight">
          {strings.title}
        </h2>
        <p className="text-sm text-[var(--lc-light-text-muted)]">{strings.subtitle}</p>

        <div className="pt-2 flex justify-center">
          <div className="inline-flex items-center rounded-full bg-[var(--lc-light-surface)] border border-[var(--lc-light-border)] p-1">
            <button
              type="button"
              onClick={() => setCycle('monthly')}
              className={`h-9 px-5 rounded-full text-xs font-semibold transition-colors ${
                cycle === 'monthly'
                  ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)]'
                  : 'text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)]'
              }`}
            >
              {strings.monthly}
            </button>
            <button
              type="button"
              onClick={() => setCycle('annual')}
              className={`h-9 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
                cycle === 'annual'
                  ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)]'
                  : 'text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)]'
              }`}
            >
              <span>{strings.annual}</span>
              <span className="text-[10px] font-mono opacity-80">{strings.saveBadge}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 3 Audience-Named Tiers (Monochrome Warm Surface vs Matte Dark Pro) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
        {PRICING_TIERS.map((tier) => {
          const price = computeTierPrice(tier, cycle);
          const savings = computeAnnualSavings(tier);
          const isCurrent = activePlan !== null && activePlan === tier.id;
          const highlighted = Boolean(tier.highlighted);

          return (
            <div
              key={tier.id}
              className={`rounded-3xl p-7 flex flex-col justify-between transition-transform duration-500 hover:-translate-y-1 ${
                highlighted
                  ? 'bg-[var(--lc-dark-bg)] text-[var(--lc-dark-text)] border border-[var(--lc-dark-border-strong)]'
                  : 'bg-[var(--lc-light-surface)] text-[var(--lc-light-text)] border border-[var(--lc-light-border)]'
              }`}
            >
              <div className="space-y-6">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-medium ${
                        highlighted
                          ? 'text-[var(--lc-dark-text-muted)]'
                          : 'text-[var(--lc-light-text-muted)]'
                      }`}
                    >
                      {tier.audience[locale]}
                    </span>
                    {highlighted && (
                      <span className="px-2.5 py-0.5 rounded-full bg-[var(--lc-dark-surface)] border border-[var(--lc-dark-border)] text-[10px] font-mono text-[var(--lc-dark-text)]">
                        {locale === 'zh' ? '推荐' : 'Popular'}
                      </span>
                    )}
                  </div>
                  <h3 className="text-2xl font-bold mt-1.5 font-display tracking-tight">
                    {tier.name[locale]}
                  </h3>
                </div>

                {/* Big Tabular Price */}
                <div
                  className={`pb-6 border-b ${
                    highlighted
                      ? 'border-[var(--lc-dark-border)]'
                      : 'border-[var(--lc-light-border)]'
                  }`}
                >
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-5xl font-extrabold tracking-tight font-mono tabular-nums">
                      ${price}
                    </span>
                    <span
                      className={`text-xs ${
                        highlighted
                          ? 'text-[var(--lc-dark-text-muted)]'
                          : 'text-[var(--lc-light-text-muted)]'
                      }`}
                    >
                      {strings.perMonth}
                    </span>
                  </div>
                  <div
                    className={`text-[11px] mt-1.5 font-mono tabular-nums h-4 ${
                      highlighted
                        ? 'text-[var(--lc-dark-text-muted)]'
                        : 'text-[var(--lc-light-text-muted)]'
                    }`}
                  >
                    {cycle === 'annual' && savings > 0
                      ? `${strings.billedAnnually} · -$${savings}/yr`
                      : tier.id === 'starter'
                        ? locale === 'zh'
                          ? '含 $1.00 新用户赠送额度'
                          : 'Includes $1.00 welcome credit'
                        : ''}
                  </div>
                </div>

                {/* Highlights */}
                <ul className="space-y-3 text-xs">
                  {tier.highlights[locale].map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          highlighted
                            ? 'text-[var(--lc-dark-text)]'
                            : 'text-[var(--lc-light-text)]'
                        }`}
                        aria-hidden="true"
                      />
                      <span
                        className={
                          highlighted
                            ? 'text-[var(--lc-dark-text)]/85'
                            : 'text-[var(--lc-light-text-muted)]'
                        }
                      >
                        {item}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={isCurrent}
                onClick={() => setPendingTier(tier)}
                className={`mt-8 w-full h-11 rounded-full text-xs font-semibold transition-opacity ${
                  isCurrent
                    ? highlighted
                      ? 'bg-[var(--lc-dark-surface)] text-[var(--lc-dark-text-muted)] cursor-default'
                      : 'bg-[var(--lc-light-surface-subtle)] text-[var(--lc-light-text-muted)] cursor-default'
                    : highlighted
                      ? 'bg-[var(--lc-accent-on-dark)] hover:opacity-90 text-[var(--lc-dark-bg)]'
                      : 'bg-[var(--lc-accent)] hover:opacity-90 text-[var(--lc-accent-contrast)]'
                }`}
              >
                {isCurrent ? strings.currentPlan : strings.selectPlan}
              </button>
            </div>
          );
        })}
      </div>

      {/* One-Time Non-Expiring Credit Packs (Exact Match to Creem Products) */}
      <div className="bg-[var(--lc-light-surface)] rounded-3xl border border-[var(--lc-light-border)] p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center px-3 py-0.5 rounded-full bg-[var(--lc-accent-subtle-bg)] border border-[var(--lc-light-border)] text-[11px] font-mono text-[var(--lc-light-text)]">
              {locale === 'zh'
                ? '一次性买断 · 永不过期 · Creem 安全结算'
                : 'One-Time Credit Packs · Never Expire · Powered by Creem'}
            </div>
            <h3 className="text-xl sm:text-2xl font-bold text-[var(--lc-light-text)] font-display tracking-tight pt-1">
              {locale === 'zh' ? '按需购买 AI 与 MCP 积分包' : 'Pay-As-You-Go AI & MCP Credit Packs'}
            </h3>
            <p className="text-xs sm:text-sm text-[var(--lc-light-text-muted)]">
              {locale === 'zh'
                ? '不想订阅？直接一次性购买永不过期的 AI 生图与 Web MCP 积分包，支持 14 天内未使用退款。'
                : 'Prefer no subscription? Buy non-expiring AI render & Web MCP credits once. Backed by our 14-day refund policy.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            {
              id: 'pack_10',
              name: 'Indie Credit Pack',
              price: 9,
              credits: '$10.00',
              badge: locale === 'zh' ? '最受欢迎' : 'Most Popular',
              desc:
                locale === 'zh'
                  ? '$10.00 永不过期 AI 与 MCP 额度（约 125 次 Banana 3 生图）。'
                  : '$10.00 non-expiring AI & MCP credits (~125 Banana 3 renders).',
              featured: false,
            },
            {
              id: 'pack_30',
              name: 'Launch Pack',
              price: 25,
              credits: '$30.00',
              badge: locale === 'zh' ? '省 17%' : 'Save 17%',
              desc:
                locale === 'zh'
                  ? '$30.00 永不过期 AI 与 MCP 额度（约 375 次生图 + App Preview 视频）。'
                  : '$30.00 non-expiring AI & MCP credits (~375 renders + App Preview videos).',
              featured: true,
            },
            {
              id: 'pack_100',
              name: 'Studio Pack',
              price: 79,
              credits: '$100.00',
              badge: locale === 'zh' ? '超值工作室包' : 'Best Value',
              desc:
                locale === 'zh'
                  ? '$100.00 永不过期 AI 与 MCP 额度，适合多应用工作室。'
                  : '$100.00 non-expiring AI & MCP credits for multi-app studios.',
              featured: false,
            },
          ].map((pack) => (
            <div
              key={pack.id}
              className={`rounded-2xl p-5 flex flex-col justify-between border ${
                pack.featured
                  ? 'bg-[var(--lc-dark-bg)] text-[var(--lc-dark-text)] border-[var(--lc-dark-border-strong)]'
                  : 'bg-[var(--lc-light-bg)] text-[var(--lc-light-text)] border-[var(--lc-light-border)]'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold font-display">{pack.name}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono border ${
                      pack.featured
                        ? 'bg-[var(--lc-dark-surface)] border-[var(--lc-dark-border)] text-[var(--lc-dark-text)]'
                        : 'bg-[var(--lc-light-surface)] border-[var(--lc-light-border)] text-[var(--lc-light-text-muted)]'
                    }`}
                  >
                    {pack.badge}
                  </span>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-3xl font-extrabold font-mono tabular-nums">${pack.price}</span>
                  <span
                    className={`text-[11px] font-mono ${
                      pack.featured
                        ? 'text-[var(--lc-dark-text-muted)]'
                        : 'text-[var(--lc-light-text-muted)]'
                    }`}
                  >
                    {locale === 'zh' ? `一次性 · 含 ${pack.credits} 额度` : `one-time · ${pack.credits} credit`}
                  </span>
                </div>
                <p
                  className={`text-xs leading-relaxed ${
                    pack.featured
                      ? 'text-[var(--lc-dark-text)]/80'
                      : 'text-[var(--lc-light-text-muted)]'
                  }`}
                >
                  {pack.desc}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectPlan('pro')}
                className={`mt-5 w-full h-9 rounded-full text-xs font-semibold transition-opacity ${
                  pack.featured
                    ? 'bg-[var(--lc-accent-on-dark)] hover:opacity-90 text-[var(--lc-dark-bg)]'
                    : 'bg-[var(--lc-accent)] hover:opacity-90 text-[var(--lc-accent-contrast)]'
                }`}
              >
                {locale === 'zh' ? `购买 ${pack.name}` : `Buy ${pack.name}`}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Linear-Style 1px-Ruled Quota Matrix */}
      <div className="bg-[var(--lc-light-surface)] rounded-3xl border border-[var(--lc-light-border)] overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--lc-light-border)]">
          <h3 className="text-sm font-bold text-[var(--lc-light-text)] font-display">
            {strings.compareTitle}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--lc-light-border)] text-[var(--lc-light-text-muted)]">
                <th className="py-3.5 px-6 font-medium">
                  {locale === 'zh' ? '核心配额' : 'Quota'}
                </th>
                {PRICING_TIERS.map((t) => (
                  <th
                    key={t.id}
                    className="py-3.5 px-6 font-semibold text-[var(--lc-light-text)]"
                  >
                    {t.name[locale]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--lc-light-border)] font-mono tabular-nums">
              <tr>
                <td className="py-3.5 px-6 font-sans text-[var(--lc-light-text-muted)]">
                  {locale === 'zh' ? 'Nano Banana 3 生图额度 / 月' : 'Nano Banana 3 renders / mo'}
                </td>
                {PRICING_TIERS.map((t) => (
                  <td key={t.id} className="py-3.5 px-6 font-semibold text-[var(--lc-light-text)]">
                    {t.creditsPerMonth}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-sans text-[var(--lc-light-text-muted)]">
                  {locale === 'zh' ? '上架项目数' : 'Store projects'}
                </td>
                {PRICING_TIERS.map((t) => (
                  <td key={t.id} className="py-3.5 px-6 text-[var(--lc-light-text-muted)]">
                    {t.projectsLimit}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-sans text-[var(--lc-light-text-muted)]">
                  {locale === 'zh' ? '实时 Web MCP 端点' : 'Live Web MCP endpoints'}
                </td>
                {PRICING_TIERS.map((t) => (
                  <td key={t.id} className="py-3.5 px-6 text-[var(--lc-light-text-muted)]">
                    {t.mcpEndpoints}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-sans text-[var(--lc-light-text-muted)]">
                  {locale === 'zh' ? '像素导出上限' : 'Export resolution'}
                </td>
                {PRICING_TIERS.map((t) => (
                  <td key={t.id} className="py-3.5 px-6 text-[var(--lc-light-text-muted)]">
                    {t.resolutionCap}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmation Modal */}
      {pendingTier && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[var(--lc-dark-bg)]/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-[var(--lc-light-surface)] rounded-3xl border border-[var(--lc-light-border)] max-w-sm w-full p-6 space-y-5 animate-fade-up shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[var(--lc-light-text)] font-display">
                {strings.checkoutTitle}
              </h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setPendingTier(null)}
                className="text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-[var(--lc-light-bg)] border border-[var(--lc-light-border)] flex items-center justify-between">
              <div>
                <div className="text-sm font-bold text-[var(--lc-light-text)]">
                  {pendingTier.name[locale]}
                </div>
                <div className="text-xs text-[var(--lc-light-text-muted)] mt-0.5">
                  {cycle === 'annual' ? strings.annual : strings.monthly}
                </div>
              </div>
              <div className="text-xl font-extrabold font-mono tabular-nums text-[var(--lc-light-text)]">
                ${computeTierPrice(pendingTier, cycle)}
                <span className="text-xs font-normal text-[var(--lc-light-text-muted)]">
                  {strings.perMonth}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleConfirm}
              className="w-full h-11 rounded-full bg-[var(--lc-accent)] hover:opacity-90 text-[var(--lc-accent-contrast)] text-sm font-semibold transition-opacity"
            >
              {strings.checkoutConfirm}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
