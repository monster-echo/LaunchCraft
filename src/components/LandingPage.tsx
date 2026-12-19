import React from 'react';
import {
  ArrowRight,
  Globe,
  Layers,
  ShieldCheck,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { Locale, StudioStrings } from '../i18n/dictionary';
import type { StoreTemplate } from '../types/storeListing';
import { CURATED_TEMPLATES, STUDIO_ASSETS } from '../data/presets';
import type { PlanId } from '../utils/studioHelpers';
import { SafeImage } from './SafeImage';
import { PricingView } from './PricingView';
import { SlotWireframeMini } from './TemplateStudioView';

interface LandingPageProps {
  user: User | null;
  authLoading: boolean;
  authError: string;
  locale: Locale;
  activePlan: PlanId;
  templates?: StoreTemplate[];
  pricingStrings: StudioStrings['pricing'];
  onToggleLocale: () => void;
  onGoogleSignIn: () => void;
  onEnterStudio: (templateId?: string) => void;
  onSelectPlan: (planId: PlanId) => void;
  onDismissError: () => void;
}

const GoogleGIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
    />
  </svg>
);

export const LandingPage: React.FC<LandingPageProps> = ({
  user,
  authLoading,
  authError,
  locale,
  activePlan,
  templates = CURATED_TEMPLATES,
  pricingStrings,
  onToggleLocale,
  onGoogleSignIn,
  onEnterStudio,
  onSelectPlan,
  onDismissError,
}) => {
  const copy =
    locale === 'zh'
      ? {
          navFeatures: '核心能力',
          navTemplates: '视觉模板',
          navPricing: '定价',
          openStudio: '进入 Studio',
          googleCta: '使用 Google 登录（注册即赠 $1.00）',
          signingIn: '正在连接 Google...',
          tryDemo: '直接体验演示',
          eyebrow: 'Apple App Store · Google Play · 鸿蒙 AppGallery',
          heroTitle: '三端应用商店视觉与 MCP，一站直出',
          heroSub:
            '用 Gemini 对话 + Nano Banana 3 商业改图，实景核对三端像素规格，零拒审红线一键发版。',
          pillars: [
            {
              icon: Wand2,
              title: 'Gemini 对话实时改图',
              desc: '点选任意截图、图标或置顶大图，对话调用 Nano Banana 3 商业精修并支持一键撤回。',
            },
            {
              icon: Layers,
              title: '三端物理规格隔离',
              desc: 'Apple 6.3" 搜索三联、Google Play 1024×500 安全区、鸿蒙 17 字简介实景核对。',
            },
            {
              icon: ShieldCheck,
              title: '27 项防拒审与 Web MCP',
              desc: '自动校验 app-ads.txt、隐私合规与像素红线，一键发布 IDE 可调用的 MCP 服务。',
            },
          ],
          templatesTitle: '大厂级商业视觉轨道',
          templatesCta: '在 Studio 中套用',
          ctaTitle: '准备发版你的下一款应用？',
        }
      : {
          navFeatures: 'Features',
          navTemplates: 'Templates',
          navPricing: 'Pricing',
          openStudio: 'Open Studio',
          googleCta: 'Continue with Google ($1.00 Free Credit)',
          signingIn: 'Signing in...',
          tryDemo: 'Try Live Demo',
          eyebrow: 'Apple App Store · Google Play · HarmonyOS',
          heroTitle: 'Ship store-ready visuals & MCP in minutes',
          heroSub:
            'Edit screenshots conversationally with Gemini + Nano Banana 3, verify 3-platform storefront layouts, and publish a live Web MCP.',
          pillars: [
            {
              icon: Wand2,
              title: 'Gemini Visual Copilot',
              desc: 'Click any screenshot, icon, or Feature Graphic and iterate directly with Nano Banana 3 and 1-click revert.',
            },
            {
              icon: Layers,
              title: '3-Platform Isolation',
              desc: 'Apple 6.3" 20% search 3-up, Google Play 1024×500 safe guides, and HarmonyOS AppGallery specs side by side.',
            },
            {
              icon: ShieldCheck,
              title: '27 Redlines & Live MCP',
              desc: 'Validate app-ads.txt, privacy gates, and exact pixels—then expose everything to Cursor & Claude via Web MCP.',
            },
          ],
          templatesTitle: 'Commercial Visual Tracks',
          templatesCta: 'Use in Studio',
          ctaTitle: 'Ready to ship your next release?',
        };

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#0B0F19] flex flex-col overflow-x-hidden">
      {/* Strictly 3-Zone Marketing Top Bar */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-slate-200/80">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-6">
          <a
            href="#top"
            className="text-lg font-extrabold tracking-tight text-[#0B0F19] whitespace-nowrap shrink-0 font-display"
          >
            LaunchCraft
          </a>

          <nav
            aria-label="Landing Navigation"
            className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600"
          >
            <a href="#features" className="hover:text-[#0B0F19] transition-colors">
              {copy.navFeatures}
            </a>
            <a href="#templates" className="hover:text-[#0B0F19] transition-colors">
              {copy.navTemplates}
            </a>
            <a href="#pricing" className="hover:text-[#0B0F19] transition-colors">
              {copy.navPricing}
            </a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={onToggleLocale}
              className="h-9 px-2 sm:px-2.5 text-xs font-medium text-slate-600 hover:text-[#0B0F19] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              {locale === 'en' ? '中文' : 'EN'}
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => onEnterStudio()}
                className="h-9 px-3.5 sm:px-4 rounded-lg bg-[#0B0F19] hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                {copy.openStudio}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={authLoading}
                onClick={onGoogleSignIn}
                className="h-9 px-3 sm:px-3.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-[#0B0F19] text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <GoogleGIcon className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">
                  {authLoading ? copy.signingIn : copy.googleCta}
                </span>
                <span className="sm:hidden">
                  {authLoading ? '...' : locale === 'zh' ? '登录' : 'Sign in'}
                </span>
              </button>
            )}
          </div>
        </div>
      </header>

      {authError && (
        <div
          role="alert"
          className="max-w-[1280px] w-full mx-auto px-4 sm:px-6 pt-4"
        >
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-4">
            <span>{authError}</span>
            <button
              type="button"
              onClick={onDismissError}
              className="font-semibold hover:underline shrink-0"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* HERO SECTION: Visual-First Above the Fold */}
      <section
        id="top"
        className="max-w-[1280px] w-full mx-auto px-4 sm:px-6 pt-12 sm:pt-16 pb-16"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Left 5 Cols: Punchy Headline + Firebase Google Sign-In CTA */}
          <div className="lg:col-span-5 space-y-6 animate-fade-up">
            <div className="text-xs font-semibold text-[#2563EB] tracking-wide">
              {copy.eyebrow}
            </div>

            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-[#0B0F19] leading-[1.08] font-display">
              {copy.heroTitle}
            </h1>

            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              {copy.heroSub}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {user ? (
                <button
                  type="button"
                  onClick={() => onEnterStudio()}
                  className="h-12 px-6 rounded-xl bg-[#0B0F19] hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  {copy.openStudio}
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={onGoogleSignIn}
                    className="h-12 px-5 rounded-xl bg-[#0B0F19] hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2.5 transition-colors shadow-sm"
                  >
                    <span className="w-6 h-6 rounded-full bg-white flex items-center justify-center shrink-0">
                      <GoogleGIcon className="w-3.5 h-3.5" />
                    </span>
                    {authLoading ? copy.signingIn : copy.googleCta}
                  </button>

                  <button
                    type="button"
                    onClick={() => onEnterStudio()}
                    className="h-12 px-5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[#0B0F19] text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    {copy.tryDemo}
                    <ArrowRight className="w-4 h-4 text-slate-400" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Right 7 Cols: Animated 3-Platform Visual Stage */}
          <div className="lg:col-span-7">
            <div className="relative rounded-3xl border border-slate-200 bg-gradient-to-br from-[#0B1224] via-[#101C3A] to-[#0E1629] p-6 sm:p-8 overflow-hidden min-h-[460px] flex flex-col justify-between">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-30"
                style={{
                  backgroundImage:
                    'radial-gradient(circle at 20% 20%, rgba(59,130,246,0.5), transparent 50%), radial-gradient(circle at 82% 80%, rgba(16,185,129,0.3), transparent 48%)',
                }}
              />

              <div className="relative z-10 grid grid-cols-12 gap-4 items-end">
                {/* Apple 6.3" Floating Frame */}
                <div className="col-span-5 animate-float-slow">
                  <div className="relative rounded-[24px] overflow-hidden border border-white/20 bg-slate-900 aspect-[9/16] shadow-2xl">
                    <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-10 w-14 h-3.5 rounded-full bg-black/90" />
                    <SafeImage
                      src={STUDIO_ASSETS.gamePopout}
                      alt="Apple App Store 6.3-inch visual"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/85 via-black/35 to-transparent">
                      <div className="text-[11px] font-mono text-blue-200">
                        App Store · 1206×2622
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Stack: Google Play + Editorial + Live Gemini Chat Prompt */}
                <div className="col-span-7 space-y-4">
                  <div className="animate-float-delayed rounded-2xl overflow-hidden border border-white/20 bg-slate-900 relative aspect-[1024/500] shadow-2xl">
                    <SafeImage
                      src={STUDIO_ASSETS.featureGraphic}
                      alt="Google Play 1024x500 Feature Graphic"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-9 h-9 rounded-full bg-black/55 border border-white/30 flex items-center justify-center text-white text-xs pl-0.5">
                        ▶
                      </div>
                    </div>
                    <div className="absolute bottom-2 left-3 text-[11px] font-mono text-white drop-shadow">
                      Google Play · 1024×500
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3.5">
                    <div className="rounded-2xl overflow-hidden border border-white/15 bg-slate-900 relative aspect-[4/3]">
                      <SafeImage
                        src={STUDIO_ASSETS.editorialAi}
                        alt="Editorial Glass UI Showcase"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-x-0 bottom-0 px-3 py-1.5 bg-gradient-to-t from-black/80 to-transparent text-[11px] font-mono text-white">
                        AppGallery · 1080×1920
                      </div>
                    </div>

                    <div className="rounded-2xl border border-white/15 bg-white/8 backdrop-blur-sm p-3.5 flex flex-col justify-between">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                        <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                        <span>Gemini Copilot</span>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-snug mt-2">
                        {locale === 'zh'
                          ? '“去掉黑框，增强 3D 破框光感并优化顶部 20% 留白”'
                          : '“Remove bezel, add 3D pop-out rim light & 20% headroom”'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3 CORE CAPABILITIES */}
      <section
        id="features"
        className="max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-14 border-t border-slate-200/80"
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {copy.pillars.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3"
              >
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center">
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </div>
                <h2 className="text-base font-bold text-[#0B0F19] font-display">
                  {item.title}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {item.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* VISUAL TEMPLATE SHOWCASE */}
      <section
        id="templates"
        className="max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-14 border-t border-slate-200/80 space-y-6"
      >
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B0F19] font-display">
            {copy.templatesTitle}
          </h2>
          <button
            type="button"
            onClick={() => onEnterStudio()}
            className="text-xs font-semibold text-[#2563EB] hover:underline inline-flex items-center gap-1"
          >
            {copy.templatesCta}
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {templates.slice(0, 6).map((tpl) => {
            const realShots = tpl.realListing?.screenshots || [];
            const bgCss =
              tpl.backdropCss ||
              `linear-gradient(155deg, ${tpl.palette[0]} 0%, ${tpl.palette[1]} 100%)`;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => onEnterStudio(tpl.id)}
                className="group bg-white rounded-2xl border border-slate-200 p-4 text-left hover:border-[#2563EB] transition-all flex flex-col justify-between gap-4"
              >
                {/* Live Real Published Screenshots (or fallback schematic while hydrating) */}
                <div className="grid grid-cols-3 gap-2">
                  {realShots.length > 0
                    ? realShots.slice(0, 3).map((shotUrl, idx) => (
                        <div
                          key={shotUrl}
                          className="aspect-[9/16] rounded-xl overflow-hidden bg-slate-900 border border-slate-200"
                        >
                          <SafeImage
                            src={shotUrl}
                            alt={`${tpl.realListing?.trackName || tpl.name} ${idx + 1}`}
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        </div>
                      ))
                    : (tpl.slotBlueprints || []).map((s) => (
                        <SlotWireframeMini
                          key={s.slot}
                          framing={s.framing}
                          backdropCss={bgCss}
                          accentHex={tpl.palette[2] || '#2563EB'}
                          slotNum={s.slot}
                          label={s.headlineFormula[locale]}
                        />
                      ))}
                </div>

                {/* Tight Breakdown: Real App Icon + Title + Store Info */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {tpl.realListing?.iconUrl && (
                        <div className="w-8 h-8 rounded-lg overflow-hidden border border-slate-200 shrink-0 bg-slate-100">
                          <SafeImage
                            src={tpl.realListing.iconUrl}
                            alt={tpl.realListing.trackName}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                      <div className="text-sm font-bold text-[#0B0F19] truncate">
                        {tpl.realListing?.trackName ||
                          (locale === 'en' && tpl.nameEn ? tpl.nameEn : tpl.name)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {tpl.palette.slice(0, 4).map((hex) => (
                        <span
                          key={hex}
                          className="w-2.5 h-2.5 rounded-full border border-slate-300"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="text-[11px] font-medium text-[#2563EB] truncate">
                    {tpl.realListing
                      ? `${tpl.realListing.developer} · ${tpl.realListing.primaryGenre}${
                          tpl.realListing.rating ? ` · ★ ${tpl.realListing.rating}` : ''
                        }`
                      : tpl.storeRank?.[locale]}
                  </div>
                  <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                    {tpl.realListing?.description || tpl.backdropSpec?.[locale]}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* PRICING SECTION */}
      <section
        id="pricing"
        className="max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-14 border-t border-slate-200/80"
      >
        <PricingView
          activePlan={activePlan}
          locale={locale}
          strings={pricingStrings}
          onSelectPlan={onSelectPlan}
        />
      </section>

      {/* FINAL CONVERSION CTA */}
      <section className="max-w-[1280px] w-full mx-auto px-4 sm:px-6 pb-16">
        <div className="rounded-3xl bg-[#0B0F19] text-white px-6 py-12 text-center space-y-5">
          <h2 className="text-2xl sm:text-3xl font-bold font-display">
            {copy.ctaTitle}
          </h2>
          <div className="flex justify-center">
            {user ? (
              <button
                type="button"
                onClick={() => onEnterStudio()}
                className="h-11 px-6 rounded-xl bg-[#2563EB] hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                {copy.openStudio}
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={authLoading}
                onClick={onGoogleSignIn}
                className="h-11 px-5 rounded-xl bg-white hover:bg-slate-100 text-[#0B0F19] text-sm font-semibold inline-flex items-center gap-2.5 transition-colors"
              >
                <GoogleGIcon className="w-4 h-4" />
                {authLoading ? copy.signingIn : copy.googleCta}
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
