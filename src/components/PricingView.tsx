import React, { useState } from 'react';
import { Check, Sparkles, X } from 'lucide-react';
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
  activePlan: PlanId;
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
      {/* Header + Billing Cycle Capsule */}
      <div className="text-center space-y-4 max-w-2xl mx-auto">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-[11px] font-mono font-semibold text-amber-800">
          <Sparkles className="w-3.5 h-3.5 text-amber-600" />
          <span>
            {locale === 'zh'
              ? '新用户注册即赠 $1.00 AI 体验额度 · 透明三档方案'
              : '$1.00 Free Welcome Credit on Sign-Up · 3 Simple Plans'}
          </span>
        </div>

        <h2 className="text-3xl sm:text-[42px] font-bold tracking-[-0.03em] text-[#111111] font-display leading-tight">
          {strings.title}
        </h2>
        <p className="text-sm text-[#52524E]">{strings.subtitle}</p>

        <div className="pt-2 flex justify-center">
          <div className="inline-flex items-center rounded-full bg-white border border-black/[0.08] p-1 shadow-[0_2px_12px_rgba(17,17,17,0.04)]">
            <button
              type="button"
              onClick={() => setCycle('monthly')}
              className={`h-9 px-5 rounded-full text-xs font-semibold transition-all ${
                cycle === 'monthly'
                  ? 'bg-[#111111] text-white'
                  : 'text-[#52524E] hover:text-[#111111]'
              }`}
            >
              {strings.monthly}
            </button>
            <button
              type="button"
              onClick={() => setCycle('annual')}
              className={`h-9 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-2 transition-all ${
                cycle === 'annual'
                  ? 'bg-[#111111] text-white'
                  : 'text-[#52524E] hover:text-[#111111]'
              }`}
            >
              <span>{strings.annual}</span>
              <span
                className={`text-[10px] font-mono ${
                  cycle === 'annual' ? 'text-amber-300' : 'text-amber-700'
                }`}
              >
                {strings.saveBadge}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* 3 Audience-Named Tiers (Sonos Alabaster outer + Suno Obsidian center Pro) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
        {PRICING_TIERS.map((tier) => {
          const price = computeTierPrice(tier, cycle);
          const savings = computeAnnualSavings(tier);
          const isCurrent = activePlan === tier.id;
          const highlighted = Boolean(tier.highlighted);

          return (
            <div
              key={tier.id}
              className={`relative rounded-3xl p-7 flex flex-col justify-between transition-all duration-500 hover:-translate-y-1 ${
                highlighted
                  ? 'bg-[#0C0C0F] text-white border border-white/[0.14] shadow-[0_24px_70px_rgba(9,9,11,0.28)]'
                  : 'bg-white text-[#111111] border border-black/[0.08] shadow-[0_2px_20px_rgba(17,17,17,0.03)]'
              }`}
            >
              {highlighted && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-amber-300/70 to-transparent"
                />
              )}

              <div className="space-y-6">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-medium ${
                        highlighted ? 'text-amber-300' : 'text-[#52524E]'
                      }`}
                    >
                      {tier.audience[locale]}
                    </span>
                    {highlighted && (
                      <span className="px-2.5 py-0.5 rounded-full bg-white/[0.08] border border-white/[0.12] text-[10px] font-mono text-amber-300">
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
                    highlighted ? 'border-white/[0.1]' : 'border-black/[0.07]'
                  }`}
                >
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-5xl font-extrabold tracking-tight font-mono tabular-nums">
                      ${price}
                    </span>
                    <span
                      className={`text-xs ${
                        highlighted ? 'text-zinc-400' : 'text-[#52524E]'
                      }`}
                    >
                      {strings.perMonth}
                    </span>
                  </div>
                  <div
                    className={`text-[11px] mt-1.5 font-mono tabular-nums h-4 ${
                      highlighted ? 'text-emerald-300' : 'text-emerald-700'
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
                          highlighted ? 'text-amber-300' : 'text-[#111111]'
                        }`}
                        aria-hidden="true"
                      />
                      <span className={highlighted ? 'text-zinc-200' : 'text-[#3F3F3C]'}>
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
                className={`mt-8 w-full h-11 rounded-full text-xs font-semibold transition-all ${
                  isCurrent
                    ? highlighted
                      ? 'bg-white/10 text-zinc-400 cursor-default'
                      : 'bg-black/[0.05] text-zinc-500 cursor-default'
                    : highlighted
                      ? 'bg-white hover:bg-zinc-200 text-[#09090B]'
                      : 'bg-[#111111] hover:bg-zinc-800 text-white'
                }`}
              >
                {isCurrent ? strings.currentPlan : strings.selectPlan}
              </button>
            </div>
          );
        })}
      </div>

      {/* Restrained Linear-Style 1px-Ruled Quota Matrix */}
      <div className="bg-white rounded-3xl border border-black/[0.08] overflow-hidden">
        <div className="px-6 py-4 border-b border-black/[0.06]">
          <h3 className="text-sm font-bold text-[#111111] font-display">
            {strings.compareTitle}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-black/[0.06] text-[#52524E]">
                <th className="py-3.5 px-6 font-medium">
                  {locale === 'zh' ? '核心配额' : 'Quota'}
                </th>
                {PRICING_TIERS.map((t) => (
                  <th key={t.id} className="py-3.5 px-6 font-semibold text-[#111111]">
                    {t.name[locale]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] font-mono tabular-nums">
              <tr>
                <td className="py-3.5 px-6 font-sans text-[#52524E]">
                  {locale === 'zh' ? 'Nano Banana 3 生图额度 / 月' : 'Nano Banana 3 renders / mo'}
                </td>
                {PRICING_TIERS.map((t) => (
                  <td key={t.id} className="py-3.5 px-6 font-semibold text-[#111111]">
                    {t.creditsPerMonth}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-sans text-[#52524E]">
                  {locale === 'zh' ? '上架项目数' : 'Store projects'}
                </td>
                {PRICING_TIERS.map((t) => (
                  <td key={t.id} className="py-3.5 px-6 text-[#3F3F3C]">
                    {t.projectsLimit}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-sans text-[#52524E]">
                  {locale === 'zh' ? '实时 Web MCP 端点' : 'Live Web MCP endpoints'}
                </td>
                {PRICING_TIERS.map((t) => (
                  <td key={t.id} className="py-3.5 px-6 text-[#3F3F3C]">
                    {t.mcpEndpoints}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-sans text-[#52524E]">
                  {locale === 'zh' ? '像素导出上限' : 'Export resolution'}
                </td>
                {PRICING_TIERS.map((t) => (
                  <td key={t.id} className="py-3.5 px-6 text-[#3F3F3C]">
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
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-3xl border border-black/[0.08] max-w-sm w-full p-6 space-y-5 animate-fade-up shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#111111] font-display">
                {strings.checkoutTitle}
              </h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setPendingTier(null)}
                className="text-zinc-400 hover:text-[#111111]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-[#FAF9F6] border border-black/[0.07] flex items-center justify-between">
              <div>
                <div className="text-sm font-bold text-[#111111]">
                  {pendingTier.name[locale]}
                </div>
                <div className="text-xs text-[#52524E] mt-0.5">
                  {cycle === 'annual' ? strings.annual : strings.monthly}
                </div>
              </div>
              <div className="text-xl font-extrabold font-mono tabular-nums text-[#111111]">
                ${computeTierPrice(pendingTier, cycle)}
                <span className="text-xs font-normal text-[#52524E]">
                  {strings.perMonth}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleConfirm}
              className="w-full h-11 rounded-full bg-[#111111] hover:bg-zinc-800 text-white text-sm font-semibold transition-colors"
            >
              {strings.checkoutConfirm}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
