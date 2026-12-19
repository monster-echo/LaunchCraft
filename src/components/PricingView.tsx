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
    <div className="space-y-10 max-w-[1120px] mx-auto py-2">
      {/* Header + Billing Cycle Segmented Control */}
      <div className="text-center space-y-4 max-w-2xl mx-auto">
        <h2 className="text-3xl sm:text-[40px] font-bold tracking-tight text-[#0B0F19] font-display leading-tight">
          {strings.title}
        </h2>
        <p className="text-sm text-slate-600">{strings.subtitle}</p>

        <div className="pt-1 flex justify-center">
          <div className="inline-flex items-center rounded-xl bg-white border border-slate-200 p-1">
            <button
              type="button"
              onClick={() => setCycle('monthly')}
              className={`h-9 px-4 rounded-lg text-xs font-semibold transition-colors ${
                cycle === 'monthly'
                  ? 'bg-[#0B0F19] text-white'
                  : 'text-slate-600 hover:text-[#0B0F19]'
              }`}
            >
              {strings.monthly}
            </button>
            <button
              type="button"
              onClick={() => setCycle('annual')}
              className={`h-9 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
                cycle === 'annual'
                  ? 'bg-[#0B0F19] text-white'
                  : 'text-slate-600 hover:text-[#0B0F19]'
              }`}
            >
              <span>{strings.annual}</span>
              <span
                className={`text-[11px] font-mono ${
                  cycle === 'annual' ? 'text-emerald-300' : 'text-emerald-700'
                }`}
              >
                {strings.saveBadge}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* 3 Audience-Named Tiers */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
        {PRICING_TIERS.map((tier) => {
          const price = computeTierPrice(tier, cycle);
          const savings = computeAnnualSavings(tier);
          const isCurrent = activePlan === tier.id;
          const highlighted = Boolean(tier.highlighted);

          return (
            <div
              key={tier.id}
              className={`rounded-2xl p-6 flex flex-col justify-between transition-all ${
                highlighted
                  ? 'bg-[#0B0F19] text-white border border-[#0B0F19] ring-2 ring-[#2563EB]/30'
                  : 'bg-white text-[#0B0F19] border border-slate-200'
              }`}
            >
              <div className="space-y-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-medium ${
                        highlighted ? 'text-blue-300' : 'text-[#2563EB]'
                      }`}
                    >
                      {tier.audience[locale]}
                    </span>
                    {highlighted && (
                      <Sparkles className="w-4 h-4 text-blue-400" aria-hidden="true" />
                    )}
                  </div>
                  <h2 className="text-xl font-bold mt-1 font-display">
                    {tier.name[locale]}
                  </h2>
                </div>

                {/* Big Tabular Price */}
                <div className="pb-5 border-b border-current/10">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-4xl font-extrabold tracking-tight font-mono tabular-nums">
                      ${price}
                    </span>
                    <span
                      className={`text-xs ${
                        highlighted ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {strings.perMonth}
                    </span>
                  </div>
                  <div
                    className={`text-[11px] mt-1 font-mono tabular-nums h-4 ${
                      highlighted ? 'text-emerald-300' : 'text-emerald-700'
                    }`}
                  >
                    {cycle === 'annual' && savings > 0
                      ? `${strings.billedAnnually} · -$${savings}/yr`
                      : ''}
                  </div>
                </div>

                {/* Highlights */}
                <ul className="space-y-2.5 text-xs">
                  {tier.highlights[locale].map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          highlighted ? 'text-blue-400' : 'text-[#2563EB]'
                        }`}
                        aria-hidden="true"
                      />
                      <span className={highlighted ? 'text-slate-200' : 'text-slate-700'}>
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
                className={`mt-7 w-full h-11 rounded-xl text-xs font-semibold transition-colors ${
                  isCurrent
                    ? highlighted
                      ? 'bg-white/15 text-slate-300 cursor-default'
                      : 'bg-slate-100 text-slate-500 cursor-default'
                    : highlighted
                      ? 'bg-[#2563EB] hover:bg-blue-500 text-white'
                      : 'bg-[#0B0F19] hover:bg-slate-800 text-white'
                }`}
              >
                {isCurrent ? strings.currentPlan : strings.selectPlan}
              </button>
            </div>
          );
        })}
      </div>

      {/* Concrete Numeric Specification Matrix */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100">
          <h3 className="text-sm font-bold text-[#0B0F19]">{strings.compareTitle}</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-slate-500">
                <th className="py-3 px-5 font-medium">
                  {locale === 'zh' ? '核心配额' : 'Quota'}
                </th>
                {PRICING_TIERS.map((t) => (
                  <th
                    key={t.id}
                    className="py-3 px-5 font-semibold text-[#0B0F19]"
                  >
                    {t.name[locale]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              <tr>
                <td className="py-3 px-5 font-sans text-slate-600">
                  {locale === 'zh' ? 'Nano Banana 3 生图额度 / 月' : 'Nano Banana 3 renders / mo'}
                </td>
                {PRICING_TIERS.map((t) => (
                  <td key={t.id} className="py-3 px-5 font-semibold text-[#0B0F19]">
                    {t.creditsPerMonth}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-5 font-sans text-slate-600">
                  {locale === 'zh' ? '上架项目数' : 'Store projects'}
                </td>
                {PRICING_TIERS.map((t) => (
                  <td key={t.id} className="py-3 px-5 text-slate-700">
                    {t.projectsLimit}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-5 font-sans text-slate-600">
                  {locale === 'zh' ? '实时 Web MCP 端点' : 'Live Web MCP endpoints'}
                </td>
                {PRICING_TIERS.map((t) => (
                  <td key={t.id} className="py-3 px-5 text-slate-700">
                    {t.mcpEndpoints}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-5 font-sans text-slate-600">
                  {locale === 'zh' ? '像素导出上限' : 'Export resolution'}
                </td>
                {PRICING_TIERS.map((t) => (
                  <td key={t.id} className="py-3 px-5 text-slate-700">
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
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-6 space-y-5 animate-fade-up">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0B0F19]">
                {strings.checkoutTitle}
              </h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setPendingTier(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <div>
                <div className="text-sm font-bold text-[#0B0F19]">
                  {pendingTier.name[locale]}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {cycle === 'annual' ? strings.annual : strings.monthly}
                </div>
              </div>
              <div className="text-xl font-extrabold font-mono tabular-nums text-[#0B0F19]">
                ${computeTierPrice(pendingTier, cycle)}
                <span className="text-xs font-normal text-slate-500">
                  {strings.perMonth}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleConfirm}
              className="w-full h-11 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
            >
              {strings.checkoutConfirm}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
