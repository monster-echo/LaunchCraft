import type { RealStoreListingSnapshot, StoreRegion } from '../types/storeListing';

export const SUPPORTED_STORE_REGIONS: StoreRegion[] = ['us', 'cn', 'jp', 'gb'];

export function normalizeStoreRegion(raw?: string): StoreRegion {
  const lower = String(raw || 'us').trim().toLowerCase();
  if (lower === 'cn' || lower === 'zh' || lower === 'zh-cn') return 'cn';
  if (lower === 'jp' || lower === 'ja') return 'jp';
  if (lower === 'gb' || lower === 'uk') return 'gb';
  return 'us';
}

export interface ParsedStoreTarget {
  source: 'app_store' | 'google_play';
  storeId: string;
  country?: StoreRegion;
}

/**
 * Parse an Apple App Store URL, Google Play URL, or raw Apple numeric ID.
 * Examples:
 * - https://apps.apple.com/us/app/royal-match/id1482155847
 * - https://apps.apple.com/cn/app/id1232780281
 * - id1482155847 / 1482155847
 * - https://play.google.com/store/apps/details?id=com.dreamgames.royalmatch&hl=en&gl=US
 */
export function parseStoreUrlOrId(raw: string): ParsedStoreTarget | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;

  // Bare numeric Apple App ID or id123456
  const bareApple = /^(?:id)?(\d{6,14})$/i.exec(trimmed);
  if (bareApple) {
    return { source: 'app_store', storeId: bareApple[1] };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();

  // Apple App Store
  if (host === 'apps.apple.com' || host === 'itunes.apple.com') {
    const idMatch = /\/id(\d{6,14})(?:[/?#]|$)/i.exec(parsed.pathname) ||
      (parsed.searchParams.get('id') && /^\d{6,14}$/.test(parsed.searchParams.get('id') || '')
        ? [parsed.searchParams.get('id')!, parsed.searchParams.get('id')!]
        : null);
    if (!idMatch) return null;

    const pathSegments = parsed.pathname.split('/').filter(Boolean);
    const maybeCountry = pathSegments[0]?.toLowerCase();
    const country =
      maybeCountry && SUPPORTED_STORE_REGIONS.includes(maybeCountry as StoreRegion)
        ? (maybeCountry as StoreRegion)
        : undefined;

    return {
      source: 'app_store',
      storeId: idMatch[1],
      country,
    };
  }

  // Google Play Store
  if (host === 'play.google.com') {
    const pkgId = parsed.searchParams.get('id')?.trim() || '';
    if (!/^[a-zA-Z0-9_]+(\.[a-zA-Z0-9_]+)+$/.test(pkgId)) {
      return null;
    }
    const gl = parsed.searchParams.get('gl');
    const country = gl ? normalizeStoreRegion(gl) : undefined;
    return {
      source: 'google_play',
      storeId: pkgId,
      country,
    };
  }

  return null;
}

export interface ItunesLookupItem {
  trackId?: number;
  bundleId?: string;
  trackName?: string;
  artistName?: string;
  primaryGenreName?: string;
  genres?: string[];
  averageUserRating?: number;
  userRatingCount?: number;
  version?: string;
  formattedPrice?: string;
  contentAdvisoryRating?: string;
  description?: string;
  releaseNotes?: string;
  artworkUrl512?: string;
  artworkUrl100?: string;
  screenshotUrls?: string[];
  ipadScreenshotUrls?: string[];
  trackViewUrl?: string;
}

export function normalizeItunesListing(
  item: ItunesLookupItem,
  country: StoreRegion
): RealStoreListingSnapshot {
  const iconRaw = item.artworkUrl512 || item.artworkUrl100 || '';
  const highResIcon = iconRaw.replace(/\/\d+x\d+bb\./, '/512x512bb.');
  const screenshots = Array.isArray(item.screenshotUrls)
    ? item.screenshotUrls.filter((u): u is string => typeof u === 'string' && u.startsWith('https://')).slice(0, 8)
    : [];
  const ipadScreenshots = Array.isArray(item.ipadScreenshotUrls)
    ? item.ipadScreenshotUrls.filter((u): u is string => typeof u === 'string' && u.startsWith('https://')).slice(0, 6)
    : [];

  return {
    source: 'app_store',
    storeId: String(item.trackId || ''),
    bundleId: item.bundleId || undefined,
    country,
    storeUrl:
      item.trackViewUrl ||
      `https://apps.apple.com/${country}/app/id${item.trackId || ''}`,
    trackName: item.trackName || 'App Store App',
    developer: item.artistName || 'Developer',
    primaryGenre: item.primaryGenreName || 'App',
    genres: Array.isArray(item.genres) ? item.genres.slice(0, 4) : undefined,
    rating:
      typeof item.averageUserRating === 'number'
        ? Number(item.averageUserRating.toFixed(1))
        : undefined,
    ratingCount:
      typeof item.userRatingCount === 'number' ? item.userRatingCount : undefined,
    version: item.version || undefined,
    priceLabel: item.formattedPrice || 'Free',
    ageRating: item.contentAdvisoryRating || undefined,
    description: (item.description || '').trim(),
    releaseNotes: (item.releaseNotes || '').trim() || undefined,
    iconUrl: highResIcon,
    screenshots,
    ipadScreenshots: ipadScreenshots.length > 0 ? ipadScreenshots : undefined,
    fetchedAtIso: new Date().toISOString(),
  };
}

/**
 * Extract real store metadata & screenshot URLs from a Google Play public HTML page.
 */
export function parseGooglePlayHtml(
  html: string,
  packageId: string,
  country: StoreRegion
): RealStoreListingSnapshot | null {
  const decodeHtml = (s: string) =>
    s
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .trim();

  // 1. Try JSON-LD SoftwareApplication block (most reliable on Play Store)
  let trackName = '';
  let developer = '';
  let primaryGenre = 'App';
  let description = '';
  let iconUrl = '';
  let rating: number | undefined;
  let ratingCount: number | undefined;
  let priceLabel = 'Free';

  const ldMatches = html.matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );
  for (const m of ldMatches) {
    try {
      const parsed = JSON.parse(m[1].trim()) as Record<string, unknown>;
      if (parsed['@type'] === 'SoftwareApplication') {
        trackName = String(parsed.name || '');
        description = String(parsed.description || '');
        primaryGenre = String(parsed.applicationCategory || 'App');
        iconUrl = String(parsed.image || '');
        const author = parsed.author as { name?: string } | undefined;
        developer = String(author?.name || '');
        const agg = parsed.aggregateRating as {
          ratingValue?: string | number;
          ratingCount?: string | number;
        } | undefined;
        if (agg?.ratingValue) {
          const r = Number(agg.ratingValue);
          if (!Number.isNaN(r)) rating = Number(r.toFixed(1));
        }
        if (agg?.ratingCount) {
          const c = Number(String(agg.ratingCount).replace(/,/g, ''));
          if (!Number.isNaN(c)) ratingCount = c;
        }
        const offers = parsed.offers as { price?: string | number }[] | { price?: string | number } | undefined;
        const firstOffer = Array.isArray(offers) ? offers[0] : offers;
        if (firstOffer && Number(firstOffer.price) > 0) {
          priceLabel = `$${firstOffer.price}`;
        }
        break;
      }
    } catch {
      // ignore malformed ld+json blocks
    }
  }

  // Fallback to og:title / og:image / og:description
  if (!trackName) {
    const ogTitle = /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i.exec(html);
    if (ogTitle) {
      trackName = decodeHtml(ogTitle[1]).replace(/\s*-\s*Apps on Google Play$/i, '').trim();
    }
  }
  if (!description) {
    const ogDesc = /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i.exec(html);
    if (ogDesc) description = decodeHtml(ogDesc[1]);
  }
  if (!iconUrl) {
    const ogImg = /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i.exec(html);
    if (ogImg) iconUrl = decodeHtml(ogImg[1]);
  }

  if (!trackName) return null;

  // Extract unique Play CDN screenshot URLs (play-lh.googleusercontent.com)
  const seen = new Set<string>();
  const screenshots: string[] = [];
  const imgRegex = /https:\/\/play-lh\.googleusercontent\.com\/[A-Za-z0-9_-]{20,}(?:=w\d+-h\d+(?:-rw)?)?/g;
  const matches = html.match(imgRegex) || [];
  const normalizedIconBase = iconUrl.split('=')[0];

  for (const rawUrl of matches) {
    const base = rawUrl.split('=')[0];
    if (!base || base === normalizedIconBase || seen.has(base)) continue;
    // Prefer URLs that carry screenshot sizing hints (=w526-h296, =w2560-h1440, etc.)
    if (rawUrl.includes('=w') || screenshots.length < 6) {
      seen.add(base);
      screenshots.push(`${base}=w1080-h1920-rw`);
      if (screenshots.length >= 6) break;
    }
  }

  return {
    source: 'google_play',
    storeId: packageId,
    bundleId: packageId,
    country,
    storeUrl: `https://play.google.com/store/apps/details?id=${encodeURIComponent(packageId)}`,
    trackName,
    developer: developer || 'Google Play Developer',
    primaryGenre: primaryGenre.replace(/^GAME_/, 'Game · ').replace(/_/g, ' '),
    rating,
    ratingCount,
    priceLabel,
    description,
    iconUrl: normalizedIconBase ? `${normalizedIconBase}=s512` : iconUrl,
    screenshots,
    fetchedAtIso: new Date().toISOString(),
  };
}

/**
 * Trusted remote image hosts allowed for server-side reference image fetch (SSRF guard).
 */
export function isTrustedStoreImageUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host.endsWith('.mzstatic.com') ||
      host === 'play-lh.googleusercontent.com' ||
      host.endsWith('.googleusercontent.com') ||
      host === 'raw.githubusercontent.com' ||
      host === 'user-images.githubusercontent.com'
    );
  } catch {
    return false;
  }
}
