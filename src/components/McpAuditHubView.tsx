import { accountFetch, type AuthUser } from '../lib/apiClient';
import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  LogIn,
  Play,
  RefreshCw,
  Rocket,
  ShieldCheck,
  UploadCloud,
  Video,
  Wallet,
} from 'lucide-react';
import type {
  ListingProject,
  PlatformId,
  ValidationSummary,
} from '../types/storeListing';
import type { Locale, StudioStrings } from '../i18n/dictionary';
import {
  COMPARE_DIAGNOSE_CREDITS,
  IMAGE_PRICES,
  PROMO_1080P_CENTS,
  PROMO_720P_CENTS,
  WELCOME_CREDITS,
  formatCredits,
  parseCreditsFromValue,
} from '../utils/renderPrice';
import { buildAuditManifestJson, buildListingPackageJson } from '../utils/storeValidator';

interface McpAuditHubViewProps {
  project: ListingProject;
  initialTab?:'audit'|'mcp';
  validation: ValidationSummary;
  user: AuthUser | null;
  locale: Locale;
  strings: StudioStrings['mcp'];
  onOpenPricing: () => void;
  onGoogleSignIn: () => void;
  onUpdateProject: (updater: (prev: ListingProject) => ListingProject) => void;
}

export const McpAuditHubView: React.FC<McpAuditHubViewProps> = ({
  project: fullProject,initialTab='audit',
  validation,
  user,
  locale,
  strings,
  onGoogleSignIn,
  onOpenPricing,
  onUpdateProject,
}) => {
  const {promoDraft, promoRuns, sourceVersion, ...project} = fullProject;
  const [subTab, setSubTab] = useState<'audit' | 'mcp'>(initialTab);
  const [platformFilter, setPlatformFilter] = useState<'all' | PlatformId>('all');
  const [onlyIssues, setOnlyIssues] = useState(true);

  // User MCP API Key & $1.00 Credit Balance state
  const [mcpKey, setMcpKey] = useState('');
  const [maskedMcpKey, setMaskedMcpKey] = useState('');
  const [keyCallCount, setKeyCallCount] = useState(0);
  const [balanceUsd, setBalanceUsd] = useState('$1.00');
  const [grantedUsd, setGrantedUsd] = useState('$1.00');
  const [balanceCents, setBalanceCents] = useState(100);
  const [grantedCents, setGrantedCents] = useState(100);
  const [revealKey, setRevealKey] = useState(false);
  const [keyLoading, setKeyLoading] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

  // app-ads.txt probe state
  const [probing, setProbing] = useState(false);
  const [probeMsg, setProbeMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // MCP publish & test state
  const [publishing, setPublishing] = useState(false);
  const [mcpEndpoint, setMcpEndpoint] = useState(
    `${typeof window !== 'undefined' ? window.location.origin : ''}/api/mcp`
  );
  const [publishedAt, setPublishedAt] = useState('');
  const [copied, setCopied] = useState(false);
  const [testingTool, setTestingTool] = useState<string | null>(null);
  const [rpcOutput, setRpcOutput] = useState('');
  const [mcpError, setMcpError] = useState('');

  // Phase 3: Non-expiring credit top-up (Creem / Lemon Squeezy), Direct Store Upload & Omni 1.2 Flash App Preview Video
  const [storePublishLoading, setStorePublishLoading] = useState<'apple' | 'google_play' | null>(null);
  const [storePublishOutput, setStorePublishOutput] = useState('');
  const [videoGenerating, setVideoGenerating] = useState(false);
  const [videoResolution, setVideoResolution] = useState<'720p' | '1080p'>('720p');
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState('');
  const [videoNote, setVideoNote] = useState('');

  const handleDryRunPublish = async (store: 'apple' | 'google_play') => {
    setStorePublishLoading(store);
    setStorePublishOutput('');
    try {
      const resp = await fetch('/api/store/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ store, project, dryRun: true }),
      });
      const data = await resp.json();
      setStorePublishOutput(JSON.stringify(data, null, 2));
    } catch (err) {
      setStorePublishOutput(err instanceof Error ? err.message : 'Publish check failed.');
    } finally {
      setStorePublishLoading(null);
    }
  };

  const handleGeneratePreviewVideo = async () => {
    const screenshots = project.apple.screenshots.filter((s) => Boolean(s.imageUrl));
    const firstFrameUrl = screenshots[0]?.imageUrl;
    const lastFrameUrl = screenshots[1]?.imageUrl;
    if (!firstFrameUrl) {
      setVideoNote(
        locale === 'zh'
          ? '请先在画布中准备至少 1 张 Apple 截图作为首帧。'
          : 'Add at least 1 Apple screenshot in Studio first as the keyframe.'
      );
      return;
    }
    setVideoGenerating(true);
    setVideoNote('');
    try {
      const resp = await accountFetch('/api/ai/generate-preview-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstFrameUrl,
          lastFrameUrl,
          aspectRatio: '9:16',
          resolution: videoResolution,
          durationSec: 6,
          ownerId: user?.uid || '',
          prompt: `Smooth high-converting App Store Preview motion transition for ${project.apple.title}: ${project.apple.subtitle}`,
        }),
      });
      const data = (await resp.json()) as {
        videoUrl?: string;
        applePreviewSpec?: string;
        error?: string;
        credits?: { balanceCents?: number; balanceCredits?: number; balanceUsd?: string };
      };
      if (!resp.ok || !data.videoUrl) {
        setVideoNote(data.error || 'Video generation failed.');
        return;
      }
      setGeneratedVideoUrl(data.videoUrl);
      setVideoNote(data.applePreviewSpec || 'App Preview MP4 ready.');
      const nextCents =
        data.credits?.balanceCredits ??
        data.credits?.balanceCents ??
        parseCreditsFromValue(data.credits?.balanceUsd);
      if (nextCents !== null && nextCents !== undefined) {
        setBalanceCents(nextCents);
      }
    } catch (err) {
      setVideoNote(err instanceof Error ? err.message : 'Video generation failed.');
    } finally {
      setVideoGenerating(false);
    }
  };

  // Auto-fetch or auto-issue user's personal MCP API Key when signed in
  useEffect(() => {
    if (!user?.uid) {
      setMcpKey('');
      setMaskedMcpKey('');
      setKeyCallCount(0);
      return;
    }
    let cancelled = false;
    (async () => {
      setKeyLoading(true);
      try {
        const resp = await accountFetch('/api/mcp/keys/issue', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ownerId: user.uid,
            ownerEmail: user.email || '',
            ownerName: user.displayName || '',
          }),
        });
        const data = await resp.json();
        if (!resp.ok || !data.key) throw new Error();
        if (!cancelled) {
          setMcpKey(data.key);
          setMaskedMcpKey(data.maskedKey || '');
          setKeyCallCount(Number(data.callCount || 0));
          if (data.credits) {
            setBalanceUsd(data.credits.balanceUsd || '$0.75');
            setGrantedUsd(data.credits.grantedUsd || '$0.75');
            setBalanceCents(Number(data.credits.balanceCents ?? WELCOME_CREDITS));
            setGrantedCents(Number(data.credits.grantedCents ?? WELCOME_CREDITS));
          }
        }
      } catch {
        if (!cancelled) setMcpError(locale === 'zh' ? '无法加载密钥，请重新登录。' : 'Could not load your key. Please sign in again.');
      } finally {
        if (!cancelled) setKeyLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.uid, user?.email, user?.displayName]);

  useEffect(() => {
    setMcpEndpoint(
      `${typeof window !== 'undefined' ? window.location.origin : ''}/api/mcp`
    );
    setPublishedAt('');
    setRpcOutput('');
    setMcpError('');
  }, [project.id]);

  const handleRotateKey = async () => {
    if (!user?.uid) return;
    if (!window.confirm(locale === 'zh' ? '轮换密钥后，旧密钥将立即失效。确定继续吗？' : 'Rotate this key? The previous key will stop working immediately.')) return;
    setKeyLoading(true);
    setMcpError('');
    try {
      const resp = await accountFetch('/api/mcp/keys/rotate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerId: user.uid,
          ownerEmail: user.email || '',
          ownerName: user.displayName || '',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Rotate failed');
      setMcpKey(data.key);
      setMaskedMcpKey(data.maskedKey || '');
      setKeyCallCount(0);
      if (data.credits) {
        setBalanceUsd(data.credits.balanceUsd || '$1.00');
        setGrantedUsd(data.credits.grantedUsd || '$1.00');
        setBalanceCents(Number(data.credits.balanceCents ?? 100));
        setGrantedCents(Number(data.credits.grantedCents ?? 100));
      }
      setRevealKey(true);
    } catch (err) {
      setMcpError(err instanceof Error ? err.message : 'Rotate key failed');
    } finally {
      setKeyLoading(false);
    }
  };

  const handleCopyKey = async () => {
    if (!mcpKey) return;
    await navigator.clipboard.writeText(mcpKey);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 1800);
  };

  const filteredItems = validation.items.filter((item) => {
    if (platformFilter !== 'all' && item.platform !== platformFilter) return false;
    if (onlyIssues && item.severity === 'PASS') return false;
    return true;
  }).sort((a,b)=>['FAIL','WARN','PASS'].indexOf(a.severity)-['FAIL','WARN','PASS'].indexOf(b.severity));

  const handleProbeAdsTxt = async () => {
    setProbing(true);
    setProbeMsg(null);
    try {
      const resp = await fetch('/api/utils/check-app-ads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ marketingUrl: project.contact.marketingUrl }),
      });
      const data = await resp.json();
      const ok = Boolean(data.ok);
      setProbeMsg({ ok, text: data.reason || (ok ? 'HTTP 200 text/plain' : 'Failed') });
      onUpdateProject((prev) => ({
        ...prev,
        contact: {
          ...prev.contact,
          appAdsTxtVerified: ok,
          appAdsTxtContent: data.preview || prev.contact.appAdsTxtContent,
        },
      }));
    } catch (err) {
      setProbeMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Probe error',
      });
    } finally {
      setProbing(false);
    }
  };

  const handlePublishMcp = async () => {
    if (!user) return onGoogleSignIn();
    if (!window.confirm(locale === 'zh' ? '将当前项目及原图上传到 MCP 服务？持有你的密钥的客户端将可以读取这些资料。' : 'Upload this project and its source images to MCP? Clients with your key can read this package.')) return;
    setPublishing(true);
    setMcpError('');
    try {
      const resp = await accountFetch('/api/mcp/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Publish failed');
      const fullEndpoint = `${window.location.origin}${data.relativeEndpoint}`;
      setMcpEndpoint(fullEndpoint);
      setPublishedAt(new Date(data.publishedAt).toLocaleTimeString());
      if (data.packageId !== project.mcpPackageId) {
        onUpdateProject((prev) => ({ ...prev, mcpPackageId: data.packageId }));
      }
    } catch (err) {
      setMcpError(err instanceof Error ? err.message : 'Publish failed');
    } finally {
      setPublishing(false);
    }
  };

  const ideConfigJson = JSON.stringify(
    {
      mcpServers: {
        launchcraft: {
          url: mcpEndpoint,
          headers: {
            Authorization: `Bearer ${mcpKey || 'lc_live_SIGN_IN_TO_GET_YOUR_KEY'}`,
          },
        },
      },
    },
    null,
    2
  );

  const handleCopyConfig = async () => {
    await navigator.clipboard.writeText(ideConfigJson);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCallTool = async (toolName: string) => {
    if (!mcpKey) {
      setMcpError(locale === 'zh' ? '请先登录并加载密钥。' : 'Sign in and load your key first.');
      return;
    }
    setTestingTool(toolName);
    setMcpError('');
    try {
      const useAuthedEndpoint = Boolean(mcpKey);
      const targetUrl = useAuthedEndpoint ? '/api/mcp' : `/api/mcp/${project.mcpPackageId}`;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (mcpKey) {
        headers.Authorization = `Bearer ${mcpKey}`;
      }
      const toolArgs =
        toolName === 'validate_store_compliance'
          ? { platform: 'all', packageId: project.mcpPackageId }
          : toolName === 'get_platform_asset_specs'
            ? { platform: 'apple' }
            : toolName === 'search_store_templates'
              ? { query: 'screw', sector: 'game', limit: 3 }
              : toolName === 'get_template_teardown'
                ? { templateId: 'tpl_screw_jam_benchmark' }
                : { packageId: project.mcpPackageId };

      const resp = await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: Date.now(),
          method: 'tools/call',
          params: {
            name: toolName,
            arguments: toolArgs,
          },
        }),
      });
      const json = await resp.json();
      if (resp.ok && useAuthedEndpoint) {
        setKeyCallCount((c) => c + 1);
      }
      setRpcOutput(JSON.stringify(json, null, 2));
    } catch (err) {
      setMcpError(err instanceof Error ? err.message : 'RPC call failed');
    } finally {
      setTestingTool(null);
    }
  };

  const downloadTextFile = (content: string, filename: string, mime = 'application/json') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadListingPackage = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const pkg = buildListingPackageJson(project, origin);
    downloadTextFile(JSON.stringify(pkg, null, 2), `${project.slug}-listing-package.json`);
  };

  const handleDownloadAuditManifest = () => {
    const manifest = buildAuditManifestJson(project);
    downloadTextFile(JSON.stringify(manifest, null, 2), `${project.slug}-audit-manifest.json`);
  };

  const handleDownloadAppAds = () => {
    downloadTextFile(
      project.contact.appAdsTxtContent || 'google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0',
      'app-ads.txt',
      'text/plain'
    );
  };

  return (
    <div className="space-y-6">
      {/* Focused Header + Single Binary Switch */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--lc-light-text)] font-display">
            {subTab==='audit'?(locale==='zh'?'上架检查':'Launch checks'):(locale==='zh'?'开发工具':'Developer tools')}
          </h1>
          {subTab==='audit'&&<span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--lc-light-surface)] border border-[var(--lc-light-border)] text-xs font-mono font-semibold text-[var(--lc-light-text)] tabular-nums">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                validation.readyToSubmit
                  ? 'bg-[var(--lc-status-ok)]'
                  : 'bg-[var(--lc-status-err)]'
              }`}
              aria-hidden="true"
            />
            {validation.readyToSubmit
              ? (locale === 'zh' ? '未发现阻塞项' : 'No blocking issues')
              : (locale === 'zh' ? `${validation.failCount} 项待处理` : `${validation.failCount} issues`)}
          </span>}
        </div>

        <div className="inline-flex flex-wrap rounded-xl bg-[var(--lc-light-surface)] border border-[var(--lc-light-border)] p-1">
          <button
            type="button"
            onClick={() => setSubTab('audit')}
            className={`h-8 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              subTab === 'audit'
                ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)]'
                : 'text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {locale==='zh'?'检查清单':'Checklist'}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('mcp')}
            className={`h-8 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              subTab === 'mcp'
                ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)]'
                : 'text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)]'
            }`}
          >
            <Rocket className="w-3.5 h-3.5" />
            {locale==='zh'?'API 密钥与额度':'API & credits'}
          </button>
        </div>
      </div>

      {/* SUB-VIEW 1: PRE-FLIGHT COMPLIANCE & APP-ADS.TXT */}
      {subTab === 'audit' && (
        <div className="space-y-5">
          <p className="text-sm text-slate-500">{locale==='zh'?'检查项目中的商店资料和编辑器素材。':'Checks cover listing details and editor assets.'}</p>
          {/* Filter Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap rounded-xl bg-[var(--lc-light-surface)] border border-[var(--lc-light-border)] p-1">
              {(
                [
                  { id: 'all', label: locale === 'zh' ? '全部平台' : 'All' },
                  { id: 'apple', label: 'Apple' },
                  { id: 'google_play', label: 'Google Play' },
                  { id: 'harmonyos', label: locale === 'zh' ? '鸿蒙' : 'HarmonyOS' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPlatformFilter(p.id)}
                  className={`h-7 px-3 rounded-lg text-xs font-medium transition-colors ${
                    platformFilter === p.id
                      ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)]'
                      : 'text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--lc-light-text-muted)] cursor-pointer">
              <input
                type="checkbox"
                checked={onlyIssues}
                onChange={(e) => setOnlyIssues(e.target.checked)}
                className="rounded border-[var(--lc-light-border-strong)] accent-[var(--lc-accent)]"
              />
              {strings.onlyIssues}
            </label>
          </div>

          {/* Clean Monochrome Redline Checklist with 6px Semantic Status Dots */}
          <div className="bg-[var(--lc-light-surface)] rounded-2xl border border-[var(--lc-light-border)] divide-y divide-[var(--lc-light-border)]">
            {!filteredItems.length&&<p className="p-5 text-sm text-slate-600">{locale==='zh'?'当前筛选下没有待处理项。':'No issues match this filter.'}</p>}
            {filteredItems.map((item) => (
              <div
                key={item.id}
                className="px-4 py-3 flex items-start gap-3 text-xs"
              >
                <span
                  aria-label={item.severity}
                  className={`w-1.5 h-1.5 rounded-full shrink-0 mt-1.5 ${
                    item.severity === 'PASS'
                      ? 'bg-[var(--lc-status-ok)]'
                      : item.severity === 'WARN'
                        ? 'bg-[var(--lc-status-warn)]'
                        : 'bg-[var(--lc-status-err)]'
                  }`}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[var(--lc-light-text)]">
                      {item.rule}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--lc-light-text-muted)]">
                      {{FAIL:locale==='zh'?'待处理':'Fix',WARN:locale==='zh'?'请确认':'Review',PASS:locale==='zh'?'通过':'Passed'}[item.severity]} · {{apple:'App Store',google_play:'Google Play',harmonyos:'AppGallery'}[item.platform]}
                    </span>
                  </div>
                  <p className="text-[var(--lc-light-text-muted)] mt-0.5">{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
          <details><summary className="cursor-pointer text-sm font-medium text-slate-600">{locale==='zh'?'广告配置检查 · app-ads.txt':'Check app-ads.txt'}</summary>
          {/* Compact app-ads.txt Root Domain Probe Bar */}
          <div className="bg-[var(--lc-light-surface)] rounded-2xl border border-[var(--lc-light-border)] p-4 flex flex-wrap items-center gap-3">
            <Globe className="w-4 h-4 text-[var(--lc-light-text-muted)] shrink-0" aria-hidden="true" />
            <input
              type="url"
              aria-label="Marketing URL"
              value={project.contact.marketingUrl}
              onChange={(e) =>
                onUpdateProject((prev) => ({
                  ...prev,
                  contact: { ...prev.contact, marketingUrl: e.target.value },
                }))
              }
              placeholder="https://www.example.com/"
              className="flex-1 min-w-[220px] h-9 px-3 text-xs font-mono bg-[var(--lc-light-bg)] border border-[var(--lc-light-border)] rounded-lg text-[var(--lc-light-text)] placeholder:text-[var(--lc-light-text-muted)] focus:bg-[var(--lc-light-surface)] focus:outline-none focus:border-[var(--lc-accent)] transition-colors"
            />
            <button
              type="button"
              disabled={probing}
              onClick={() => void handleProbeAdsTxt()}
              className="h-9 px-3.5 rounded-lg bg-[var(--lc-accent)] hover:bg-[var(--lc-dark-surface-hover)] disabled:opacity-60 text-[var(--lc-accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
            >
              {probing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {strings.checkAdsTxt}
            </button>
            {probeMsg && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--lc-light-text)]">
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    probeMsg.ok ? 'bg-[var(--lc-status-ok)]' : 'bg-[var(--lc-status-err)]'
                  }`}
                  aria-hidden="true"
                />
                {probeMsg.text}
              </span>
            )}
          </div>

          </details>
        </div>
      )}

      {/* SUB-VIEW 2: AUTHENTICATED USER MCP API KEY + LIVE STREAMABLE HTTP WEB MCP */}
      {subTab === 'mcp' && (
        <div className="space-y-5">
          {/* User Personal MCP API Key Card with Crisp Single-Row Telemetry Bar */}
          <div className="bg-[var(--lc-light-surface)] rounded-2xl border border-[var(--lc-light-border)] p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[var(--lc-light-surface-subtle)] border border-[var(--lc-light-border)] text-[var(--lc-light-text)] flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[var(--lc-light-text)] flex flex-wrap items-center gap-2">
                    <span>
                      {locale === 'zh' ? 'LaunchCraft MCP API Key' : 'LaunchCraft MCP API Key'}
                    </span>
                    {user && (
                      <span className="text-[11px] font-mono font-normal text-[var(--lc-light-text-muted)] truncate">
                        {user.email || user.displayName}
                      </span>
                    )}
                  </div>
                  {/* Single-Row Telemetry Bar */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono text-[var(--lc-light-text-muted)] mt-0.5 tabular-nums">
                    <span className="inline-flex items-center gap-1.5 text-[var(--lc-light-text)] font-semibold">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          mcpKey ? 'bg-[var(--lc-status-ok)]' : 'bg-[var(--lc-status-warn)]'
                        }`}
                        aria-hidden="true"
                      />
                      {mcpKey
                        ? locale === 'zh'
                          ? `余额 ${balanceCents.toLocaleString('en-US')}/${grantedCents.toLocaleString('en-US')} 积分`
                          : `Balance ${balanceCents.toLocaleString('en-US')}/${grantedCents.toLocaleString('en-US')} credits`
                        : locale === 'zh'
                          ? `赠 ${WELCOME_CREDITS} 积分`
                          : `${WELCOME_CREDITS} Free Credits`}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {locale === 'zh'
                        ? `诊断 ${COMPARE_DIAGNOSE_CREDITS} 积分`
                        : `Diagnose ${COMPARE_DIAGNOSE_CREDITS} credits`}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {locale === 'zh'
                        ? `2K 重绘 ${IMAGE_PRICES['2K']} 积分`
                        : `2K Remake ${IMAGE_PRICES['2K']} credits`}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate max-w-[220px]" title={mcpEndpoint}>
                      /api/mcp
                    </span>
                    {mcpKey && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {locale === 'zh' ? `${keyCallCount} 次调用` : `${keyCallCount} calls`}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {user ? (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="h-9 px-3 rounded-xl bg-[var(--lc-light-bg)] border border-[var(--lc-light-border)] font-mono text-xs text-[var(--lc-light-text)] inline-flex items-center gap-2">
                    <span>
                      {keyLoading
                        ? 'Loading...'
                        : revealKey
                          ? mcpKey
                          : maskedMcpKey || 'lc_live_••••••••'}
                    </span>
                    <button
                      type="button"
                      aria-label="Toggle key visibility"
                      onClick={() => setRevealKey((v) => !v)}
                      className="text-[var(--lc-light-text-muted)] hover:text-[var(--lc-light-text)] transition-colors"
                    >
                      {revealKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={!mcpKey}
                    onClick={() => void handleCopyKey()}
                    className="h-9 px-3 rounded-xl bg-[var(--lc-accent)] hover:bg-[var(--lc-dark-surface-hover)] text-[var(--lc-accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    {copiedKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey ? (locale === 'zh' ? '已复制 Key' : 'Copied') : (locale === 'zh' ? '复制 Key' : 'Copy Key')}
                  </button>
                  <button
                    type="button"
                    disabled={keyLoading}
                    onClick={() => void handleRotateKey()}
                    title={locale === 'zh' ? '重置并轮换新 Key（旧 Key 立即失效）' : 'Rotate API Key'}
                    className="h-9 px-3 rounded-xl border border-[var(--lc-light-border)] bg-[var(--lc-light-surface)] hover:bg-[var(--lc-light-surface-subtle)] text-xs font-medium text-[var(--lc-light-text)] inline-flex items-center gap-1.5 transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${keyLoading ? 'animate-spin' : ''}`} />
                    {locale === 'zh' ? '重置 Key' : 'Rotate'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onGoogleSignIn}
                  className="h-9 px-4 rounded-xl bg-white hover:bg-slate-50 border border-[var(--lc-light-border-strong)] text-[var(--lc-light-text)] text-xs font-semibold inline-flex items-center gap-2 shrink-0 transition-colors shadow-xs"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  {locale === 'zh' ? '登录获取 MCP Key' : 'Sign in for MCP Key'}
                </button>
              )}
            </div>

            {user && grantedCents > 0 && (
              <div className="h-1 w-full rounded-full bg-[var(--lc-light-surface-subtle)] overflow-hidden">
                <div
                  className="h-full bg-[var(--lc-accent)] rounded-full transition-all"
                  style={{
                    width: `${Math.min(100, Math.max(0, Math.round((balanceCents / grantedCents) * 100)))}%`,
                  }}
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Publish & IDE Config */}
            <div className="lg:col-span-6 bg-[var(--lc-light-surface)] rounded-2xl border border-[var(--lc-light-border)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-mono text-[var(--lc-light-text-muted)] truncate">
                  {mcpEndpoint}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={publishing}
                    onClick={() => void handlePublishMcp()}
                    className="h-9 px-3.5 rounded-xl bg-[var(--lc-accent)] hover:bg-[var(--lc-dark-surface-hover)] disabled:opacity-60 text-[var(--lc-accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    {publishing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Rocket className="w-3.5 h-3.5" />
                    )}
                    {user ? strings.publishCta : locale === 'zh' ? '登录后发布' : 'Sign in to publish'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadListingPackage}
                    title="Download standard listing-package.json"
                    className="h-9 px-2.5 rounded-xl border border-[var(--lc-light-border)] bg-[var(--lc-light-surface)] hover:bg-[var(--lc-light-surface-subtle)] text-xs font-medium text-[var(--lc-light-text)] inline-flex items-center gap-1 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    listing.json
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadAuditManifest}
                    title="Download standard audit-manifest.json"
                    className="h-9 px-2.5 rounded-xl border border-[var(--lc-light-border)] bg-[var(--lc-light-surface)] hover:bg-[var(--lc-light-surface-subtle)] text-xs font-medium text-[var(--lc-light-text)] inline-flex items-center gap-1 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    audit.json
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadAppAds}
                    title="Download app-ads.txt"
                    className="h-9 px-2.5 rounded-xl border border-[var(--lc-light-border)] bg-[var(--lc-light-surface)] hover:bg-[var(--lc-light-surface-subtle)] text-xs font-medium text-[var(--lc-light-text)] inline-flex items-center gap-1 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    app-ads.txt
                  </button>
                </div>
              </div>

              {publishedAt && (
                <div className="inline-flex items-center gap-1.5 text-xs text-[var(--lc-light-text)] font-medium">
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[var(--lc-status-ok)] shrink-0"
                    aria-hidden="true"
                  />
                  {locale === 'zh' ? `已发布 · ${publishedAt}` : `Live · ${publishedAt}`}
                </div>
              )}

              {mcpError && (
                <div className="inline-flex items-center gap-1.5 text-xs text-[var(--lc-light-text)]">
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[var(--lc-status-err)] shrink-0"
                    aria-hidden="true"
                  />
                  {mcpError}
                </div>
              )}

              <div className="relative">
                <pre className="p-4 rounded-xl bg-[var(--lc-dark-bg)] border border-[var(--lc-dark-border)] text-[var(--lc-dark-text)] text-xs font-mono overflow-x-auto leading-relaxed">
                  {revealKey || !mcpKey ? ideConfigJson : ideConfigJson.replace(mcpKey, maskedMcpKey)}
                </pre>
                <button
                  type="button"
                  disabled={!mcpKey}
                  onClick={() => void handleCopyConfig()}
                  className="absolute top-3 right-3 h-7 px-2.5 rounded-md bg-[var(--lc-dark-surface)] hover:bg-[var(--lc-dark-surface-hover)] border border-[var(--lc-dark-border)] text-[var(--lc-dark-text)] text-[11px] font-medium inline-flex items-center gap-1 transition-colors"
                >
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copied ? strings.copied : strings.copyConfig}
                </button>
              </div>
            </div>

            {/* Live JSON-RPC 2.0 Tool Tester */}
            <div className="lg:col-span-6 bg-[var(--lc-light-surface)] rounded-2xl border border-[var(--lc-light-border)] p-5 space-y-4">
              <div className="flex flex-wrap gap-2">
                {[
                  'get_account_credits',
                  'search_store_templates',
                  'get_template_teardown',
                  'get_listing_package',
                  'get_audit_manifest',
                  'validate_store_compliance',
                  'get_platform_asset_specs',
                  'export_fastlane_metadata',
                ].map((tool) => (
                  <button
                    key={tool}
                    type="button"
                    disabled={testingTool !== null}
                    onClick={() => void handleCallTool(tool)}
                    className="h-8 px-3 rounded-lg bg-[var(--lc-light-surface-subtle)] hover:bg-[var(--lc-accent)] hover:text-[var(--lc-accent-contrast)] text-xs font-mono font-medium text-[var(--lc-light-text)] inline-flex items-center gap-1.5 transition-colors"
                  >
                    {testingTool === tool ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Play className="w-3 h-3" />
                    )}
                    {tool}
                  </button>
                ))}
              </div>

              <pre className="p-4 rounded-xl bg-[var(--lc-light-bg)] border border-[var(--lc-light-border)] text-[11px] font-mono text-[var(--lc-light-text)] h-[220px] overflow-auto leading-relaxed">
                {rpcOutput ||
                  (locale === 'zh'
                    ? '点击上方 MCP 工具按钮，实时验证 JSON-RPC 2.0 响应。'
                    : 'Click a tool above to invoke your live JSON-RPC 2.0 MCP endpoint.')}
              </pre>
            </div>
          </div>

          <button type="button" onClick={onOpenPricing}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 py-3 px-4 text-sm hover:bg-white/5">
            <Wallet size={16}/>{locale === 'zh' ? '查看积分包价格' : 'View credit packs'}
          </button>

          {/* Phase 3: Direct Store Upload (MCP #12) + Omni 1.2 Flash App Preview Video (MCP #13) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-[var(--lc-light-border)] bg-[var(--lc-light-surface)] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <UploadCloud className="w-4 h-4 text-[var(--lc-light-text)]" />
                  <h4 className="text-sm font-bold text-[var(--lc-light-text)]">
                    {locale === 'zh' ? '应用商店直传预检（MCP #12）' : 'Direct Store Upload (MCP #12)'}
                  </h4>
                </div>
                <span className="text-[10px] font-mono text-[var(--lc-light-text-muted)]">ASC v1 · Play v3</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={storePublishLoading !== null}
                  onClick={() => void handleDryRunPublish('apple')}
                  className="h-8 px-3 rounded-lg bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-50"
                >
                  {storePublishLoading === 'apple' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Rocket className="w-3 h-3" />}
                  {locale === 'zh' ? '预检 App Store Connect' : 'Verify App Store Connect'}
                </button>
                <button
                  type="button"
                  disabled={storePublishLoading !== null}
                  onClick={() => void handleDryRunPublish('google_play')}
                  className="h-8 px-3 rounded-lg border border-[var(--lc-light-border)] bg-[var(--lc-light-bg)] text-[var(--lc-light-text)] text-xs font-semibold inline-flex items-center gap-1.5 hover:border-[var(--lc-accent)] disabled:opacity-50"
                >
                  {storePublishLoading === 'google_play' ? <Loader2 className="w-3 h-3 animate-spin" /> : <UploadCloud className="w-3 h-3" />}
                  {locale === 'zh' ? '预检 Google Play' : 'Verify Google Play'}
                </button>
              </div>
              {storePublishOutput && (
                <pre className="p-3 rounded-xl bg-[var(--lc-light-bg)] border border-[var(--lc-light-border)] text-[10px] font-mono text-[var(--lc-light-text)] max-h-40 overflow-auto">
                  {storePublishOutput}
                </pre>
              )}
            </div>

            <div className="rounded-2xl border border-[var(--lc-light-border)] bg-[var(--lc-light-surface)] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Video className="w-4 h-4 text-[var(--lc-light-text)]" />
                  <h4 className="text-sm font-bold text-[var(--lc-light-text)]">
                    {locale === 'zh' ? 'App Preview 宣传视频（MCP #13）' : 'App Preview Video (MCP #13)'}
                  </h4>
                </div>
                <span className="text-[10px] font-mono text-[var(--lc-light-text-muted)]">Omni 1.2 Flash</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-[var(--lc-light-border)] p-0.5 bg-[var(--lc-light-bg)]">
                  {(['720p', '1080p'] as const).map((res) => (
                    <button
                      key={res}
                      type="button"
                      onClick={() => setVideoResolution(res)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition-colors ${
                        videoResolution === res
                          ? 'bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)]'
                          : 'text-[var(--lc-light-text-muted)]'
                      }`}
                    >
                      {res} ({formatCredits(res === '720p' ? PROMO_720P_CENTS : PROMO_1080P_CENTS, locale === 'zh')})
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={videoGenerating}
                  onClick={() => void handleGeneratePreviewVideo()}
                  className="h-8 px-3 rounded-lg bg-[var(--lc-accent)] text-[var(--lc-accent-contrast)] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-50"
                >
                  {videoGenerating ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                  {videoGenerating
                    ? locale === 'zh'
                      ? '生成中...'
                      : 'Generating...'
                    : locale === 'zh'
                      ? '从首屏生成 6s 视频'
                      : 'Generate 6s Preview'}
                </button>
              </div>
              {videoNote && (
                <p className="text-[11px] font-mono text-[var(--lc-light-text-muted)]">{videoNote}</p>
              )}
              {generatedVideoUrl && (
                <div className="space-y-2">
                  <video
                    src={generatedVideoUrl}
                    controls
                    playsInline
                    className="w-full max-h-56 rounded-xl border border-[var(--lc-light-border)] bg-[var(--lc-dark-bg)]"
                  />
                  <a
                    href={generatedVideoUrl}
                    download
                    className="inline-flex items-center gap-1.5 text-xs font-mono underline text-[var(--lc-light-text)]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {locale === 'zh' ? '下载 MP4 预览视频' : 'Download Preview MP4'}
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
