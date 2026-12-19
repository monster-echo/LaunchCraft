import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { normalizeItunesListing, type ItunesLookupItem } from '../src/utils/storeListingParser';
import { REAL_BENCHMARK_TEMPLATES } from '../src/data/realTemplates';
import type { RealStoreListingSnapshot, StoreRegion } from '../src/types/storeListing';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, '..', 'src', 'data', 'liveCatalogSnapshots.json');

interface FeedConfig {
  country: StoreRegion;
  url: string;
  chartLabel: string;
}

const FEEDS: FeedConfig[] = [
  {
    country: 'us',
    url: 'https://rss.marketingtools.apple.com/api/v2/us/apps/top-free/100/apps.json',
    chartLabel: 'US Top Free',
  },
  {
    country: 'us',
    url: 'https://rss.marketingtools.apple.com/api/v2/us/apps/top-paid/100/apps.json',
    chartLabel: 'US Top Paid',
  },
  {
    country: 'cn',
    url: 'https://rss.marketingtools.apple.com/api/v2/cn/apps/top-free/100/apps.json',
    chartLabel: 'CN Top Free',
  },
  {
    country: 'gb',
    url: 'https://rss.marketingtools.apple.com/api/v2/gb/apps/top-free/50/apps.json',
    chartLabel: 'GB Top Free',
  },
];

const NICHE_SEARCHES: Array<{ term: string; country: StoreRegion; label: string }> = [
  { term: 'puzzle game', country: 'us', label: 'Top Puzzle Games' },
  { term: 'match 3 game', country: 'us', label: 'Top Match-3 Games' },
  { term: 'screw puzzle', country: 'us', label: 'Top Screw Games' },
  { term: 'strategy game', country: 'us', label: 'Top Strategy Games' },
  { term: 'merge game', country: 'us', label: 'Top Merge Games' },
  { term: 'action rpg', country: 'us', label: 'Top Action & RPG' },
  { term: 'casual game', country: 'us', label: 'Top Casual Games' },
  { term: 'simulation tycoon game', country: 'us', label: 'Top Simulation Games' },
  { term: 'racing car game', country: 'us', label: 'Top Racing Games' },
  { term: 'card solitaire game', country: 'us', label: 'Top Card & Board Games' },
  { term: 'tower defense game', country: 'us', label: 'Top Defense Games' },
  { term: 'word trivia game', country: 'us', label: 'Top Word Games' },
  { term: 'ai productivity', country: 'us', label: 'Top AI & Productivity' },
  { term: 'photo video editor', country: 'us', label: 'Top Photo & Video' },
  { term: 'fitness meditation', country: 'us', label: 'Top Health & Wellness' },
  { term: 'finance budget', country: 'us', label: 'Top Finance' },
];

async function fetchChartIds(
  feed: FeedConfig
): Promise<{ id: string; rank: number; chart: string; country: StoreRegion }[]> {
  try {
    const resp = await fetch(feed.url, {
      headers: { 'User-Agent': 'LaunchCraft-Catalog-Sync/1.0' },
      signal: AbortSignal.timeout(12_000),
    });
    if (!resp.ok) return [];
    const json = (await resp.json()) as {
      feed?: { results?: Array<{ id?: string }> };
    };
    const results = json.feed?.results || [];
    const out: { id: string; rank: number; chart: string; country: StoreRegion }[] = [];
    results.forEach((item, idx) => {
      const id = String(item?.id || '').trim();
      if (/^\d{6,14}$/.test(id)) {
        out.push({ id, rank: idx + 1, chart: feed.chartLabel, country: feed.country });
      }
    });
    return out;
  } catch {
    return [];
  }
}

async function fetchNicheSearch(cfg: {
  term: string;
  country: StoreRegion;
  label: string;
}): Promise<Array<{ chart: string; rank: number; listing: RealStoreListingSnapshot }>> {
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(cfg.term)}&country=${cfg.country}&entity=software&limit=25`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'LaunchCraft-Catalog-Sync/1.0' },
      signal: AbortSignal.timeout(12_000),
    });
    if (!resp.ok) return [];
    const json = (await resp.json()) as { results?: ItunesLookupItem[] };
    const out: Array<{ chart: string; rank: number; listing: RealStoreListingSnapshot }> = [];
    (json.results || []).forEach((item, idx) => {
      if (!item.trackId || !item.trackName) return;
      const normalized = normalizeItunesListing(item, cfg.country);
      if (
        normalized.screenshots.length >= 3 &&
        normalized.iconUrl &&
        (normalized.rating || 0) >= 4.2 &&
        (normalized.ratingCount || 0) >= 500
      ) {
        out.push({ chart: cfg.label, rank: idx + 1, listing: normalized });
      }
    });
    return out;
  } catch {
    return [];
  }
}

async function lookupBatch(
  ids: string[],
  country: StoreRegion
): Promise<RealStoreListingSnapshot[]> {
  const out: RealStoreListingSnapshot[] = [];
  const chunkSize = 80;
  for (let i = 0; i < ids.length; i += chunkSize) {
    const chunk = ids.slice(i, i + chunkSize);
    const url = `https://itunes.apple.com/lookup?id=${chunk.join(',')}&country=${country}&entity=software`;
    try {
      const resp = await fetch(url, {
        headers: { 'User-Agent': 'LaunchCraft-Catalog-Sync/1.0' },
        signal: AbortSignal.timeout(15_000),
      });
      if (!resp.ok) continue;
      const json = (await resp.json()) as { results?: ItunesLookupItem[] };
      for (const item of json.results || []) {
        if (!item.trackId || !item.trackName) continue;
        const normalized = normalizeItunesListing(item, country);
        if (normalized.screenshots.length >= 2 && normalized.iconUrl) {
          out.push(normalized);
        }
      }
    } catch {
      // continue next chunk
    }
  }
  return out;
}

async function main() {
  console.log('Fetching official Apple Marketing Tools Top Charts + Niche Leaders...');
  const [chartEntriesNested, nicheEntriesNested] = await Promise.all([
    Promise.all(FEEDS.map(fetchChartIds)),
    Promise.all(NICHE_SEARCHES.map(fetchNicheSearch)),
  ]);

  const flagshipIds = new Set<string>(
    REAL_BENCHMARK_TEMPLATES.map((t) => t.appleAppId).filter((id): id is string => Boolean(id))
  );
  const chartByCountry: Record<StoreRegion, Map<string, { rank: number; chart: string }>> = {
    us: new Map(),
    cn: new Map(),
    jp: new Map(),
    gb: new Map(),
  };

  for (const item of chartEntriesNested.flat()) {
    if (flagshipIds.has(item.id)) continue;
    const map = chartByCountry[item.country];
    const existing = map.get(item.id);
    if (!existing || item.rank < existing.rank) {
      map.set(item.id, { rank: item.rank, chart: item.chart });
    }
  }

  // Deduplicate across countries (US preferred for global apps, CN unique apps preserved)
  const seenGlobal = new Set<string>(flagshipIds);
  for (const id of chartByCountry.us.keys()) seenGlobal.add(id);
  for (const id of Array.from(chartByCountry.gb.keys())) {
    if (seenGlobal.has(id)) chartByCountry.gb.delete(id);
    else seenGlobal.add(id);
  }
  for (const id of Array.from(chartByCountry.cn.keys())) {
    if (seenGlobal.has(id)) chartByCountry.cn.delete(id);
    else seenGlobal.add(id);
  }

  const [usListings, cnListings, gbListings] = await Promise.all([
    lookupBatch(Array.from(chartByCountry.us.keys()), 'us'),
    lookupBatch(Array.from(chartByCountry.cn.keys()), 'cn'),
    lookupBatch(Array.from(chartByCountry.gb.keys()), 'gb'),
  ]);

  const finalMap = new Map<
    string,
    { chart: string; rank: number; listing: RealStoreListingSnapshot }
  >();

  const pushListing = (
    listing: RealStoreListingSnapshot,
    chart: string,
    rank: number
  ) => {
    if (flagshipIds.has(listing.storeId) || finalMap.has(listing.storeId)) return;
    finalMap.set(listing.storeId, { chart, rank, listing });
  };

  for (const l of usListings) {
    const m = chartByCountry.us.get(l.storeId);
    if (m) pushListing(l, m.chart, m.rank);
  }
  for (const l of cnListings) {
    const m = chartByCountry.cn.get(l.storeId);
    if (m) pushListing(l, m.chart, m.rank);
  }
  for (const l of gbListings) {
    const m = chartByCountry.gb.get(l.storeId);
    if (m) pushListing(l, m.chart, m.rank);
  }
  for (const entry of nicheEntriesNested.flat()) {
    pushListing(entry.listing, entry.chart, entry.rank + 50);
  }

  const sorted = Array.from(finalMap.values()).sort(
    (a, b) => a.rank - b.rank || (b.listing.ratingCount || 0) - (a.listing.ratingCount || 0)
  );

  const allGames = sorted.filter((c) => /game|游戏/i.test(c.listing.primaryGenre));
  const allApps = sorted.filter((c) => !/game|游戏/i.test(c.listing.primaryGenre));
  const selected = [...allGames.slice(0, 120), ...allApps.slice(0, 120)];
  const compactCatalog = selected.map((entry) => ({
    chart: entry.chart,
    rank: entry.rank,
    listing: {
      ...entry.listing,
      description: entry.listing.description.slice(0, 650),
      releaseNotes: entry.listing.releaseNotes?.slice(0, 220),
      screenshots: entry.listing.screenshots.slice(0, 5),
      ipadScreenshots: undefined,
    },
  }));

  fs.writeFileSync(OUT_FILE, JSON.stringify(compactCatalog, null, 2), 'utf-8');
  const games = compactCatalog.filter((c) => /game|游戏/i.test(c.listing.primaryGenre)).length;
  console.log(
    `Saved ${compactCatalog.length} real published app snapshots (${games} games, ${compactCatalog.length - games} apps) to ${OUT_FILE}`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
