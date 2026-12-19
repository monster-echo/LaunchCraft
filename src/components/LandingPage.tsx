import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  Globe,
  Layers,
  Mail,
  MoveHorizontal,
  ScanSearch,
  Sparkles,
  Terminal,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { Locale, StudioStrings } from '../i18n/dictionary';
import type { StoreTemplate } from '../types/storeListing';
import { CURATED_TEMPLATES, SCREWOUT_REAL_ASSETS } from '../data/presets';
import type { PlanId } from '../utils/studioHelpers';
import { SafeImage } from './SafeImage';
import { PricingView } from './PricingView';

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

const INDIE_CONTACT_EMAIL = 'hello@launchcraft.studio';
const INDIE_GITHUB_URL = 'https://github.com/monster-echo/LaunchCraft';
const HERO_BEFORE_IMG = SCREWOUT_REAL_ASSETS.slot1;
const HERO_AFTER_IMG = '/src/assets/images/screwout/slot_01_remake.jpg';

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
  const [splitPos, setSplitPos] = useState(54);
  const [userDragging, setUserDragging] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const compareRef = useRef<HTMLDivElement | null>(null);

  // Subtle living wipe motion until the user interacts
  useEffect(() => {
    if (userDragging) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = (now - start) / 1000;
      const next = 50 + Math.sin(elapsed * 0.85) * 24;
      setSplitPos(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [userDragging]);

  const updateSplitFromPointer = (clientX: number) => {
    const rect = compareRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const pct = Math.max(8, Math.min(92, ((clientX - rect.left) / rect.width) * 100));
    setSplitPos(pct);
  };

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(INDIE_CONTACT_EMAIL);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      // ignore clipboard denial
    }
  };

  const marqueeItems = [...templates.slice(0, 12), ...templates.slice(0, 12)];

  const copy =
    locale === 'zh'
      ? {
          navCraft: '工艺流程',
          navGallery: '真实模板',
          navPricing: '定价',
          navContact: '联系',
          openStudio: '进入 Studio',
          googleCta: 'Google 登录 · 赠 $1.00',
          signingIn: '正在连接...',
          tryDemo: '直接体验演示',
          eyebrow: '253+ 真实畅销榜模板 · Gemini 诊断 · Banana 3 重绘 · Web MCP',
          heroLine1: '把你的截图，锻造成',
          heroAccent: '畅销榜级海报',
          heroSub: '对标真实爆款视觉构图，用 AI 一键生成三端合规宣传图与上架文案。',
          beforeTag: '原版截图 · 62分',
          afterTag: 'Banana 3 重做 · 96分',
          dragHint: '左右拖动对比',
          marqueeEyebrow: 'LIVE STOREFRONT GALLERY',
          marqueeTitle: '253+ 真实上架标杆，点选即复刻',
          marqueeCta: '打开全部模板库',
          workflowEyebrow: 'HOW IT WORKS',
          workflowTitle: '三步，完成从实机图到三端发版',
          steps: [
            {
              num: '01',
              icon: ScanSearch,
              title: '双图对比诊断',
              desc: '对照 253 款真实榜单图，秒出优缺点与构图评分。',
            },
            {
              num: '02',
              icon: Layers,
              title: '分层与局部精修',
              desc: '保留你的画风，用 Banana 3 重绘并框选局部微调。',
            },
            {
              num: '03',
              icon: Terminal,
              title: '专属 Key 接入 MCP',
              desc: '登录赠 $1.00 额度，Cursor / Claude 直接调用全流程。',
            },
          ],
          ctaTitle: '让你的下一款产品，第一眼就像大作',
          ctaSub: '注册即赠 $1.00 体验额度 · 253 款模板与三端校验永久免费',
          footerMaker: '由独立开发者倾心打造 · 专注 Apple / Google Play / 鸿蒙上架视觉与文案资料',
          contactLabel: '独立开发者直联',
          copyEmail: '复制邮箱',
          copied: '已复制',
          sendEmail: '发邮件联系',
        }
      : {
          navCraft: 'Craft',
          navGallery: 'Templates',
          navPricing: 'Pricing',
          navContact: 'Contact',
          openStudio: 'Open Studio',
          googleCta: 'Start Free · $1.00 Credit',
          signingIn: 'Connecting...',
          tryDemo: 'Explore Live Demo',
          eyebrow: '253+ Live Store Templates · Gemini Audit · Banana 3 · Web MCP',
          heroLine1: 'Turn raw screenshots into',
          heroAccent: 'chart-topping visuals',
          heroSub:
            'Benchmark against 253 real published hits. Remake posters, copy & MCP packages in minutes.',
          beforeTag: 'Raw Screen · 62/100',
          afterTag: 'Banana 3 · 96/100',
          dragHint: 'Drag to compare',
          marqueeEyebrow: 'LIVE STOREFRONT GALLERY',
          marqueeTitle: '253+ real published apps, ready to replicate',
          marqueeCta: 'Browse full library',
          workflowEyebrow: 'HOW IT WORKS',
          workflowTitle: 'Three kinetic steps to store-ready assets',
          steps: [
            {
              num: '01',
              icon: ScanSearch,
              title: 'Compare & Diagnose',
              desc: 'Side-by-side Gemini audit against real top-grossing frames.',
            },
            {
              num: '02',
              icon: Layers,
              title: 'Layered Banana 3 Remake',
              desc: 'Keep your art style. Refine any layer or masked region.',
            },
            {
              num: '03',
              icon: Terminal,
              title: 'Ship via Personal MCP',
              desc: '$1.00 free credit on sign-up. Run all 11 tools in Cursor.',
            },
          ],
          ctaTitle: 'Make your next release look iconic at first glance',
          ctaSub: '$1.00 free AI credit on sign-up · 253 templates & 27-rule audits free',
          footerMaker:
            'Crafted independently for app & game makers — store visuals, copy, and live MCP.',
          contactLabel: 'Direct Maker Contact',
          copyEmail: 'Copy Email',
          copied: 'Copied',
          sendEmail: 'Email Me',
        };

  return (
    <div id="top" className="min-h-screen bg-[#FAF9F6] text-[#111111] flex flex-col overflow-x-hidden">
      {/* ============================================================
          OBSIDIAN GLASS TOP BAR (Minimal 3-Zone Navigation)
      ============================================================ */}
      <header className="fixed top-0 inset-x-0 z-40 bg-[#09090B]/75 backdrop-blur-xl border-b border-white/[0.08]">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <a
            href="#top"
            className="text-base sm:text-lg font-extrabold tracking-tight text-white font-display inline-flex items-center gap-2 shrink-0"
          >
            <span className="w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.9)]" />
            LaunchCraft
          </a>

          <nav
            aria-label="Landing Navigation"
            className="hidden md:flex items-center gap-8 text-xs font-medium text-zinc-400"
          >
            <a href="#craft" className="hover:text-white transition-colors">
              {copy.navCraft}
            </a>
            <a href="#templates" className="hover:text-white transition-colors">
              {copy.navGallery}
            </a>
            <a href="#pricing" className="hover:text-white transition-colors">
              {copy.navPricing}
            </a>
            <a href="#contact" className="hover:text-white transition-colors">
              {copy.navContact}
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onToggleLocale}
              className="h-8 px-2.5 rounded-full text-xs font-medium text-zinc-400 hover:text-white hover:bg-white/[0.06] inline-flex items-center gap-1.5 transition-colors"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{locale === 'en' ? '中文' : 'EN'}</span>
            </button>

            <button
              type="button"
              onClick={() => onEnterStudio()}
              className="h-9 px-4 rounded-full bg-white hover:bg-zinc-200 text-[#09090B] text-xs font-semibold inline-flex items-center gap-1.5 transition-all"
            >
              <span>{copy.openStudio}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* ============================================================
          SECTION 1: SUNO-INSPIRED OBSIDIAN CINEMA HERO
          (Ambient Aurora + Interactive Live Before/After Wipe)
      ============================================================ */}
      <section className="relative bg-[#09090B] text-white pt-28 sm:pt-32 pb-20 sm:pb-28 overflow-hidden">
        {/* Slow-drifting organic warm amber & deep indigo ambient aurora */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -left-24 w-[580px] h-[580px] rounded-full blur-[130px] animate-aurora"
          style={{
            background:
              'radial-gradient(circle, rgba(245,158,11,0.34) 0%, rgba(217,119,6,0.12) 48%, transparent 72%)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 -right-24 w-[640px] h-[640px] rounded-full blur-[140px] animate-aurora-reverse"
          style={{
            background:
              'radial-gradient(circle, rgba(99,102,241,0.32) 0%, rgba(37,99,235,0.14) 50%, transparent 74%)',
          }}
        />

        <div className="relative z-10 max-w-[1280px] mx-auto px-5 sm:px-8">
          {authError && (
            <div
              role="alert"
              className="mb-6 p-3 rounded-2xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200 flex items-center justify-between gap-4"
            >
              <span>{authError}</span>
              <button
                type="button"
                onClick={onDismissError}
                className="font-semibold hover:underline shrink-0"
              >
                ×
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
            {/* Left 6 Cols: Editorial Display Typography & Pill CTAs */}
            <div className="lg:col-span-6 space-y-7 animate-fade-up">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.06] border border-white/[0.1] text-[11px] font-medium text-zinc-300">
                <span className="relative flex h-2 w-2">
                  <span className="animate-pulse-ring absolute inline-flex h-full w-full rounded-full bg-amber-400" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-400" />
                </span>
                <span>{copy.eyebrow}</span>
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-[60px] font-bold tracking-[-0.035em] leading-[1.05] text-balance font-display">
                {copy.heroLine1}{' '}
                <span className="font-serif-accent italic font-normal text-amber-300">
                  {copy.heroAccent}
                </span>
              </h1>

              <p className="text-sm sm:text-base text-zinc-400 max-w-lg leading-relaxed">
                {copy.heroSub}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {user ? (
                  <button
                    type="button"
                    onClick={() => onEnterStudio()}
                    className="h-12 px-6 rounded-full bg-white hover:bg-zinc-200 text-[#09090B] text-sm font-semibold inline-flex items-center gap-2 transition-all hover:-translate-y-0.5"
                  >
                    <span>{copy.openStudio}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={onGoogleSignIn}
                    className="h-12 px-6 rounded-full bg-white hover:bg-zinc-200 disabled:opacity-60 text-[#09090B] text-sm font-semibold inline-flex items-center gap-2.5 transition-all hover:-translate-y-0.5 shadow-[0_8px_32px_rgba(255,255,255,0.14)]"
                  >
                    <GoogleGIcon className="w-4 h-4" />
                    <span>{authLoading ? copy.signingIn : copy.googleCta}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onEnterStudio()}
                  className="h-12 px-6 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-white text-sm font-medium inline-flex items-center gap-2 transition-all"
                >
                  <span>{copy.tryDemo}</span>
                  <ArrowRight className="w-4 h-4 text-zinc-400" />
                </button>
              </div>
            </div>

            {/* Right 6 Cols: Interactive Before/After Wipe Stage + Floating Storefront Cards */}
            <div className="lg:col-span-6 flex justify-center lg:justify-end">
              <div className="relative w-full max-w-[440px]">
                {/* Ambient backplate glow */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-6 rounded-[40px] opacity-60 blur-3xl"
                  style={{
                    background:
                      'radial-gradient(circle at 50% 45%, rgba(245,158,11,0.28), rgba(59,130,246,0.22) 55%, transparent 75%)',
                  }}
                />

                {/* Main Interactive Before/After Poster Card */}
                <div
                  ref={compareRef}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setUserDragging(true);
                    updateSplitFromPointer(e.clientX);
                  }}
                  onPointerMove={(e) => {
                    if (e.buttons !== 1 && !userDragging) return;
                    if (userDragging) updateSplitFromPointer(e.clientX);
                  }}
                  onPointerUp={() => setUserDragging(false)}
                  onMouseEnter={() => setUserDragging(true)}
                  onMouseLeave={() => setUserDragging(false)}
                  className="relative mx-auto w-[270px] sm:w-[300px] aspect-[9/16] rounded-[28px] overflow-hidden border border-white/15 bg-[#121216] shadow-[0_32px_90px_rgba(0,0,0,0.75)] select-none cursor-ew-resize touch-none"
                >
                  {/* AFTER (Banana 3 Commercial Remake) */}
                  <SafeImage
                    src={HERO_AFTER_IMG}
                    alt="LaunchCraft Banana 3 Commercial Remake"
                    className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                  />

                  {/* BEFORE (Raw Original Screenshot) clipped by splitPos */}
                  <div
                    className="absolute inset-0 overflow-hidden pointer-events-none"
                    style={{ clipPath: `inset(0 ${100 - splitPos}% 0 0)` }}
                  >
                    <SafeImage
                      src={HERO_BEFORE_IMG}
                      alt="Original Raw App Screenshot"
                      className="w-full h-full object-cover"
                    />
                  </div>

                  {/* Luminous 1px Divider + Handle */}
                  <div
                    className="absolute inset-y-0 w-px bg-white/90 shadow-[0_0_16px_rgba(255,255,255,0.9)] pointer-events-none"
                    style={{ left: `${splitPos}%` }}
                  >
                    <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-9 h-9 rounded-full bg-white text-[#09090B] shadow-xl flex items-center justify-center">
                      <MoveHorizontal className="w-4 h-4" />
                    </div>
                  </div>

                  {/* Minimal Corner Labels */}
                  <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-[10px] font-mono text-zinc-200 pointer-events-none">
                    {copy.beforeTag}
                  </span>
                  <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-amber-400 text-[#09090B] text-[10px] font-mono font-bold pointer-events-none">
                    {copy.afterTag}
                  </span>
                  <span className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-[10px] text-zinc-200 whitespace-nowrap pointer-events-none">
                    {copy.dragHint}
                  </span>
                </div>

                {/* Floating Micro Badge Left (Kinetic Float) */}
                <div className="hidden sm:flex animate-float-slow absolute -left-8 top-14 items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-[#141419]/90 backdrop-blur-xl border border-white/10 shadow-2xl">
                  <div className="w-8 h-8 rounded-xl bg-amber-400/15 text-amber-300 flex items-center justify-center">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-[11px] font-bold text-white">Nano Banana 3</div>
                    <div className="text-[10px] font-mono text-zinc-400">1206×2622 · 3:4 · 16:9</div>
                  </div>
                </div>

                {/* Floating Micro Badge Right (Delayed Float) */}
                <div className="hidden sm:flex animate-float-delayed absolute -right-6 bottom-16 items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-[#141419]/90 backdrop-blur-xl border border-white/10 shadow-2xl">
                  <div className="w-8 h-8 rounded-xl bg-emerald-400/15 text-emerald-300 flex items-center justify-center">
                    <Terminal className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-[11px] font-bold text-white">11 MCP Tools</div>
                    <div className="text-[10px] font-mono text-emerald-300">$1.00 Free Credit</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          SECTION 2: CONTINUOUS REAL-APP MARQUEE GALLERY (SUNO STYLE)
          (Pure visual motion proof — click any real app to replicate)
      ============================================================ */}
      <section
        id="templates"
        className="bg-[#09090B] text-white pb-20 sm:pb-24 border-b border-white/[0.08]"
      >
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8 mb-8 flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="text-[11px] font-mono tracking-widest text-amber-300/90 uppercase">
              {copy.marqueeEyebrow}
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight font-display">
              {copy.marqueeTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onEnterStudio()}
            className="text-xs font-semibold text-zinc-300 hover:text-white inline-flex items-center gap-1.5 transition-colors"
          >
            <span>{copy.marqueeCta}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="marquee-mask overflow-hidden">
          <div className="animate-marquee gap-4 px-4">
            {marqueeItems.map((tpl, idx) => {
              const realShots = tpl.realListing?.screenshots || [];
              const previewImg = realShots[0] || tpl.previewUrl;
              const appTitle =
                tpl.realListing?.trackName ||
                (locale === 'en' && tpl.nameEn ? tpl.nameEn : tpl.name);
              return (
                <button
                  key={`${tpl.id}_${idx}`}
                  type="button"
                  onClick={() => onEnterStudio(tpl.id)}
                  className="group w-[200px] sm:w-[220px] shrink-0 rounded-2xl bg-[#121216] border border-white/[0.08] hover:border-amber-400/50 p-2.5 text-left transition-all duration-300 hover:-translate-y-1.5"
                >
                  <div className="relative aspect-[9/16] rounded-xl overflow-hidden bg-zinc-900">
                    <SafeImage
                      src={previewImg}
                      alt={appTitle}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/85 via-black/35 to-transparent">
                      <div className="flex items-center gap-2">
                        {tpl.realListing?.iconUrl && (
                          <div className="w-7 h-7 rounded-lg overflow-hidden border border-white/20 shrink-0">
                            <SafeImage
                              src={tpl.realListing.iconUrl}
                              alt={appTitle}
                              className="w-full h-full object-cover"
                            />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {appTitle}
                          </div>
                          <div className="text-[10px] font-mono text-zinc-300 truncate">
                            {tpl.realListing?.rating ? `★ ${tpl.realListing.rating} · ` : ''}
                            {tpl.category}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ============================================================
          SECTION 3: SONOS WARM ALABASTER — 3-STEP KINETIC WORKFLOW
          (Motion > Image > Icon > Text)
      ============================================================ */}
      <section id="craft" className="bg-[#FAF9F6] py-20 sm:py-28">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 space-y-12">
          <div className="max-w-xl space-y-2">
            <div className="text-[11px] font-mono tracking-widest text-amber-700 uppercase">
              {copy.workflowEyebrow}
            </div>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[#111111] font-display">
              {copy.workflowTitle}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {copy.steps.map((step, idx) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.num}
                  onClick={() => onEnterStudio()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onEnterStudio();
                    }
                  }}
                  className="group cursor-pointer rounded-3xl bg-white border border-black/[0.08] hover:border-black/25 p-6 flex flex-col justify-between gap-6 transition-all duration-500 hover:-translate-y-1 shadow-[0_2px_20px_rgba(17,17,17,0.03)]"
                >
                  {/* Visual Kinetic Micro-Stage */}
                  <div className="relative h-40 rounded-2xl bg-[#0C0C0F] overflow-hidden flex items-center justify-center p-4">
                    {idx === 0 && (
                      <div className="flex items-center gap-3">
                        <div className="w-16 aspect-[9/16] rounded-lg overflow-hidden border border-white/15 opacity-75 -rotate-3 transition-transform duration-500 group-hover:-rotate-6">
                          <SafeImage
                            src={HERO_BEFORE_IMG}
                            alt="Before"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="w-16 aspect-[9/16] rounded-lg overflow-hidden border border-amber-400/60 rotate-3 shadow-lg transition-transform duration-500 group-hover:rotate-6">
                          <SafeImage
                            src={HERO_AFTER_IMG}
                            alt="After"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-amber-400/15 to-transparent animate-scan-sweep pointer-events-none" />
                      </div>
                    )}

                    {idx === 1 && (
                      <div className="relative w-full max-w-[200px] space-y-2">
                        {['Gameplay 80%', 'VFX & Sparks', 'Brand Banner'].map((layer, lIdx) => (
                          <div
                            key={layer}
                            className="h-8 px-3 rounded-xl bg-white/[0.08] border border-white/10 flex items-center justify-between text-[11px] font-mono text-zinc-200 transition-transform duration-500"
                            style={{
                              transform: `translateX(${lIdx * 6}px)`,
                            }}
                          >
                            <span>{layer}</span>
                            <span className="w-2 h-2 rounded-full bg-amber-400" />
                          </div>
                        ))}
                      </div>
                    )}

                    {idx === 2 && (
                      <div className="w-full max-w-[220px] rounded-xl bg-white/[0.05] border border-white/10 p-3 font-mono text-[10px] text-zinc-300 space-y-1.5">
                        <div className="flex items-center justify-between text-emerald-400">
                          <span>POST /api/mcp</span>
                          <span>200 OK</span>
                        </div>
                        <div className="text-zinc-400 truncate">Bearer lc_live_••••</div>
                        <div className="pt-1 flex items-center gap-1.5 text-amber-300">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                          <span>remake_store_visual</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Minimal Editorial Caption */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs text-zinc-400">{step.num}</span>
                      <Icon className="w-4 h-4 text-[#111111]" />
                    </div>
                    <h3 className="text-lg font-bold text-[#111111] font-display">
                      {step.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-[#52524E] leading-relaxed">
                      {step.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ============================================================
          SECTION 4: 3-TIER PRICING (Warm Alabaster + Obsidian Pro)
      ============================================================ */}
      <section
        id="pricing"
        className="bg-[#FAF9F6] border-t border-black/[0.07] py-20 sm:py-28 px-5 sm:px-8"
      >
        <PricingView
          activePlan={activePlan}
          locale={locale}
          strings={pricingStrings}
          onSelectPlan={onSelectPlan}
        />
      </section>

      {/* ============================================================
          SECTION 5: FINAL OBSIDIAN CTA + PERSONAL INDIE CREATOR FOOTER
          (Zero company email/address · Zero bloated legal pages)
      ============================================================ */}
      <footer id="contact" className="bg-[#09090B] text-white border-t border-white/[0.08]">
        {/* Atmospheric Closing CTA */}
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-20 text-center space-y-6">
          <h2 className="text-3xl sm:text-5xl font-bold tracking-[-0.03em] font-display text-balance max-w-2xl mx-auto">
            {copy.ctaTitle}
          </h2>
          <p className="text-xs sm:text-sm text-zinc-400">{copy.ctaSub}</p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {user ? (
              <button
                type="button"
                onClick={() => onEnterStudio()}
                className="h-12 px-7 rounded-full bg-white hover:bg-zinc-200 text-[#09090B] text-sm font-semibold inline-flex items-center gap-2 transition-all hover:-translate-y-0.5"
              >
                <span>{copy.openStudio}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={authLoading}
                onClick={onGoogleSignIn}
                className="h-12 px-7 rounded-full bg-white hover:bg-zinc-200 disabled:opacity-60 text-[#09090B] text-sm font-semibold inline-flex items-center gap-2.5 transition-all hover:-translate-y-0.5"
              >
                <GoogleGIcon className="w-4 h-4" />
                <span>{authLoading ? copy.signingIn : copy.googleCta}</span>
              </button>
            )}
          </div>
        </div>

        {/* Clean Single-Band Personal Indie Contact Footer */}
        <div className="border-t border-white/[0.08]">
          <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-1.5">
              <div className="text-base font-extrabold tracking-tight font-display inline-flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                LaunchCraft
              </div>
              <p className="text-xs text-zinc-400 max-w-md">{copy.footerMaker}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-[11px] font-mono text-zinc-500 mr-1">
                {copy.contactLabel}:
              </span>
              <a
                href={`mailto:${INDIE_CONTACT_EMAIL}`}
                className="h-9 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-mono text-zinc-200 inline-flex items-center gap-2 transition-colors"
              >
                <Mail className="w-3.5 h-3.5 text-amber-300" />
                <span>{INDIE_CONTACT_EMAIL}</span>
              </a>
              <button
                type="button"
                onClick={() => void handleCopyEmail()}
                className="h-9 px-3 rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-zinc-300 inline-flex items-center gap-1.5 transition-colors"
              >
                {copiedEmail ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedEmail ? copy.copied : copy.copyEmail}</span>
              </button>
              <a
                href={INDIE_GITHUB_URL}
                target="_blank"
                rel="noreferrer"
                className="h-9 px-3.5 rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-zinc-300 inline-flex items-center gap-1 transition-colors"
              >
                <span>GitHub</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          <div className="max-w-[1200px] mx-auto px-5 sm:px-8 pb-8 flex flex-wrap items-center justify-between gap-3 text-[11px] text-zinc-500">
            <span>© 2026 LaunchCraft · Independent Maker Studio</span>
            <div className="flex items-center gap-5">
              <a href="#craft" className="hover:text-zinc-300 transition-colors">
                {copy.navCraft}
              </a>
              <a href="#templates" className="hover:text-zinc-300 transition-colors">
                {copy.navGallery}
              </a>
              <a href="#pricing" className="hover:text-zinc-300 transition-colors">
                {copy.navPricing}
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
