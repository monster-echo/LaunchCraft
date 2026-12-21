import { showcaseStyles, type VisualStyle } from '../data/visualStyles';
import type { FrameStyle } from '../utils/frameStyles';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Globe,
  LayoutGrid,
  LogIn,
  Menu,
  Pause,
  Play,
  UserPlus,
  X,
} from 'lucide-react';
import { getIcpFilingForHost, type AuthUser } from '../lib/apiClient';
import type { Locale } from '../i18n/dictionary';
import { PricingView } from './PricingView';
import { ContactModal } from './ContactModal';
import './landing.css';
import { Workflow } from './Workflow';

interface LandingPageProps {
  user: AuthUser | null;
  authLoading: boolean;
  authError: string;
  locale: Locale;
  onToggleLocale: () => void;
  onGoogleSignIn: () => void;
  onRegister?: () => void;
  onPricingSignIn: () => void;
  onEnterStudio: () => void;
  onOpenMcp?: () => void;
  onStyle:(reference:VisualStyle)=>void;
  onBrowseTemplates: () => void;
  onNew: () => void;
  onUseFrame: (style: FrameStyle) => void;
  onDismissError: () => void;
  returning: boolean;
}

const posters = [
  ['travel', 'Explore the Alps', '探索阿尔卑斯山'],
  ['run', 'Run your world', '运动跑步'],
  ['cook', 'Cook with what you have', '食谱'],
  ['calm', 'A moment to pause', '正念冥想'],
  ['music', 'Feel every beat', '音乐播放器'],
  ['finance', 'Money in motion', '个人财务'],
];

function Showcase({ zh,onStyle }: { zh: boolean;onStyle:LandingPageProps['onStyle'] }) {
  const [center, setCenter] = useState(0);
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [over, setOver] = useState(false);
  const [visible, setVisible] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<number | null>(null);
  const moved = useRef(false);
  const n = posters.length;
  function move(step: number) {
    setPaused(true);
    setCenter((i) => i + step);
  }
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(stage.current!);
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const reduce = () => {
      if (mq.matches) setPaused(true);
    };
    mq.addEventListener('change', reduce);
    return () => {
      observer.disconnect();
      mq.removeEventListener('change', reduce);
    };
  }, []);
  useEffect(() => {
    if (!visible || paused || over) return;
    const timer = window.setInterval(() => {
      if (!document.hidden && !document.querySelector('dialog[open]')) setCenter((i) => i + 1);
    }, 5400);
    return () => clearInterval(timer);
  }, [paused, over, visible]);
  return (
    <div
      className="showcase"
      data-paused={paused}
      aria-label={zh ? '应用海报示例' : 'Example app screenshots'}
      role="region"
      ref={stage}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          move(e.key === 'ArrowRight' ? 1 : -1);
        }
      }}
    >
      <div
        className="poster-stage"
        onPointerMove={(event) => {
          if (event.pointerType === 'mouse' && !paused) {
            event.currentTarget.style.setProperty(
              '--hover-x',
              (event.clientX / window.innerWidth - 0.5) * -26 + 'px'
            );
          }
        }}
        onMouseEnter={() => setOver(true)}
        onMouseLeave={(event) => {
          setOver(false);
          event.currentTarget.style.removeProperty('--hover-x');
        }}
        onPointerDown={(e) => {
          drag.current = e.clientX;
          moved.current = false;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onPointerUp={(e) => {
          if (drag.current !== null && Math.abs(e.clientX - drag.current) > 30) {
            moved.current = true;
            move(e.clientX < drag.current ? 1 : -1);
          }
          drag.current = null;
        }}
      >
        {Array.from({ length: 9 }, (_, i) => {
          const d = i - 4;
          const [file, en, cn] = posters[(((center + d) % n) + n) % n];
          return (
            <div
              className="poster"
              key={center + d}
              style={
                {
                  '--offset': d,
                  '--depth': d * d,
                  '--delay': Math.abs(d) * 75 + 'ms',
                } as CSSProperties
              }
            >
              <button
                onClick={(e) => {
                  if (!e.detail || !moved.current) move(d);
                }}
                tabIndex={-1}
                aria-hidden={Math.abs(d) > 2}
                aria-pressed={!d}
                aria-label={zh ? cn : en}
              >
                <img
                  draggable={false}
                  src={'/showcase/' + file + '.webp'}
                  width="508"
                  height="1024"
                  alt={zh ? cn : en}
                />
              </button>
            </div>
          );
        })}
      </div>
      <div className="showcase-controls">
        <button aria-label={zh ? '上一张' : 'Previous design'} onClick={() => move(-1)}>
          <ArrowLeft size={18} />
        </button>
        <button
          aria-label={paused ? (zh ? '播放' : 'Play slideshow') : zh ? '暂停' : 'Pause slideshow'}
          onClick={() => setPaused(!paused)}
        >
          {paused ? <Play size={14} fill="currentColor" /> : <Pause size={14} fill="currentColor" />}
        </button>
        <button aria-label={zh ? '下一张' : 'Next design'} onClick={() => move(1)}>
          <ArrowRight size={18} />
        </button>
        <button className="take-style" onClick={()=>{
          const id=posters[((center%n)+n)%n][0];
          onStyle(showcaseStyles.find(item=>item.id===id)!);
        }}>{zh?'用这个风格':'Use this style'} <ArrowRight size={14}/></button>
      </div>
    </div>
  );
}

function Flight() {
  return (
    <svg className="flight" viewBox="0 0 265 134" aria-hidden="true">
      <defs>
        <path id="flight-line" d="M6 110C68 125 162 81 146 52C130 22 94 94 154 89Q200 86 239 27" />
        <mask id="trail">
          <use href="#flight-line" className="draw" strokeWidth="5" stroke="white" fill="none" />
        </mask>
      </defs>
      <use
        href="#flight-line"
        stroke="#488bec"
        strokeWidth="1.7"
        strokeDasharray="4 7"
        strokeLinecap="round"
        mask="url(#trail)"
        fill="none"
      />
      <g className="flier">
        <image href="/mark.svg" x="-24" y="-24" width="48" height="48" />
      </g>
    </svg>
  );
}

export function LandingPage(props: LandingPageProps) {
  const { locale, onNew, onEnterStudio, onBrowseTemplates, onGoogleSignIn, user, returning } = props;
  const zh = locale === 'zh';
  const [menu, setMenu] = useState(false);
  const [mcpCopied, setMcpCopied] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        launchcraft: {
          url: `${typeof window !== 'undefined' ? window.location.origin : 'https://launch.loopcrafts.app'}/api/mcp`,
          headers: {
            'X-LaunchCraft-Key': 'YOUR_KEY',
          },
        },
      },
    },
    null,
    2
  );
  const copyMcpConfig = async () => {
    try {
      await navigator.clipboard.writeText(mcpSnippet);
      setMcpCopied(true);
      window.setTimeout(() => setMcpCopied(false), 1800);
    } catch {
      /* ignore clipboard denial */
    }
  };
  useEffect(() => {
    const anchor = window.location.hash.slice(1);
    if (['pricing', 'faq', 'workflow'].includes(anchor))
      document.getElementById(anchor)?.scrollIntoView({ behavior: 'instant' });
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('arrived');
            observer.unobserve(entry.target);
          }
        }),
      { rootMargin: '0px 0px -4%' }
    );
    root.current?.querySelectorAll('[data-reveal]').forEach((el) => observer.observe(el));
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(false);
    };
    window.addEventListener('keydown', escape);
    return () => {
      observer.disconnect();
      window.removeEventListener('keydown', escape);
    };
  }, []);
  const brand = (
    <a href="#top" className="lc-brand">
      <img src="/logo.svg" alt="LaunchCraft" width="183" height="35" />
    </a>
  );
  const links = (
    <>
      <a href="#workflow">{zh ? '工作流程' : 'How it works'}</a>
      <button onClick={onBrowseTemplates}>{zh ? '模板库' : 'Templates'}</button>
      <a href="#mcp">MCP</a>
      <a href="#pricing">{zh ? '定价' : 'Pricing'}</a>
      <a href="#faq">{zh ? '常见问题' : 'FAQ'}</a>
    </>
  );
  const start = (
    <button className="lc-primary" onClick={onEnterStudio}>
      {returning
        ? zh
          ? '继续设计'
          : 'Continue designing'
        : zh
          ? '上传截图开始'
          : 'Start with screenshots'}{' '}
      <ArrowRight size={18} />
    </button>
  );
  return (
    <div className="lc-home" id="top" ref={root}>
      <main>
        <div className="sky">
          <header className="home-header">
            {brand}
            <nav data-open={menu} onClick={() => setMenu(false)}>
              {links}
              {!user && (
                <>
                  <button className="mobile-login" onClick={onGoogleSignIn}>
                    <LogIn size={16} />
                    <span>{zh ? '登录' : 'Sign in'}</span>
                  </button>
                  {props.onRegister && (
                    <button className="mobile-login" onClick={props.onRegister}>
                      <UserPlus size={16} />
                      <span>{zh ? '注册' : 'Register'}</span>
                    </button>
                  )}
                </>
              )}
            </nav>
            <div className="nav-actions">
              <button className="language" onClick={props.onToggleLocale}>
                <Globe size={16} />
                {zh ? 'EN' : '中文'}
              </button>
              {!user && (
                <>
                  <button disabled={props.authLoading} onClick={onGoogleSignIn} className="login">
                    <LogIn size={15} />
                    <span>{props.authLoading ? '…' : zh ? '登录' : 'Sign in'}</span>
                  </button>
                  {props.onRegister && (
                    <button disabled={props.authLoading} onClick={props.onRegister} className="login">
                      <UserPlus size={15} />
                      <span>{zh ? '注册' : 'Register'}</span>
                    </button>
                  )}
                </>
              )}
              <button className="studio-link" onClick={onEnterStudio}>
                {zh ? '进入工作台' : 'Open studio'}
                <ArrowUpRight size={16} />
              </button>
              <button
                className="menu-button"
                onClick={() => setMenu(!menu)}
                aria-label={zh ? '导航菜单' : 'Navigation menu'}
                aria-expanded={menu}
              >
                {menu ? <X /> : <Menu />}
              </button>
            </div>
          </header>
          {props.authError && (
            <div className="auth-warning" role="alert">
              {props.authError}
              <button onClick={props.onDismissError} aria-label={zh ? '关闭' : 'Dismiss'}>
                <X size={17} />
              </button>
            </div>
          )}
          <div className="hero-copy">
            <h1>
              {zh ? '让你的应用截图' : 'App store screenshots'}
              <br />
              {zh ? '从此' : 'that '}
              <em>
                {zh ? '脱颖而出' : 'stand out.'}
                <Flight />
              </em>
            </h1>
            <p>
              {zh
                ? '上传截图，AI 自动提炼卖点，为 App Store、Google Play 和华为应用市场分别设计宣传图。'
                : 'Upload your screenshots. AI writes headlines and designs a set for the App Store, Google Play, and AppGallery.'}
            </p>
            <div className="hero-actions">
              {start}
              <button className="secondary" onClick={onBrowseTemplates}>
                <LayoutGrid size={17} />
                {zh ? '浏览风格库' : 'Browse styles'}
              </button>
            </div>
          </div>
          <Showcase zh={zh} onStyle={props.onStyle} />
        </div>
        <Workflow zh={zh} onUseFrame={props.onUseFrame} />
        <section id="mcp" data-reveal className="landing-section mcp-section">
          <div className="mcp-copy">
            <h2>
              {zh ? (
                <>
                  也在你的<em>编辑器</em>里工作
                </>
              ) : (
                <>
                  Also works in your <em>editor.</em>
                </>
              )}
            </h2>
            <p className="mcp-lead">
              {zh
                ? '通过 MCP 接入 Cursor、Claude Code、Antigravity 或 Codex。写完版本后，直接在对话里检查上架规范、更新宣传图或导出商店素材包。'
                : 'Connect via MCP from Cursor, Claude Code, Antigravity, or Codex. Check store rules, update screenshots, or export release assets without leaving your editor.'}
            </p>
            <div className="mcp-meta">
              <span>{zh ? '标准 HTTP 端点' : 'HTTP endpoint'}</span>
              <span>{zh ? '查询与预审免费' : 'Free checks & lookup'}</span>
              <span>{zh ? '登录即赠 75 积分' : '75 free credits on sign-in'}</span>
            </div>
            <button
              type="button"
              className="text-link"
              onClick={props.onOpenMcp || onEnterStudio}
            >
              {zh ? '获取 MCP Key' : 'Get your MCP key'}
              <ArrowRight size={17} />
            </button>
          </div>
          <div className="mcp-card">
            <div className="mcp-card-head">
              <span>mcp.json</span>
              <button type="button" className="mcp-copy-btn" onClick={() => void copyMcpConfig()}>
                {mcpCopied ? <Check size={14} /> : <Copy size={14} />}
                <span>{mcpCopied ? (zh ? '已复制' : 'Copied') : zh ? '复制' : 'Copy'}</span>
              </button>
            </div>
            <pre className="mcp-code">
              <code>{mcpSnippet}</code>
            </pre>
            <p className="mcp-foot">
              {zh
                ? '模板参考 · 截图诊断与改图 · 三端合规预审 · 素材包导出'
                : 'Templates · Screenshot edits · Store checks · Release export'}
            </p>
          </div>
        </section>
        <section id="pricing" data-reveal className="landing-section">
          {new URLSearchParams(location.search).get('billing') === 'success' && (
            <p role="status" className="mb-6 text-blue-700">
              {zh
                ? '已返回 LaunchCraft。付款确认后额度将更新。'
                : 'Welcome back. Credits update after payment confirmation.'}
              <button className="ml-2 underline" onClick={onEnterStudio}>
                {zh ? '查看工作台' : 'Open studio'}
              </button>
            </p>
          )}
          <PricingView locale={locale} user={user} onSignIn={props.onPricingSignIn} onStart={onNew} />
        </section>
        <section id="faq" data-reveal className="landing-section faq">
          <h2>{zh ? '常见问题' : 'Questions, answered.'}</h2>
          {(zh
            ? [
                [
                  '需要登录才能开始吗？',
                  '可以直接新建项目、添加截图和导出文件。登录后可以同步项目信息，购买额度需要登录。',
                ],
                [
                  '我的图片保存在哪里？',
                  '上传的原图保存在当前浏览器。清理浏览器数据前请先导出。使用智能分析或改图时，相关素材会发送到服务端处理。',
                ],
                [
                  '能直接上架吗？',
                  '工作台会根据项目资料检查常见问题。请在目标商店核对最终尺寸、文案和隐私声明，并按照商店流程提交审核。',
                ],
                ['如何联系团队？', '发送邮件至 rwecho@live.com，请附上遇到问题的步骤和浏览器版本。'],
              ]
            : [
                [
                  'Do I need an account?',
                  'You can create a project, add screenshots, and export files as a guest. Sign in to sync project details or buy credits.',
                ],
                [
                  'Where are my images stored?',
                  'Uploaded originals stay in this browser. Export your work before clearing site data. Analysis and generative edits send the relevant materials to the server for processing.',
                ],
                [
                  'Does exporting submit my app?',
                  'No. Review the exported assets, copy, and privacy details in your store console before you submit. The built-in checks flag common issues but cannot guarantee approval.',
                ],
                [
                  'How can I get help?',
                  'Email rwecho@live.com with the steps you took and the browser you used.',
                ],
              ]
          ).map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <ChevronDown size={20} />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
        <section className="closing" data-reveal>
          <h2>{zh ? '从你的第一张截图开始' : 'Ready for your close-up?'}</h2>
          {start}
        </section>
      </main>
      <footer className="home-footer">
        {brand}
        <button type="button" onClick={() => setContactOpen(true)}>
          {zh ? '联系我们' : 'Contact'}
        </button>
        <a
          href="https://github.com/monster-echo/LaunchCraft"
          target="_blank"
          rel="noreferrer noopener"
        >
          GitHub
        </a>
        <a href="/terms" target="_blank" rel="noreferrer noopener">
          {zh ? '服务条款' : 'Terms'}
        </a>
        <a href="/privacy" target="_blank" rel="noreferrer noopener">
          {zh ? '隐私' : 'Privacy'}
        </a>
        <a href="/refund" target="_blank" rel="noreferrer noopener">
          {zh ? '退款' : 'Refunds'}
        </a>
        {(() => {
          const icp = getIcpFilingForHost();
          return icp ? (
            <a href={icp.url} target="_blank" rel="noreferrer noopener">
              {icp.number}
            </a>
          ) : null;
        })()}
      </footer>
      <ContactModal open={contactOpen} locale={locale} onClose={() => setContactOpen(false)} />
    </div>
  );
}
