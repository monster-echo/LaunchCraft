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
  activePlan: PlanId | null;
  templates?: StoreTemplate[];
  pricingStrings: StudioStrings['pricing'];
  onToggleLocale: () => void;
  onGoogleSignIn: () => void;
  onEnterStudio: (templateId?: string) => void;
  onBrowseTemplates?: () => void;
  onSelectPlan: (planId: PlanId) => void;
  onDismissError: () => void;
}

const INDIE_CONTACT_EMAIL = 'rwecho@live.com';
const INDIE_GITHUB_URL = 'https://github.com/monster-echo/LaunchCraft';
const HERO_BEFORE_IMG = SCREWOUT_REAL_ASSETS.slot1;
const HERO_AFTER_IMG = SCREWOUT_REAL_ASSETS.slot1Remake;

const CATEGORY_EN_MAP: Record<string, string> = {
  '休闲益智游戏': 'Puzzle Games',
  '社交棋盘游戏': 'Board Games',
  '动作竞技游戏': 'Action Games',
  '策略生存 SLG': 'Strategy SLG',
  '休闲跑酷游戏': 'Arcade Runner',
  '学习与习惯养成': 'Education & Habit',
  '效率与 AI 工具': 'Productivity & AI',
  '金融与运动健康': 'Finance & Fitness',
  '视频与创作工具': 'Photo & Video',
  '健康与生活方式': 'Health & Lifestyle',
};

function formatTemplateCategory(tpl: StoreTemplate, locale: Locale): string {
  if (locale === 'zh') return tpl.category;
  if (tpl.realListing?.primaryGenre && !/[\u4e00-\u9fff]/.test(tpl.realListing.primaryGenre)) {
    return tpl.realListing.primaryGenre;
  }
  const mapped = CATEGORY_EN_MAP[tpl.category];
  if (mapped) return mapped;
  if (/[\u4e00-\u9fff]/.test(tpl.category)) {
    return tpl.sector === 'game' ? 'Games' : 'Apps';
  }
  return tpl.category;
}

interface HeroCompareStageProps {
  beforeTag: string;
  afterTag: string;
  dragHint: string;
}

const HeroCompareStage: React.FC<HeroCompareStageProps> = React.memo(
  ({ beforeTag, afterTag, dragHint }) => {
    const stageRef = useRef<HTMLDivElement | null>(null);
    const draggingRef = useRef(false);

    useEffect(() => {
      const el = stageRef.current;
      if (!el) return;
      el.style.setProperty('--split-pos', '52%');

      const mediaQuery =
        typeof window !== 'undefined' && typeof window.matchMedia === 'function'
          ? window.matchMedia('(prefers-reduced-motion: reduce)')
          : null;
      if (mediaQuery?.matches) return;

      let raf = 0;
      const start = performance.now();
      const tick = (now: number) => {
        if (!draggingRef.current && stageRef.current) {
          const elapsed = (now - start) / 1000;
          const next = 50 + Math.sin(elapsed * 0.75) * 22;
          stageRef.current.style.setProperty('--split-pos', `${next.toFixed(2)}%`);
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }, []);

    const updateSplitFromPointer = (clientX: number) => {
      const el = stageRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0) return;
      const pct = Math.max(8, Math.min(92, ((clientX - rect.left) / rect.width) * 100));
      el.style.setProperty('--split-pos', `${pct.toFixed(2)}%`);
    };

    return (
      <div className="relative w-full max-w-[420px]">
        <div
          ref={stageRef}
          style={{ '--split-pos': '52%' } as React.CSSProperties}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            draggingRef.current = true;
            updateSplitFromPointer(e.clientX);
          }}
          onPointerMove={(e) => {
            if (!draggingRef.current) return;
            updateSplitFromPointer(e.clientX);
          }}
          onPointerUp={() => {
            draggingRef.current = false;
          }}
          onPointerCancel={() => {
            draggingRef.current = false;
          }}
          className="relative mx-auto w-[270px] sm:w-[296px] max-w-full aspect-[9/16] rounded-[24px] overflow-hidden border border-[var(--lc-dark-border-strong)] bg-[var(--lc-dark-surface)] select-none cursor-ew-resize touch-none"
        >
          <SafeImage
            src={HERO_AFTER_IMG}
            alt="LaunchCraft Banana 3 Commercial Remake"
            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          />

          <div
            className="absolute inset-0 overflow-hidden pointer-events-none"
            style={{ clipPath: 'inset(0 calc(100% - var(--split-pos, 52%)) 0 0)' }}
          >
            <SafeImage
              src={HERO_BEFORE_IMG}
              alt="Original Raw App Screenshot"
              className="w-full h-full object-cover"
            />
          </div>

          {/* Crisp 1px Monochrome Divider */}
          <div
            className="absolute inset-y-0 w-px bg-[var(--lc-accent-on-dark)] pointer-events-none"
            style={{ left: 'var(--split-pos, 52%)' }}
          >
            <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-[var(--lc-accent-on-dark)] text-[var(--lc-dark-bg)] shadow-lg flex items-center justify-center">
              <MoveHorizontal className="w-4 h-4" />
            </div>
          </div>

          <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-[var(--lc-dark-bg)]/80 backdrop-blur-sm border border-[var(--lc-dark-border)] text-[10px] font-mono text-[var(--lc-dark-text)] pointer-events-none">
            {beforeTag}
          </span>
          <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-[var(--lc-accent-on-dark)] text-[var(--lc-dark-bg)] text-[10px] font-mono font-bold pointer-events-none">
            {afterTag}
          </span>
          <span className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[var(--lc-dark-bg)]/80 backdrop-blur-sm border border-[var(--lc-dark-border)] text-[10px] text-[var(--lc-dark-text)] whitespace-nowrap pointer-events-none">
            {dragHint}
          </span>
        </div>

        {/* Minimal Monochrome Floating Spec Pills */}
        <div className="hidden sm:block animate-float-slow absolute -left-8 top-16 px-3.5 py-2.5 rounded-2xl bg-[var(--lc-dark-surface)] border border-[var(--lc-dark-border)]">
          <div className="text-[11px] font-semibold text-[var(--lc-dark-text)]">
            Nano Banana 3
          </div>
          <div className="text-[10px] font-mono text-[var(--lc-dark-text-muted)]">
            9:16 · 3:4 · 16:9
          </div>
        </div>

        <div className="hidden sm:block animate-float-delayed absolute -right-6 bottom-16 px-3.5 py-2.5 rounded-2xl bg-[var(--lc-dark-surface)] border border-[var(--lc-dark-border)]">
          <div className="text-[11px] font-semibold text-[var(--lc-dark-text)]">
            11 MCP Tools
          </div>
          <div className="text-[10px] font-mono text-[var(--lc-dark-text-muted)]">
            $1.00 Welcome Credit
          </div>
        </div>
      </div>
    );
  }
);
HeroCompareStage.displayName = 'HeroCompareStage';

const GoogleGIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
    <path
      fill="currentColor"
      d="M21.35 11.1H12v2.92h5.35c-.24 1.48-1.67 4.34-5.35 4.34-3.22 0-5.85-2.67-5.85-5.96S8.78 6.44 12 6.44c1.84 0 3.07.78 3.77 1.45l2.57-2.48C16.69 3.88 14.55 3 12 3 6.98 3 2.9 7.03 2.9 12s4.08 9 9.1 9c5.25 0 8.73-3.69 8.73-8.89 0-.6-.06-1.01-.15-1.01z"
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
  onBrowseTemplates,
  onSelectPlan,
  onDismissError,
}) => {
  const [copiedEmail, setCopiedEmail] = useState(false);

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(INDIE_CONTACT_EMAIL);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      // ignore clipboard denial
    }
  };

  const liveTemplates = templates
    .filter((t) => Boolean(t.realListing?.screenshots?.[0]))
    .slice(0, 12);
  const marqueeItems = liveTemplates.length > 0 ? [...liveTemplates, ...liveTemplates] : [];

  const copy =
    locale === 'zh'
      ? {
          navCraft: '工艺',
          navGallery: '真实模板',
          navPricing: '定价',
          navContact: '联系',
          openStudio: '进入 Studio',
          googleCta: 'Google 登录 · 赠 $1.00',
          signingIn: '正在连接...',
          tryDemo: '浏览演示',
          eyebrow: '253+ 真实模板 · Banana 3 · MCP',
          heroLine1: '把你的截图，做成',
          heroAccent: '畅销榜级海报',
          heroSub: '对标真实爆款构图，一键生成三端合规宣传图与上架文案。',
          beforeTag: '原版',
          afterTag: '重做',
          dragHint: '左右拖动对比',
          marqueeEyebrow: 'LIVE STOREFRONT GALLERY',
          marqueeTitle: '253+ 真实上架标杆，点选即复刻',
          marqueeCta: '查看全部模板',
          workflowEyebrow: 'WORKFLOW',
          workflowTitle: '三步，完成从实机图到三端上架',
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
              desc: '注册即赠 $1.00 额度，IDE 内直接调用全部工具。',
            },
          ],
          ctaTitle: '让你的下一款应用，第一眼就足够体面',
          ctaSub: '注册即赠 $1.00 体验额度 · 253 款模板与三端校验永久免费',
          footerMaker: '独立开发者个人作品 · 专注 Apple / Google Play / 鸿蒙上架图片与文案资料',
          contactLabel: '联系邮箱',
          copyEmail: '复制邮箱',
          copied: '已复制',
        }
      : {
          navCraft: 'Craft',
          navGallery: 'Templates',
          navPricing: 'Pricing',
          navContact: 'Contact',
          openStudio: 'Open Studio',
          googleCta: 'Sign in · $1.00 Credit',
          signingIn: 'Connecting...',
          tryDemo: 'Explore Demo',
          eyebrow: '253+ Templates · Banana 3',
          heroLine1: 'Turn raw screenshots into',
          heroAccent: 'store-ready craft',
          heroSub:
            'Benchmark against 253 real published apps. Generate visuals, copy & MCP kits in minutes.',
          beforeTag: 'Before',
          afterTag: 'After',
          dragHint: 'Drag to compare',
          marqueeEyebrow: 'LIVE STOREFRONT GALLERY',
          marqueeTitle: '253+ real published apps, ready to replicate',
          marqueeCta: 'Browse full library',
          workflowEyebrow: 'WORKFLOW',
          workflowTitle: 'Three focused steps to ship store assets',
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
              desc: 'Preserve your art style. Refine any layer or masked region.',
            },
            {
              num: '03',
              icon: Terminal,
              title: 'Ship via Personal MCP',
              desc: '$1.00 free credit on sign-up. Run all 11 tools in Cursor.',
            },
          ],
          ctaTitle: 'Give your next release a quiet, unmistakable edge',
          ctaSub: '$1.00 free AI credit on sign-up · 253 templates & 46-rule audits free',
          footerMaker:
            'Independent maker service — focused solely on store visuals, copy, and live MCP.',
          contactLabel: 'Email',
          copyEmail: 'Copy',
          copied: 'Copied',
        };

  return (
    <div
      id="top"
      className="min-h-screen bg-[var(--lc-light-bg)] text-[var(--lc-light-text)] flex flex-col overflow-x-hidden"
    >
      {/* ============================================================
          ARCHITECTURAL TOP BAR (Strict 3-Zone, Token-Only)
      ============================================================ */}
      <header className="fixed top-0 inset-x-0 z-40 bg-[var(--lc-dark-bg)]/90 backdrop-blur-md border-b border-[var(--lc-dark-border)]">
        <div className="max-w-[1240px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <a
            href="#top"
            className="text-base sm:text-lg font-bold tracking-tight text-[var(--lc-dark-text)] font-display shrink-0"
          >
            LaunchCraft
          </a>

          <nav
            aria-label="Landing Navigation"
            className="hidden md:flex items-center gap-8 text-xs font-medium text-[var(--lc-dark-text-muted)]"
          >
            <a href="#craft" className="hover:text-[var(--lc-dark-text)] transition-colors">
              {copy.navCraft}
            </a>
            <a href="#templates" className="hover:text-[var(--lc-dark-text)] transition-colors">
              {copy.navGallery}
            </a>
            <a href="#pricing" className="hover:text-[var(--lc-dark-text)] transition-colors">
              {copy.navPricing}
            </a>
            <a href="#contact" className="hover:text-[var(--lc-dark-text)] transition-colors">
              {copy.navContact}
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onToggleLocale}
              className="h-8 px-2.5 rounded-full text-xs font-medium text-[var(--lc-dark-text-muted)] hover:text-[var(--lc-dark-text)] inline-flex items-center gap-1.5 transition-colors"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{locale === 'en' ? '中文' : 'EN'}</span>
            </button>

            <button
              type="button"
              onClick={() => onEnterStudio()}
              className="h-9 px-4 rounded-full bg-[var(--lc-accent-on-dark)] hover:opacity-90 text-[var(--lc-dark-bg)] text-xs font-semibold inline-flex items-center gap-1.5 transition-opacity"
            >
              <span>{copy.openStudio}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* ============================================================
          SECTION 1: MATTE OBSIDIAN HERO (ZERO AI AURORA GRADIENTS)
          Real artwork provides the ONLY color on stage
      ============================================================ */}
      <section className="bg-[var(--lc-dark-bg)] text-[var(--lc-dark-text)] pt-28 sm:pt-36 pb-20 sm:pb-28">
        <div className="max-w-[1240px] mx-auto px-5 sm:px-8">
          {authError && (
            <div
              role="alert"
              className="mb-6 p-3 rounded-xl bg-[var(--lc-dark-surface)] border border-[var(--lc-dark-border-strong)] text-xs text-[var(--lc-dark-text)] flex items-center justify-between gap-4"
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
            {/* Left 6 Cols: Calm Editorial Typography */}
            <div className="lg:col-span-6 min-w-0 space-y-7 animate-fade-up">
              <div className="inline-flex items-center max-w-full px-3.5 py-1.5 rounded-full bg-[var(--lc-dark-surface)] border border-[var(--lc-dark-border)] text-[11px] font-mono text-[var(--lc-dark-text-muted)]">
                <span className="truncate">{copy.eyebrow}</span>
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-[58px] font-bold tracking-[-0.035em] leading-[1.06] text-balance font-display">
                {copy.heroLine1}{' '}
                <span className="font-serif-accent italic font-normal">
                  {copy.heroAccent}
                </span>
              </h1>

              <p className="text-sm sm:text-base text-[var(--lc-dark-text-muted)] max-w-lg leading-relaxed">
                {copy.heroSub}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {user ? (
                  <button
                    type="button"
                    onClick={() => onEnterStudio()}
                    className="h-12 px-6 rounded-full bg-[var(--lc-accent-on-dark)] hover:opacity-90 text-[var(--lc-dark-bg)] text-sm font-semibold inline-flex items-center gap-2 transition-all hover:-translate-y-0.5"
                  >
                    <span>{copy.openStudio}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={onGoogleSignIn}
                    className="h-12 px-6 rounded-full bg-[var(--lc-accent-on-dark)] hover:opacity-90 disabled:opacity-60 text-[var(--lc-dark-bg)] text-sm font-semibold inline-flex items-center gap-2.5 transition-all hover:-translate-y-0.5"
                  >
                    <GoogleGIcon className="w-4 h-4" />
                    <span>{authLoading ? copy.signingIn : copy.googleCta}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onEnterStudio()}
                  className="h-12 px-6 rounded-full bg-[var(--lc-dark-surface)] hover:bg-[var(--lc-dark-surface-hover)] border border-[var(--lc-dark-border)] text-[var(--lc-dark-text)] text-sm font-medium inline-flex items-center gap-2 transition-colors"
                >
                  <span>{copy.tryDemo}</span>
                  <ArrowRight className="w-4 h-4 text-[var(--lc-dark-text-muted)]" />
                </button>
              </div>
            </div>

            {/* Right 6 Cols: Clean Interactive Before/After Stage */}
            <div className="lg:col-span-6 min-w-0 flex justify-center lg:justify-end">
              <HeroCompareStage
                beforeTag={copy.beforeTag}
                afterTag={copy.afterTag}
                dragHint={copy.dragHint}
              />
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          SECTION 2: CONTINUOUS REAL-APP MARQUEE GALLERY
          (Pure matte frame, real App Store art carries all color)
      ============================================================ */}
      <section
        id="templates"
        className="bg-[var(--lc-dark-bg)] text-[var(--lc-dark-text)] pb-20 sm:pb-24 border-b border-[var(--lc-dark-border)]"
      >
        <div className="max-w-[1240px] mx-auto px-5 sm:px-8 mb-8 flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="text-[11px] font-mono tracking-widest text-[var(--lc-dark-text-muted)] uppercase">
              {copy.marqueeEyebrow}
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight font-display">
              {copy.marqueeTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => (onBrowseTemplates ? onBrowseTemplates() : onEnterStudio())}
            className="text-xs font-medium text-[var(--lc-dark-text-muted)] hover:text-[var(--lc-dark-text)] inline-flex items-center gap-1.5 transition-colors"
          >
            <span>{copy.marqueeCta}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="marquee-mask overflow-hidden">
          {marqueeItems.length === 0 ? (
            <div className="flex gap-4 px-4 overflow-hidden">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={`skeleton_${idx}`}
                  className="w-[196px] sm:w-[214px] shrink-0 rounded-2xl bg-[var(--lc-dark-surface)] border border-[var(--lc-dark-border)] p-2"
                >
                  <div className="aspect-[9/16] rounded-xl bg-[var(--lc-dark-bg)] animate-pulse" />
                </div>
              ))}
            </div>
          ) : (
            <div className="animate-marquee gap-4 px-4">
              {marqueeItems.map((tpl, idx) => {
                const previewImg = tpl.realListing?.screenshots?.[0] || '';
                const appTitle =
                  tpl.realListing?.trackName ||
                  (locale === 'en' && tpl.nameEn ? tpl.nameEn : tpl.name);
                const categoryLabel = formatTemplateCategory(tpl, locale);
                return (
                  <button
                    key={`${tpl.id}_${idx}`}
                    type="button"
                    onClick={() => onEnterStudio(tpl.id)}
                    className="group w-[196px] sm:w-[214px] shrink-0 rounded-2xl bg-[var(--lc-dark-surface)] border border-[var(--lc-dark-border)] hover:border-[var(--lc-dark-border-strong)] p-2 text-left transition-all duration-300 hover:-translate-y-1"
                  >
                    <div className="relative aspect-[9/16] rounded-xl overflow-hidden bg-[var(--lc-dark-bg)]">
                      <SafeImage
                        src={previewImg}
                        alt={appTitle}
                        className="w-full h-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                      <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-[var(--lc-dark-bg)]/90 via-[var(--lc-dark-bg)]/45 to-transparent">
                        <div className="flex items-center gap-2">
                          {tpl.realListing?.iconUrl && (
                            <div className="w-7 h-7 rounded-lg overflow-hidden border border-[var(--lc-dark-border-strong)] shrink-0">
                              <SafeImage
                                src={tpl.realListing.iconUrl}
                                alt={appTitle}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[var(--lc-dark-text)] truncate">
                              {appTitle}
                            </div>
                            <div className="text-[10px] font-mono text-[var(--lc-dark-text-muted)] truncate">
                              {tpl.realListing?.rating ? `★ ${tpl.realListing.rating} · ` : ''}
                              {categoryLabel}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* ============================================================
          SECTION 3: WARM ALABASTER — 3-STEP KINETIC WORKFLOW
          (Strict Monochrome Surfaces + Subtle Compositor Motion)
      ============================================================ */}
      <section id="craft" className="bg-[var(--lc-light-bg)] py-20 sm:py-28">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 space-y-12">
          <div className="max-w-xl space-y-2">
            <div className="text-[11px] font-mono tracking-widest text-[var(--lc-light-text-muted)] uppercase">
              {copy.workflowEyebrow}
            </div>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[var(--lc-light-text)] font-display">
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
                  className="group cursor-pointer rounded-3xl bg-[var(--lc-light-surface)] border border-[var(--lc-light-border)] hover:border-[var(--lc-light-border-strong)] p-6 flex flex-col justify-between gap-6 transition-all duration-500 hover:-translate-y-1"
                >
                  <div className="relative h-40 rounded-2xl bg-[var(--lc-dark-bg)] overflow-hidden flex items-center justify-center p-4">
                    {idx === 0 && (
                      <div className="flex items-center gap-3">
                        <div className="w-16 aspect-[9/16] rounded-lg overflow-hidden border border-[var(--lc-dark-border)] opacity-75 -rotate-3 transition-transform duration-500 group-hover:-rotate-6">
                          <SafeImage
                            src={HERO_BEFORE_IMG}
                            alt="Before"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="w-16 aspect-[9/16] rounded-lg overflow-hidden border border-[var(--lc-dark-border-strong)] rotate-3 transition-transform duration-500 group-hover:rotate-6">
                          <SafeImage
                            src={HERO_AFTER_IMG}
                            alt="After"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[var(--lc-dark-text)]/10 to-transparent animate-scan-sweep pointer-events-none" />
                      </div>
                    )}

                    {idx === 1 && (
                      <div className="relative w-full max-w-[200px] space-y-2">
                        {[
                          { label: 'Gameplay 80%', shift: 'group-hover:-translate-x-1.5 group-hover:-translate-y-0.5' },
                          { label: 'VFX & Motion', shift: 'translate-x-1.5 group-hover:translate-x-3' },
                          { label: 'Brand Ribbon', shift: 'translate-x-3 group-hover:translate-x-5 group-hover:translate-y-0.5' },
                        ].map((layer) => (
                          <div
                            key={layer.label}
                            className={`h-8 px-3 rounded-xl bg-[var(--lc-dark-surface)] border border-[var(--lc-dark-border)] group-hover:border-[var(--lc-dark-border-strong)] flex items-center justify-between text-[11px] font-mono text-[var(--lc-dark-text)] transition-all duration-500 ${layer.shift}`}
                          >
                            <span>{layer.label}</span>
                            <span className="w-1.5 h-1.5 rounded-full bg-[var(--lc-dark-text)] opacity-60 group-hover:opacity-100 transition-opacity duration-300" />
                          </div>
                        ))}
                      </div>
                    )}

                    {idx === 2 && (
                      <div className="w-full max-w-[220px] rounded-xl bg-[var(--lc-dark-surface)] border border-[var(--lc-dark-border)] group-hover:border-[var(--lc-dark-border-strong)] p-3 font-mono text-[10px] text-[var(--lc-dark-text)] space-y-1.5 transition-all duration-500 group-hover:-translate-y-1">
                        <div className="flex items-center justify-between">
                          <span>POST /api/mcp</span>
                          <span className="inline-flex items-center gap-1.5 text-[var(--lc-dark-text-muted)] group-hover:text-[var(--lc-dark-text)] transition-colors duration-300">
                            <span className="w-1.5 h-1.5 rounded-full bg-[var(--lc-dark-text)] opacity-60 group-hover:opacity-100 transition-opacity" />
                            <span>200 OK</span>
                          </span>
                        </div>
                        <div className="text-[var(--lc-dark-text-muted)] truncate">
                          Bearer lc_live_••••
                        </div>
                        <div className="pt-1 text-[var(--lc-dark-text)] transition-transform duration-300 group-hover:translate-x-1">
                          → remake_store_visual
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs text-[var(--lc-light-text-muted)]">
                        {step.num}
                      </span>
                      <Icon className="w-4 h-4 text-[var(--lc-light-text)]" />
                    </div>
                    <h3 className="text-lg font-bold text-[var(--lc-light-text)] font-display">
                      {step.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-[var(--lc-light-text-muted)] leading-relaxed">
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
          SECTION 4: 3-TIER PRICING (Strict Theme Tokens)
      ============================================================ */}
      <section
        id="pricing"
        className="bg-[var(--lc-light-bg)] border-t border-[var(--lc-light-border)] py-20 sm:py-28 px-5 sm:px-8"
      >
        <PricingView
          activePlan={activePlan}
          locale={locale}
          strings={pricingStrings}
          onSelectPlan={onSelectPlan}
        />
      </section>

      {/* ============================================================
          SECTION 5: FINAL CTA + PERSONAL INDIE CONTACT FOOTER
          (rwecho@live.com · Zero company info · Zero legal bloat)
      ============================================================ */}
      <footer
        id="contact"
        className="bg-[var(--lc-dark-bg)] text-[var(--lc-dark-text)] border-t border-[var(--lc-dark-border)]"
      >
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-20 text-center space-y-6">
          <h2 className="text-3xl sm:text-5xl font-bold tracking-[-0.03em] font-display text-balance max-w-2xl mx-auto">
            {copy.ctaTitle}
          </h2>
          <p className="text-xs sm:text-sm text-[var(--lc-dark-text-muted)]">{copy.ctaSub}</p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {user ? (
              <button
                type="button"
                onClick={() => onEnterStudio()}
                className="h-12 px-7 rounded-full bg-[var(--lc-accent-on-dark)] hover:opacity-90 text-[var(--lc-dark-bg)] text-sm font-semibold inline-flex items-center gap-2 transition-all hover:-translate-y-0.5"
              >
                <span>{copy.openStudio}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={authLoading}
                onClick={onGoogleSignIn}
                className="h-12 px-7 rounded-full bg-[var(--lc-accent-on-dark)] hover:opacity-90 disabled:opacity-60 text-[var(--lc-dark-bg)] text-sm font-semibold inline-flex items-center gap-2.5 transition-all hover:-translate-y-0.5"
              >
                <GoogleGIcon className="w-4 h-4" />
                <span>{authLoading ? copy.signingIn : copy.googleCta}</span>
              </button>
            )}
          </div>
        </div>

        <div className="border-t border-[var(--lc-dark-border)]">
          <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-1.5">
              <div className="text-base font-bold tracking-tight font-display">
                LaunchCraft
              </div>
              <p className="text-xs text-[var(--lc-dark-text-muted)] max-w-md">
                {copy.footerMaker}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-[11px] font-mono text-[var(--lc-dark-text-muted)] mr-1">
                {copy.contactLabel}:
              </span>
              <a
                href={`mailto:${INDIE_CONTACT_EMAIL}`}
                className="h-9 px-3.5 rounded-full bg-[var(--lc-dark-surface)] hover:bg-[var(--lc-dark-surface-hover)] border border-[var(--lc-dark-border)] text-xs font-mono text-[var(--lc-dark-text)] inline-flex items-center gap-2 transition-colors"
              >
                <Mail className="w-3.5 h-3.5 text-[var(--lc-dark-text-muted)]" />
                <span>{INDIE_CONTACT_EMAIL}</span>
              </a>
              <button
                type="button"
                onClick={() => void handleCopyEmail()}
                className="h-9 px-3 rounded-full bg-[var(--lc-dark-surface)] hover:bg-[var(--lc-dark-surface-hover)] border border-[var(--lc-dark-border)] text-xs text-[var(--lc-dark-text-muted)] hover:text-[var(--lc-dark-text)] inline-flex items-center gap-1.5 transition-colors"
              >
                {copiedEmail ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedEmail ? copy.copied : copy.copyEmail}</span>
              </button>
              <a
                href={INDIE_GITHUB_URL}
                target="_blank"
                rel="noreferrer"
                className="h-9 px-3.5 rounded-full bg-[var(--lc-dark-surface)] hover:bg-[var(--lc-dark-surface-hover)] border border-[var(--lc-dark-border)] text-xs text-[var(--lc-dark-text-muted)] hover:text-[var(--lc-dark-text)] inline-flex items-center gap-1 transition-colors"
              >
                <span>GitHub</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          <div className="max-w-[1200px] mx-auto px-5 sm:px-8 pb-8 flex flex-wrap items-center justify-between gap-3 text-[11px] text-[var(--lc-dark-text-muted)]">
            <div className="flex flex-wrap items-center gap-4">
              <a href="/templates" className="hover:text-[var(--lc-dark-text)] transition-colors">
                253+ Teardowns
              </a>
              <a href="/audit" className="hover:text-[var(--lc-dark-text)] transition-colors">
                Free 46-Rule Audit
              </a>
              <a href="/vs/appscreens" className="hover:text-[var(--lc-dark-text)] transition-colors">
                vs. AppScreens
              </a>
              <a href="/terms" className="hover:text-[var(--lc-dark-text)] transition-colors">
                Terms
              </a>
              <a href="/privacy" className="hover:text-[var(--lc-dark-text)] transition-colors">
                Privacy
              </a>
              <a href="/refund" className="hover:text-[var(--lc-dark-text)] transition-colors">
                Refund Policy
              </a>
            </div>
            <span>© 2026 LaunchCraft · Independent Maker</span>
            <div className="flex items-center gap-5">
              <a href="#craft" className="hover:text-[var(--lc-dark-text)] transition-colors">
                {copy.navCraft}
              </a>
              <a href="#templates" className="hover:text-[var(--lc-dark-text)] transition-colors">
                {copy.navGallery}
              </a>
              <a href="#pricing" className="hover:text-[var(--lc-dark-text)] transition-colors">
                {copy.navPricing}
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
