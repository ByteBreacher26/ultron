import "server-only";
import type { IntegrationMode } from "@/lib/types";

export type NewsCategory = "cyber" | "tech";
export type NewsFocus = "all" | NewsCategory;

export interface TechNewsItem {
  category: NewsCategory;
  title: string;
  url: string;
  publishedAt: string;
}

const CACHE_TTL_MS = 30 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;

const CYBER_FEEDS = [
  "https://feeds.feedburner.com/TheHackersNews",
  "https://www.bleepingcomputer.com/feed/",
] as const;

const DEMO_NEWS: TechNewsItem[] = [
  {
    category: "cyber",
    title: "Critical Zero-Day Flaw Patched in Enterprise VPN Appliances",
    url: "https://thehackernews.com/",
    publishedAt: new Date().toISOString(),
  },
  {
    category: "cyber",
    title: "New Phishing Campaign Targets Cloud Developer Tokens via Fake CI Alerts",
    url: "https://www.bleepingcomputer.com/",
    publishedAt: new Date().toISOString(),
  },
  {
    category: "tech",
    title: "Open-Weight Reasoning Models Show Major Gains on Coding Benchmarks",
    url: "https://news.ycombinator.com/",
    publishedAt: new Date().toISOString(),
  },
  {
    category: "tech",
    title: "Next-Gen WebAssembly Runtime Cuts Cold-Start Latency in Edge Workers",
    url: "https://news.ycombinator.com/",
    publishedAt: new Date().toISOString(),
  },
];

let cachedAt = 0;
let cachedItems: TechNewsItem[] | null = null;
let cachedMode: IntegrationMode = "demo";

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .trim();
}

function extractTag(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return match ? decodeXmlEntities(match[1]) : "";
}

function extractLink(block: string): string {
  const textLink = extractTag(block, "link");
  if (textLink && /^https?:\/\//i.test(textLink)) return textLink;
  const hrefMatch = block.match(/<link[^>]+href=["']([^"']+)["'][^>]*\/?>/i);
  return hrefMatch ? decodeXmlEntities(hrefMatch[1]) : "";
}

async function fetchHackerNewsTop(): Promise<TechNewsItem[]> {
  try {
    const res = await fetch("https://hacker-news.firebaseio.com/v0/topstories.json", {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) return [];
    const ids = (await res.json()) as number[];
    const topIds = Array.isArray(ids) ? ids.slice(0, 8) : [];
    const items = await Promise.all(
      topIds.map(async (id) => {
        try {
          const itemRes = await fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, {
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
            cache: "no-store",
          });
          if (!itemRes.ok) return null;
          const data = (await itemRes.json()) as {
            title?: string;
            url?: string;
            time?: number;
          };
          if (!data?.title) return null;
          return {
            category: "tech" as const,
            title: data.title.trim(),
            url: data.url ?? `https://news.ycombinator.com/item?id=${id}`,
            publishedAt: data.time ? new Date(data.time * 1000).toISOString() : new Date().toISOString(),
          };
        } catch {
          return null;
        }
      }),
    );
    return items.filter((x): x is NonNullable<typeof x> => Boolean(x)).slice(0, 6);
  } catch {
    return [];
  }
}

async function fetchCyberFeed(feedUrl: string): Promise<TechNewsItem[]> {
  try {
    const res = await fetch(feedUrl, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: "no-store",
      headers: { "User-Agent": "ULTRON-TechNews/1.0" },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const blocks = xml.match(/<(?:item|entry)\b[\s\S]*?<\/(?:item|entry)>/gi) ?? [];
    const parsed: TechNewsItem[] = [];
    for (const block of blocks.slice(0, 6)) {
      const title = extractTag(block, "title");
      const url = extractLink(block);
      const rawDate =
        extractTag(block, "pubDate") ||
        extractTag(block, "published") ||
        extractTag(block, "updated");
      const parsedDate = rawDate ? new Date(rawDate) : new Date();
      const publishedAt = Number.isNaN(parsedDate.getTime())
        ? new Date().toISOString()
        : parsedDate.toISOString();
      if (title && url) {
        parsed.push({ category: "cyber", title, url, publishedAt });
      }
    }
    return parsed;
  } catch {
    return [];
  }
}

export async function getTechNews(
  focus: NewsFocus = "all",
): Promise<{ mode: IntegrationMode; items: TechNewsItem[] }> {
  const now = Date.now();
  if (cachedItems && now - cachedAt < CACHE_TTL_MS) {
    const filtered =
      focus === "all" ? cachedItems : cachedItems.filter((item) => item.category === focus);
    return { mode: cachedMode, items: filtered };
  }

  const [techItems, cyberFeedResults] = await Promise.all([
    fetchHackerNewsTop(),
    Promise.all(CYBER_FEEDS.map((url) => fetchCyberFeed(url))),
  ]);

  const cyberItems = cyberFeedResults.flat().slice(0, 6);
  const combined = [...cyberItems, ...techItems.slice(0, 6)];

  if (combined.length === 0) {
    cachedItems = DEMO_NEWS;
    cachedMode = "demo";
  } else {
    cachedItems = combined;
    cachedMode = "live";
  }
  cachedAt = now;

  const filtered =
    focus === "all" ? cachedItems : cachedItems.filter((item) => item.category === focus);
  return { mode: cachedMode, items: filtered };
}
