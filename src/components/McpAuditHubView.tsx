import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Globe,
  Loader2,
  Play,
  Rocket,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  ListingProject,
  PlatformId,
  ValidationSummary,
} from '../types/storeListing';
import type { Locale, StudioStrings } from '../i18n/dictionary';
import { buildAuditManifestJson, buildListingPackageJson } from '../utils/storeValidator';

interface McpAuditHubViewProps {
  project: ListingProject;
  validation: ValidationSummary;
  locale: Locale;
  strings: StudioStrings['mcp'];
  onUpdateProject: (updater: (prev: ListingProject) => ListingProject) => void;
}

export const McpAuditHubView: React.FC<McpAuditHubViewProps> = ({
  project,
  validation,
  locale,
  strings,
  onUpdateProject,
}) => {
  const [subTab, setSubTab] = useState<'audit' | 'mcp'>('audit');
  const [platformFilter, setPlatformFilter] = useState<'all' | PlatformId>('all');
  const [onlyIssues, setOnlyIssues] = useState(false);

  // app-ads.txt probe state
  const [probing, setProbing] = useState(false);
  const [probeMsg, setProbeMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // MCP publish & test state
  const [publishing, setPublishing] = useState(false);
  const [mcpEndpoint, setMcpEndpoint] = useState(
    `${typeof window !== 'undefined' ? window.location.origin : ''}/api/mcp/${project.mcpPackageId}`
  );
  const [publishedAt, setPublishedAt] = useState('');
  const [copied, setCopied] = useState(false);
  const [testingTool, setTestingTool] = useState<string | null>(null);
  const [rpcOutput, setRpcOutput] = useState('');
  const [mcpError, setMcpError] = useState('');

  useEffect(() => {
    setMcpEndpoint(
      `${typeof window !== 'undefined' ? window.location.origin : ''}/api/mcp/${project.mcpPackageId}`
    );
    setPublishedAt('');
    setRpcOutput('');
    setMcpError('');
  }, [project.id, project.mcpPackageId]);

  const filteredItems = validation.items.filter((item) => {
    if (platformFilter !== 'all' && item.platform !== platformFilter) return false;
    if (onlyIssues && item.severity === 'PASS') return false;
    return true;
  });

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
    setPublishing(true);
    setMcpError('');
    try {
      const resp = await fetch('/api/mcp/publish', {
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
        [`launchcraft-${project.slug}`]: {
          url: mcpEndpoint,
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
    setTestingTool(toolName);
    setMcpError('');
    try {
      const targetUrl = `/api/mcp/${project.mcpPackageId}`;
      let resp = await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: Date.now(),
          method: 'tools/call',
          params: {
            name: toolName,
            arguments:
              toolName === 'validate_store_compliance'
                ? { platform: 'all' }
                : toolName === 'get_platform_asset_specs'
                  ? { platform: 'apple' }
                  : {},
          },
        }),
      });
      if (resp.status === 404) {
        await handlePublishMcp();
        resp = await fetch(targetUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: Date.now(),
            method: 'tools/call',
            params: { name: toolName, arguments: {} },
          }),
        });
      }
      const json = await resp.json();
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
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B0F19] font-display">
            {strings.title}
          </h1>
          <span
            className={`text-xs font-mono font-bold tabular-nums ${
              validation.readyToSubmit ? 'text-emerald-700' : 'text-red-600'
            }`}
          >
            {validation.readyToSubmit
              ? `GO · ${validation.passCount} PASS`
              : `NO-GO · ${validation.failCount} FAIL`}
          </span>
        </div>

        <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1">
          <button
            type="button"
            onClick={() => setSubTab('audit')}
            className={`h-8 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              subTab === 'audit'
                ? 'bg-[#0B0F19] text-white'
                : 'text-slate-600 hover:text-[#0B0F19]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {strings.auditTitle}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('mcp')}
            className={`h-8 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              subTab === 'mcp'
                ? 'bg-[#0B0F19] text-white'
                : 'text-slate-600 hover:text-[#0B0F19]'
            }`}
          >
            <Rocket className="w-3.5 h-3.5" />
            Web MCP
          </button>
        </div>
      </div>

      {/* SUB-VIEW 1: PRE-FLIGHT COMPLIANCE & APP-ADS.TXT */}
      {subTab === 'audit' && (
        <div className="space-y-5">
          {/* Compact app-ads.txt Root Domain Probe Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
            <Globe className="w-4 h-4 text-[#2563EB] shrink-0" aria-hidden="true" />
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
              className="flex-1 min-w-[220px] h-9 px-3 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-[#2563EB]"
            />
            <button
              type="button"
              disabled={probing}
              onClick={() => void handleProbeAdsTxt()}
              className="h-9 px-3.5 rounded-lg bg-[#0B0F19] hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              {probing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {strings.checkAdsTxt}
            </button>
            {probeMsg && (
              <span
                className={`text-xs font-medium ${
                  probeMsg.ok ? 'text-emerald-700' : 'text-red-600'
                }`}
              >
                {probeMsg.text}
              </span>
            )}
          </div>

          {/* Filter Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1">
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
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-[#0B0F19]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyIssues}
                onChange={(e) => setOnlyIssues(e.target.checked)}
                className="rounded border-slate-300"
              />
              {strings.onlyIssues}
            </label>
          </div>

          {/* Clean Redline Checklist */}
          <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
            {filteredItems.map((item) => (
              <div
                key={item.id}
                className="px-4 py-3 flex items-start gap-3 text-xs"
              >
                {item.severity === 'PASS' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : item.severity === 'WARN' ? (
                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#0B0F19]">
                      {item.rule}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {item.platform} · {item.category}
                    </span>
                  </div>
                  <p className="text-slate-600 mt-0.5">{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB-VIEW 2: LIVE STREAMABLE HTTP WEB MCP */}
      {subTab === 'mcp' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Publish & IDE Config */}
          <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-mono text-slate-500 truncate">
                {mcpEndpoint}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={publishing}
                  onClick={() => void handlePublishMcp()}
                  className="h-9 px-3.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {publishing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Rocket className="w-3.5 h-3.5" />
                  )}
                  {strings.publishCta}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadListingPackage}
                  title="Download standard listing-package.json"
                  className="h-9 px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-[#0B0F19] inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  listing.json
                </button>
                <button
                  type="button"
                  onClick={handleDownloadAuditManifest}
                  title="Download standard audit-manifest.json"
                  className="h-9 px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-[#0B0F19] inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  audit.json
                </button>
                <button
                  type="button"
                  onClick={handleDownloadAppAds}
                  title="Download app-ads.txt"
                  className="h-9 px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-[#0B0F19] inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  app-ads.txt
                </button>
              </div>
            </div>

            {publishedAt && (
              <div className="text-xs text-emerald-700 font-medium">
                {locale === 'zh' ? `已发布 · ${publishedAt}` : `Live · ${publishedAt}`}
              </div>
            )}

            {mcpError && (
              <div className="text-xs text-red-600">{mcpError}</div>
            )}

            <div className="relative">
              <pre className="p-4 rounded-xl bg-[#0B0F19] text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
                {ideConfigJson}
              </pre>
              <button
                type="button"
                onClick={() => void handleCopyConfig()}
                className="absolute top-3 right-3 h-7 px-2.5 rounded-md bg-white/10 hover:bg-white/20 text-white text-[11px] font-medium inline-flex items-center gap-1"
              >
                {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copied ? strings.copied : strings.copyConfig}
              </button>
            </div>
          </div>

          {/* Live JSON-RPC 2.0 Tool Tester */}
          <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap gap-2">
              {[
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
                  className="h-8 px-3 rounded-lg bg-slate-100 hover:bg-[#0B0F19] hover:text-white text-xs font-mono font-medium text-[#0B0F19] inline-flex items-center gap-1.5 transition-colors"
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

            <pre className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-800 h-[220px] overflow-auto leading-relaxed">
              {rpcOutput ||
                (locale === 'zh'
                  ? '点击上方 MCP 工具按钮，实时验证 JSON-RPC 2.0 响应。'
                  : 'Click a tool above to invoke your live JSON-RPC 2.0 MCP endpoint.')}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
