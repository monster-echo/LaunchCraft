import crypto from 'crypto';
import { SignJWT, jwtVerify } from 'jose';

const DSH_USER_CONTEXT_TTL_SECONDS = 5 * 60;

export interface DshUserContext {
  uid: string;
  email?: string;
  name?: string;
  confirmedRender?: boolean;
}

export async function signDshUserContext(
  user: DshUserContext,
  jwtSecret: string
): Promise<string> {
  const key = new TextEncoder().encode(jwtSecret);
  return new SignJWT({
    purpose: 'dsh_user_context',
    email: user.email || '',
    name: user.name || '',
    confirmed_render: Boolean(user.confirmedRender),
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(user.uid)
    .setIssuedAt()
    .setExpirationTime(`${DSH_USER_CONTEXT_TTL_SECONDS}s`)
    .sign(key);
}

export async function verifyDshUserContext(
  token: string,
  jwtSecret: string
): Promise<DshUserContext> {
  const key = new TextEncoder().encode(jwtSecret);
  const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'] });
  const uid = String(payload.sub || '').trim();
  if (!uid || payload.purpose !== 'dsh_user_context') {
    throw new Error('Invalid DSH user context token.');
  }
  return {
    uid,
    email: typeof payload.email === 'string' && payload.email ? payload.email : undefined,
    name: typeof payload.name === 'string' && payload.name ? payload.name : undefined,
    confirmedRender: payload.confirmed_render === true,
  };
}

export function verifySharedSecret(provided: string | undefined, expected: string): boolean {
  const a = String(provided || '').trim();
  const b = String(expected || '').trim();
  if (!a || !b || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

const ALLOWED_COPY_PATCH_KEYS = new Set([
  'headline',
  'subline',
  'title',
  'subtitle',
  'shortDescription',
  'briefIntro',
]);

export interface StudioChoice {
  label: string;
  prompt: string;
  description?: string;
  kind?: 'template' | 'direction' | 'followup';
  templateId?: string;
  palette?: string[];
}

export interface StudioRenderPlanTask {
  id: string;
  label: string;
  platform?: 'apple' | 'google_play' | 'harmonyos';
  targetKind: 'screenshot' | 'icon' | 'feature_graphic' | 'header' | 'search_banner';
  slotIndex: number;
  prompt: string;
  copyPatch?: Record<string, string>;
}

export interface StudioRenderPlan {
  summary: string;
  prompt: string;
  platform?: 'apple' | 'google_play' | 'harmonyos';
  targetKind?: 'screenshot' | 'icon' | 'feature_graphic' | 'header' | 'search_banner';
  slotIndex?: number;
  appName?: string;
  imageSize?: '1K' | '2K' | '4K' | '8K';
  currentImageUrl?: string;
  referenceTemplateImageUrl?: string;
  referenceImageUrls?: string[];
  unitCredits?: number;
  estimatedCredits?: number;
  estimatedUsd?: string;
  balanceCredits?: number;
  balanceUsd?: string;
  copyPatch?: Record<string, string>;
  items?: StudioRenderPlanTask[];
}

function cleanCopyPatchObj(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const next: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (ALLOWED_COPY_PATCH_KEYS.has(k) && typeof v === 'string' && v.trim()) {
      next[k] = v.trim();
    }
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

function stripCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function sanitizeContextValueForDsh(value: unknown): unknown {
  if (typeof value === 'string') {
    if (/^data:/i.test(value.trim()) && value.length > 256) {
      return '';
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .map((item) => sanitizeContextValueForDsh(item))
      .filter((item) => item !== '');
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = sanitizeContextValueForDsh(v);
    }
    return out;
  }
  return value;
}

export function extractCopyPatchAndCleanReply(rawReply: string): {
  reply: string;
  copyPatch?: Record<string, string>;
  renderPlan?: StudioRenderPlan;
  choices?: StudioChoice[];
} {
  let text = String(rawReply || '');

  // 1. Parse <copy_patch> (tolerates missing closing tag if stream truncated)
  let cleanedPatch: Record<string, string> | undefined;
  const copyMatch =
    text.match(/<copy_patch>\s*([\s\S]*?)\s*<\/copy_patch>/i) ||
    text.match(/<copy_patch>\s*(\{[\s\S]*\})\s*$/i);
  if (copyMatch) {
    try {
      cleanedPatch = cleanCopyPatchObj(JSON.parse(stripCodeFence(copyMatch[1])));
    } catch {
      // Ignore malformed JSON
    }
    text = text
      .replace(/<copy_patch>[\s\S]*?<\/copy_patch>/gi, '')
      .replace(/<copy_patch>[\s\S]*$/i, '');
  }

  // 2. Parse <render_plan> (supports both single prompt and multi-item batch plans; tolerates missing closing tag)
  let renderPlan: StudioRenderPlan | undefined;
  const planMatch =
    text.match(/<render_plan>\s*([\s\S]*?)\s*<\/render_plan>/i) ||
    text.match(/<render_plan>\s*(\{[\s\S]*\})\s*$/i);
  if (planMatch) {
    try {
      const parsed = JSON.parse(stripCodeFence(planMatch[1])) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const prompt = typeof parsed.prompt === 'string' ? parsed.prompt.trim() : '';
        const summary = typeof parsed.summary === 'string' ? parsed.summary.trim() : '';
        const rawSize = typeof parsed.imageSize === 'string' ? parsed.imageSize.toUpperCase() : undefined;
        const imageSize =
          rawSize === '1K' || rawSize === '2K' || rawSize === '4K' || rawSize === '8K'
            ? rawSize
            : undefined;
        const validKinds = new Set(['screenshot', 'icon', 'feature_graphic', 'header', 'search_banner']);
        const parsedItems: StudioRenderPlanTask[] = [];
        if (Array.isArray(parsed.items)) {
          for (let i = 0; i < Math.min(6, parsed.items.length); i++) {
            const raw = parsed.items[i];
            if (!raw || typeof raw !== 'object') continue;
            const obj = raw as Record<string, unknown>;
            const itemPrompt = typeof obj.prompt === 'string' ? obj.prompt.trim() : '';
            if (!itemPrompt) continue;
            const rawKind = typeof obj.targetKind === 'string' ? obj.targetKind : 'screenshot';
            const targetKind = (validKinds.has(rawKind) ? rawKind : 'screenshot') as StudioRenderPlanTask['targetKind'];
            const slotIndex =
              typeof obj.slotIndex === 'number' && obj.slotIndex >= 1 && obj.slotIndex <= 5
                ? Math.round(obj.slotIndex)
                : i + 1;
            const rawPlatform = typeof obj.platform === 'string' ? obj.platform : undefined;
            const itemPlatform =
              rawPlatform === 'apple' || rawPlatform === 'google_play' || rawPlatform === 'harmonyos'
                ? rawPlatform
                : undefined;
            parsedItems.push({
              id: `task_${i + 1}`,
              label:
                typeof obj.label === 'string' && obj.label.trim()
                  ? obj.label.trim().slice(0, 60)
                  : targetKind === 'screenshot'
                    ? `第 ${slotIndex} 张截图`
                    : targetKind,
              platform: itemPlatform,
              targetKind,
              slotIndex,
              prompt: itemPrompt,
              copyPatch: cleanCopyPatchObj(obj.copyPatch),
            });
          }
        }
        if (parsedItems.length > 0 || prompt) {
          renderPlan = {
            summary:
              summary ||
              (parsedItems.length > 1
                ? `批量制作共 ${parsedItems.length} 张商店素材`
                : '按方案生成/重绘当前素材'),
            prompt: prompt || parsedItems[0]?.prompt || '',
            imageSize,
            copyPatch: cleanCopyPatchObj(parsed.copyPatch) || cleanedPatch,
            items: parsedItems.length > 0 ? parsedItems : undefined,
          };
        }
      }
    } catch {
      // Ignore malformed JSON
    }
    text = text
      .replace(/<render_plan>[\s\S]*?<\/render_plan>/gi, '')
      .replace(/<render_plan>[\s\S]*$/i, '');
  }

  // 3. Parse <choices>
  let choices: StudioChoice[] | undefined;
  const choicesMatch = text.match(/<choices>\s*([\s\S]*?)\s*<\/choices>/i);
  if (choicesMatch) {
    try {
      const parsed = JSON.parse(stripCodeFence(choicesMatch[1]));
      if (Array.isArray(parsed)) {
        const list: StudioChoice[] = [];
        for (const item of parsed.slice(0, 6)) {
          if (!item || typeof item !== 'object') continue;
          const obj = item as Record<string, unknown>;
          const label = typeof obj.label === 'string' ? obj.label.trim().slice(0, 48) : '';
          const prompt = typeof obj.prompt === 'string' ? obj.prompt.trim().slice(0, 400) : label;
          if (!label || !prompt) continue;
          const rawKind = typeof obj.kind === 'string' ? obj.kind : undefined;
          const kind =
            rawKind === 'template' || rawKind === 'direction' || rawKind === 'followup'
              ? rawKind
              : undefined;
          const palette = Array.isArray(obj.palette)
            ? obj.palette
                .filter((c): c is string => typeof c === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(c.trim()))
                .slice(0, 5)
            : undefined;
          list.push({
            label,
            prompt,
            description:
              typeof obj.description === 'string' && obj.description.trim()
                ? obj.description.trim().slice(0, 80)
                : undefined,
            kind,
            templateId:
              typeof obj.templateId === 'string' && obj.templateId.trim()
                ? obj.templateId.trim().slice(0, 80)
                : undefined,
            palette: palette && palette.length > 0 ? palette : undefined,
          });
        }
        if (list.length > 0) {
          choices = list;
        }
      }
    } catch {
      // Ignore malformed JSON
    }
    text = text.replace(/<choices>[\s\S]*?<\/choices>/gi, '');
  }

  // Strip any dangling unclosed XML/code-fence fragment if the model stopped mid-tag
  text = text
    .replace(/<(?:render_plan|copy_patch|choices)[\s\S]*$/i, '')
    .replace(/```(?:json|xml)?\s*$/i, '')
    .trim();

  return {
    reply: text,
    copyPatch: cleanedPatch,
    renderPlan,
    choices,
  };
}

export interface DshSseEvent {
  event: string;
  data: Record<string, unknown>;
}

export function parseSseEventsFromText(rawSse: string): DshSseEvent[] {
  const events: DshSseEvent[] = [];
  const normalized = rawSse.replace(/\r\n/g, '\n');
  for (const block of normalized.split('\n\n')) {
    const lines = block.split('\n');
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of lines) {
      if (!line || line.startsWith(':')) continue;
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) continue;
    const joined = dataLines.join('\n');
    try {
      const parsed = JSON.parse(joined) as Record<string, unknown>;
      events.push({ event: eventName, data: parsed });
    } catch {
      events.push({ event: eventName, data: { raw: joined } });
    }
  }
  return events;
}

export interface DshBrainChatResult {
  action: 'edit_image' | 'update_copy' | 'both' | 'advice' | 'confirm_render';
  reply: string;
  newImageUrl?: string;
  copyPatch?: Record<string, string>;
  renderPlan?: StudioRenderPlan;
  choices?: StudioChoice[];
  credits?: {
    chargedUsd?: string;
    balanceUsd?: string;
  };
  insufficientCreditsError?: string;
  usage?: Record<string, unknown>;
}

function extractToolPayload(raw: unknown): Record<string, unknown> | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if (obj.structuredContent && typeof obj.structuredContent === 'object') {
      return obj.structuredContent as Record<string, unknown>;
    }
    if (Array.isArray(obj.content)) {
      for (const item of obj.content) {
        if (item && typeof item === 'object' && (item as Record<string, unknown>).type === 'text') {
          const text = String((item as Record<string, unknown>).text || '');
          const parsed = extractToolPayload(text);
          if (parsed) return parsed;
        }
      }
    }
    return obj;
  }
  return null;
}

export function aggregateDshBrainEvents(events: DshSseEvent[]): DshBrainChatResult {
  let streamedText = '';
  let finalResponse = '';
  let newImageUrl: string | undefined;
  let credits: { chargedUsd?: string; balanceUsd?: string } | undefined;
  let insufficientCreditsError: string | undefined;
  let usage: Record<string, unknown> | undefined;
  let fatalError: string | undefined;
  let finishReason: string | undefined;

  for (const ev of events) {
    if (ev.event === 'text_delta' && typeof ev.data.delta === 'string') {
      streamedText += ev.data.delta;
    } else if (ev.event === 'usage') {
      usage = ev.data;
    } else if (ev.event === 'error' && typeof ev.data.message === 'string') {
      fatalError = ev.data.message;
    } else if (ev.event === 'turn/end' && ev.data.reason && typeof ev.data.reason === 'object') {
      const reasonObj = ev.data.reason as Record<string, unknown>;
      if (reasonObj.kind === 'error') {
        const errObj =
          reasonObj.error && typeof reasonObj.error === 'object'
            ? (reasonObj.error as Record<string, unknown>)
            : reasonObj;
        const msg = typeof errObj.message === 'string' ? errObj.message : JSON.stringify(reasonObj);
        if (msg) fatalError = msg;
      }
    } else if (ev.event === 'tool_result') {
      const payload = extractToolPayload(ev.data.result);
      if (payload) {
        if (typeof payload.imageUrl === 'string' && payload.imageUrl.startsWith('/generated/')) {
          newImageUrl = payload.imageUrl;
        }
        if (payload.credits && typeof payload.credits === 'object') {
          const c = payload.credits as Record<string, unknown>;
          credits = {
            chargedUsd: typeof c.chargedUsd === 'string' ? c.chargedUsd : undefined,
            balanceUsd: typeof c.balanceUsd === 'string' ? c.balanceUsd : undefined,
          };
        }
        if (payload.code === 'INSUFFICIENT_CREDITS' && typeof payload.message === 'string') {
          insufficientCreditsError = payload.message;
        }
      } else if (
        ev.data.ok === false &&
        typeof ev.data.result === 'string' &&
        ev.data.result.includes('Insufficient LaunchCraft credits')
      ) {
        insufficientCreditsError = ev.data.result;
      }
    } else if (ev.event === 'done') {
      if (typeof ev.data.finish_reason === 'string' && ev.data.finish_reason.trim()) {
        finishReason = ev.data.finish_reason.trim();
      }
      if (typeof ev.data.error === 'string' && ev.data.error.trim()) {
        fatalError = fatalError || ev.data.error.trim();
      } else if (finishReason === 'error' && !fatalError) {
        fatalError = 'dsh-brain turn terminated with error';
      }
      if (typeof ev.data.final_response === 'string' && ev.data.final_response.trim()) {
        finalResponse = ev.data.final_response;
      }
    }
  }

  if (fatalError && !finalResponse && !streamedText && !newImageUrl) {
    throw new Error(`dsh-brain error: ${fatalError}`);
  }

  const rawText =
    finalResponse.trim().length >= streamedText.trim().length
      ? finalResponse || streamedText
      : streamedText;
  if (!rawText.trim() && !newImageUrl && !insufficientCreditsError) {
    throw new Error(
      `dsh-brain returned an empty response (finish_reason=${finishReason || 'unknown'}).`
    );
  }
  const { reply, copyPatch, renderPlan, choices } = extractCopyPatchAndCleanReply(rawText);
  const hasImage = Boolean(newImageUrl);
  const hasCopy = Boolean(copyPatch && Object.keys(copyPatch).length > 0);
  const action: DshBrainChatResult['action'] = hasImage && hasCopy
    ? 'both'
    : hasImage
      ? 'edit_image'
      : renderPlan
        ? 'confirm_render'
        : hasCopy
          ? 'update_copy'
          : 'advice';

  return {
    action,
    reply,
    newImageUrl,
    copyPatch: renderPlan ? undefined : copyPatch,
    renderPlan,
    choices,
    credits,
    insufficientCreditsError,
    usage,
  };
}

export async function callDshBrainStudioChat(params: {
  brainUrl: string;
  projectId: string;
  appSecret: string;
  userContextJwt: string;
  userId: string;
  sessionId: string;
  message: string;
  context: Record<string, unknown>;
  timeZone?: string;
}): Promise<DshBrainChatResult> {
  const endpoint = `${params.brainUrl.replace(/\/+$/, '')}/v1/projects/${encodeURIComponent(
    params.projectId
  )}/chat/stream`;

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.appSecret}`,
      'X-User-Context': params.userContextJwt,
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify({
      session_id: params.sessionId,
      user_id: params.userId,
      message: params.message,
      context: sanitizeContextValueForDsh(params.context),
      time_zone: params.timeZone || 'Asia/Shanghai',
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`dsh-brain HTTP ${resp.status}: ${errText.slice(0, 300)}`);
  }

  const sseText = await resp.text();
  const events = parseSseEventsFromText(sseText);
  return aggregateDshBrainEvents(events);
}

/**
 * Dedicated curated MCP tool definitions exposed exclusively to `dsh.0x2a.top`
 * at `POST /api/dsh/mcp` (separate from the public user-facing `/api/mcp`).
 */
export const DSH_MCP_TOOL_DEFS = [
  {
    name: 'studio_render_visual',
    description:
      'Render or edit a store visual using Nano Banana 3 (requires explicit user confirmation; returns CONFIRMATION_REQUIRED with exact credit estimate when confirmedRender is false).',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'Detailed visual generation or editing prompt for Nano Banana 3.',
        },
        platform: {
          type: 'string',
          enum: ['apple', 'google_play', 'harmonyos'],
          default: 'apple',
        },
        targetKind: {
          type: 'string',
          enum: ['screenshot', 'icon', 'feature_graphic', 'header', 'search_banner'],
          default: 'screenshot',
        },
        slotIndex: { type: 'number', default: 1 },
        appName: { type: 'string', default: 'App' },
        currentImageUrl: {
          type: 'string',
          description: 'Existing canvas image URL from [SessionContext] when editing; omit or empty for brand-new generation.',
        },
        referenceTemplateImageUrl: {
          type: 'string',
          description: 'Optional style reference image URL from [SessionContext].',
        },
        referenceImageUrls: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional user-uploaded reference image URLs from [SessionContext].',
        },
        imageSize: {
          type: 'string',
          enum: ['1K', '2K', '4K', '8K'],
          default: '1K',
        },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'search_store_templates',
    description:
      'Search curated and live top-chart App Store & Google Play templates for visual inspiration (FREE).',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        sector: { type: 'string', enum: ['all', 'game', 'app'], default: 'all' },
        limit: { type: 'number', default: 6 },
      },
    },
  },
  {
    name: 'get_template_teardown',
    description:
      'Inspect a specific template teardown including palette, copyStrategy, and 5-slot composition blueprints (FREE).',
    inputSchema: {
      type: 'object',
      properties: {
        templateId: { type: 'string' },
      },
      required: ['templateId'],
    },
  },
  {
    name: 'get_platform_asset_specs',
    description:
      'Return exact pixel dimensions, safe zones, and rejection redlines for apple, google_play, or harmonyos (FREE).',
    inputSchema: {
      type: 'object',
      properties: {
        platform: { type: 'string', enum: ['apple', 'google_play', 'harmonyos'] },
      },
      required: ['platform'],
    },
  },
  {
    name: 'reframe_store_visual',
    description:
      'Outpaint and reframe an existing store visual to another aspect ratio (requires user confirmation).',
    inputSchema: {
      type: 'object',
      properties: {
        userImageUrl: { type: 'string' },
        targetAspectRatio: { type: 'string', enum: ['9:16', '3:4', '16:9', '1:1'] },
        imageSize: { type: 'string', enum: ['1K', '2K', '4K', '8K'] },
        appName: { type: 'string' },
        platform: { type: 'string', enum: ['apple', 'google_play', 'harmonyos'] },
        visualTrack: { type: 'string', enum: ['game_popout', 'app_editorial'] },
      },
      required: ['userImageUrl', 'targetAspectRatio'],
    },
  },
  {
    name: 'decompose_visual_layers',
    description:
      'Split an existing store screenshot into separate full-canvas PNG layers (requires user confirmation).',
    inputSchema: {
      type: 'object',
      properties: {
        userImageUrl: { type: 'string' },
        platform: { type: 'string', enum: ['apple', 'google_play', 'harmonyos'] },
        aspectRatio: { type: 'string', enum: ['1:1', '9:16', '16:9', '3:4'] },
        imageSize: { type: 'string', enum: ['1K', '2K', '4K'] },
        mode: { type: 'string', enum: ['layers', 'cutout'] },
      },
      required: ['userImageUrl'],
    },
  },
  {
    name: 'get_account_credits',
    description:
      'Check the current signed-in user credit balance and per-tool pricing (FREE).',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
] as const;
