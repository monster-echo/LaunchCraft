import { frameStyles, frameStyleKeys, frameBackground, type FrameStyle } from '../utils/frameStyles';
import { useEffect, useRef, useState, useCallback } from 'react';
import { ArrowRight, Check, ChevronDown, MousePointer2, Pause, Play, UploadCloud } from 'lucide-react';
import './workflow.css';

function RunScreen() {
  return (
    <div className="run-screen">
      <div>
        9:41 <span>••• ▰</span>
      </div>
      <strong>Morning run</strong>
      <svg viewBox="0 0 140 150" fill="none">
        <rect width="140" height="150" fill="#edf0f6" />
        <path fill="#c7e8d9" d="M0 8L41 0L58 35L22 60L0 50ZM140 102L120 95L90 117L98 150H140Z" />
        <path stroke="#9ecbff" strokeWidth="14" d="M-15 103Q56 75 85 88T167 41" />
        <path
          stroke="#fff"
          strokeWidth="4"
          d="M-20 30L160 120M20 160L56 100L67 40L129 -10M41 -15L94 76L31 155M100 -10L156 53M-10 72L125 145M-10 99L88 -9M-10 50L160 1M0 130L150 61M91 166L150 99M120 160L44 68L-10 75M-10 10L156 74"
        />
        <path
          className="run-route"
          stroke="#155dfc"
          strokeLinejoin="round"
          strokeLinecap="round"
          strokeWidth="4"
          pathLength="1"
          d="M49 103L23 88L44 65L53 45L81 36L99 58L117 65L87 96L76 116L58 106"
        />
        <circle cx="49" cy="103" r="6" fill="#155dfc" stroke="white" strokeWidth="2" />
      </svg>
      <b>
        5.24 <small>km</small>
      </b>
      <div>
        <span>
          24:36
          <br />
          <small>Time</small>
        </span>
        <span>
          4′42″
          <br />
          <small>Pace</small>
        </span>
        <span>
          152
          <br />
          <small>BPM</small>
        </span>
      </div>
      <i>View activity</i>
    </div>
  );
}

export function Workflow({ zh, onUseFrame }: { zh: boolean; onUseFrame: (style: FrameStyle) => void }) {
  const [color, setColor] = useState<FrameStyle>('ocean');
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [visible, setVisible] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const position = useRef(0);
  const previousStep = useRef(0);
  const dragging = useRef<number | null>(null);
  const [hover, setHover] = useState(false);
  const seek = useCallback((value: number) => {
    const element = stage.current;
    if (!element || !slider.current) return;
    const p = Math.min(1, Math.max(0, value));
    position.current = p;
    const index = p < 0.31 ? 0 : p < 0.65 ? 1 : 2;
    if (index !== previousStep.current) {
      previousStep.current = index;
      setStep(index);
    }
    const phase = (a: number, b: number) => {
      const t = Math.max(0, Math.min(1, (p - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    // The same timeline drives playback, a pointer, or the accessible range input.
    element.style.setProperty('--route', String(phase(0.01, 0.24)));
    element.style.setProperty('--design', String(phase(0.245, 0.415)));
    element.style.setProperty('--spread', String(phase(0.58, 0.78)));
    element.style.setProperty('--labels', String(phase(0.73, 0.85)));
    element.style.setProperty('--played', p * 100 + '%');
    slider.current.value = String(Math.round(1000 * p));
  }, []);
  const scrub = (clientX: number) => {
    const bounds = stage.current!.getBoundingClientRect();
    seek((clientX - bounds.left) / bounds.width);
  };
  useEffect(() => {
    if (paused || !visible || hover) return;
    let frame: number;
    let last = performance.now();
    const advance = (now: number) => {
      const next = position.current + Math.min(60, now - last) / 14800;
      last = now;
      seek(next > 1 ? 0 : next);
      frame = requestAnimationFrame(advance);
    };
    frame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame);
  }, [seek, visible, paused, hover]);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      threshold: 0.35,
    });
    observer.observe(stage.current!);
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const reduce = () => {
      if (motion.matches) {
        setHover(false);
        setPaused(true);
        seek([0.21, 0.49, 0.94][previousStep.current]);
      }
    };
    reduce();
    motion.addEventListener('change', reduce);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', reduce);
    };
  }, []);
  const steps = zh
    ? [
        ['导入截图', '拖入跑步记录截图。路线、配速和里程都是宣传图的素材。'],
        ['自动设计', 'Nano Banana 3 从截图提炼卖点，写标题、排版、配色。你也可以试试下方的配色。'],
        ['分商店下载', '检查三个商店的成图，打包下载。哪一张不满意，就只重做那一张。'],
      ]
    : [
        [
          'Start with a screenshot',
          'Drop in a run summary. Start with the route, pace and distance your runners already know.',
        ],
        [
          'Let AI design the set',
          'Nano Banana 3 writes the headline and chooses a layout and colors. Try a palette below.',
        ],
        [
          'Download for each store',
          'Check the artwork for each store, redo individual images and download one ZIP.',
        ],
      ];
  return (
    <section id="workflow" className="landing-section workflow" data-reveal>
      <div>
        <h2>
          {zh ? (
            '从一张截图到一套作品'
          ) : (
            <>
              One screenshot.
              <br />
              <em>A whole set.</em>
            </>
          )}
        </h2>
        {steps.map(([title, text], i) => (
          <button
            key={title}
            className="workflow-step"
            aria-expanded={step === i}
            onClick={() => {
              setPaused(true);
              seek([0.21, 0.49, 0.94][i]);
            }}
          >
            <span>0{i + 1}</span>
            <strong>{title}</strong>
            <ChevronDown size={20} />
            {step === i && <p>{text}</p>}
          </button>
        ))}
        <div className="try-frame">
          <div>
            {frameStyleKeys.map((key) => (
              <button
                key={key}
                title={frameStyles[key][zh ? 'zh' : 'en']}
                aria-label={frameStyles[key][zh ? 'zh' : 'en']}
                aria-pressed={color === key}
                style={{ background: frameBackground(key) }}
                onClick={() => {
                  setColor(key);
                  setPaused(true);
                  seek(step === 2 ? 0.94 : 0.49);
                }}
              />
            ))}
          </div>
          <button
            className="text-link"
            onClick={() => {
              setPaused(true);
              onUseFrame(color);
            }}
          >
            {zh ? '用这个配色开始' : 'Use this palette'} <ArrowRight size={17} />
          </button>
        </div>
      </div>
      <div className="making" ref={stage} data-step={step} data-running={visible && !paused && !hover}>
        <div
          className="making-scene"
          aria-hidden
          onPointerDown={(e) => {
            dragging.current = e.pointerId;
            e.currentTarget.setPointerCapture(e.pointerId);
            setPaused(true);
            scrub(e.clientX);
          }}
          onPointerMove={(e) => {
            if (dragging.current === e.pointerId) {
              scrub(e.clientX);
              return;
            }
            if (
              e.pointerType !== 'mouse' ||
              paused ||
              matchMedia('(prefers-reduced-motion: reduce)').matches
            )
              return;
            setHover(true);
            scrub(e.clientX);
          }}
          onPointerLeave={() => setHover(false)}
          onLostPointerCapture={() => {
            dragging.current = null;
            setHover(false);
          }}
        >
          <span className="scrub-tip">{zh ? '左右滑动查看制作过程' : 'Scrub to see how it works'}</span>
          <div className="drop-outline">
            <UploadCloud />
          </div>
          {[
            zh ? '记录每次\n跑步' : 'Track\nevery run.',
            zh ? '跑出\n自己的节奏' : 'Every mile\ncounts.',
            zh ? '看见\n每一步' : 'See every\nstep.',
          ].map((title, i) => (
            <div
              key={i}
              className="run-poster"
              style={{ '--art': frameBackground(color) } as React.CSSProperties}
            >
              <strong>{title}</strong>
              <RunScreen />
              <span>{['App Store', 'Google Play', 'AppGallery'][i]}</span>
            </div>
          ))}
          <div className="type-tool">
            Aa <i />
            <i style={{ background: frameBackground(color), outlineColor: frameStyles[color].from }} />
            <i />
          </div>
          <div className="run-file">
            {step === 2 ? <Check size={16} /> : <UploadCloud size={16} />}
            {step === 2 ? 'Run_Log.zip' : 'Morning_run.png'}
          </div>
          <MousePointer2 className="run-pointer" fill="#155dfc" stroke="white" />
        </div>
        <div className="making-controls">
          <button
            onClick={() => {
              setHover(false);
              setPaused(!paused);
            }}
            aria-label={
              paused
                ? zh
                  ? '播放制作过程'
                  : 'Play walkthrough'
                : zh
                  ? '暂停制作过程'
                  : 'Pause walkthrough'
            }
          >
            {paused ? <Play size={14} fill="currentColor" /> : <Pause size={14} fill="currentColor" />}
          </button>
          <input
            className="making-progress"
            type="range"
            min={0}
            max={1000}
            step={1}
            defaultValue={0}
            ref={slider}
            aria-label={zh ? '制作过程进度' : 'Walkthrough progress'}
            aria-valuetext={steps[step][0]}
            onChange={(e) => {
              setPaused(true);
              seek(Number(e.target.value) / 1000);
            }}
          />
          <span>0{step + 1} / 03</span>
        </div>
      </div>
    </section>
  );
}
