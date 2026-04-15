import { logger } from "./logger";

export type BotMode = "google" | "bing" | "social" | "mixed";

export interface BotSession {
  id: string;
  status: "idle" | "running" | "stopped" | "completed";
  targetUrl: string;
  totalVisits: number;
  completedVisits: number;
  successfulVisits: number;
  failedVisits: number;
  mode: string;
  startedAt: string | null;
  stoppedAt: string | null;
  delayMin: number;
  delayMax: number;
  keywords: string[];
}

export interface VisitLog {
  id: number;
  sessionId: string;
  visitNumber: number;
  targetUrl: string;
  statusCode: number | null;
  success: boolean;
  userAgent: string;
  responseTime: number | null;
  timestamp: string;
  errorMessage: string | null;
  mode: string;
  keyword: string | null;
  source: string;
}

// ── User Agents ─────────────────────────────────────────────────────────────
const USER_AGENTS = [
  // Chrome Windows
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
  // Chrome Mac
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  // Firefox
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14.4; rv:125.0) Gecko/20100101 Firefox/125.0",
  // Safari
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Safari/605.1.15",
  // Edge
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0",
  // Mobile Chrome (Android)
  "Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.6367.82 Mobile Safari/537.36",
  "Mozilla/5.0 (Linux; Android 13; Samsung Galaxy S23) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36",
  // Mobile Safari (iPhone)
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Mobile/15E148 Safari/604.1",
  // Tablet
  "Mozilla/5.0 (iPad; CPU OS 17_4_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Mobile/15E148 Safari/604.1",
];

// ── Accept-Language pools ────────────────────────────────────────────────────
const ACCEPT_LANGS = [
  "en-US,en;q=0.9",
  "en-IN,en;q=0.9,hi;q=0.8",
  "en-GB,en;q=0.9",
  "hi-IN,hi;q=0.9,en-US;q=0.8,en;q=0.7",
  "en-AU,en;q=0.9",
  "en-CA,en;q=0.9,fr;q=0.8",
];

// ── Referrer builders — NEVER touches Google/Bing servers ───────────────────
function buildGoogleReferrer(keyword: string): string {
  const q = encodeURIComponent(keyword);
  return `https://www.google.com/search?q=${q}&rlz=1C1GCEU&oq=${q}&sourceid=chrome&ie=UTF-8`;
}

function buildBingReferrer(keyword: string): string {
  const q = encodeURIComponent(keyword);
  return `https://www.bing.com/search?q=${q}&form=QBLH&sp=-1`;
}

function buildDDGReferrer(keyword: string): string {
  const q = encodeURIComponent(keyword);
  return `https://duckduckgo.com/?q=${q}&t=h_&ia=web`;
}

const SOCIAL_REFERRERS = [
  "https://www.facebook.com/",
  "https://t.co/",
  "https://www.instagram.com/",
  "https://www.linkedin.com/feed/",
  "https://www.reddit.com/",
  "https://www.youtube.com/",
  "https://whatsapp.com/",
];

// ── Helpers ──────────────────────────────────────────────────────────────────
function rand<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function deviceType(ua: string): string {
  if (ua.includes("iPhone") || (ua.includes("Android") && ua.includes("Mobile"))) return "Mobile";
  if (ua.includes("iPad") || ua.includes("Android")) return "Tablet";
  return "Desktop";
}

function browserName(ua: string): string {
  if (ua.includes("Firefox")) return "Firefox";
  if (ua.includes("Edg/")) return "Edge";
  if (ua.includes("Safari") && !ua.includes("Chrome")) return "Safari";
  return "Chrome";
}

// ── Core fetch — never contacts Google/Bing servers ─────────────────────────
async function fetchWithSession(
  url: string,
  referrer: string,
  userAgent: string
): Promise<{ statusCode: number | null; responseTime: number | null; success: boolean; errorMessage: string | null }> {
  const start = Date.now();
  const isMobile = deviceType(userAgent) === "Mobile";

  const headers: Record<string, string> = {
    "User-Agent": userAgent,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
    "Accept-Language": rand(ACCEPT_LANGS),
    "Accept-Encoding": "gzip, deflate, br",
    "Referer": referrer,
    "Connection": "keep-alive",
    "Upgrade-Insecure-Requests": "1",
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "cross-site",
    "Sec-Fetch-User": "?1",
    "Cache-Control": "max-age=0",
    ...(isMobile ? {} : {
      "Sec-Ch-Ua": '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"',
      "Sec-Ch-Ua-Mobile": "?0",
      "Sec-Ch-Ua-Platform": '"Windows"',
    }),
  };

  try {
    const res = await fetch(url, {
      method: "GET",
      headers,
      redirect: "follow",
      signal: AbortSignal.timeout(15000),
    });
    const rt = Date.now() - start;
    await res.text(); // drain body
    const ok = res.status >= 200 && res.status < 400;
    return { statusCode: res.status, responseTime: rt, success: ok, errorMessage: ok ? null : `HTTP ${res.status}` };
  } catch (err) {
    const rt = Date.now() - start;
    const msg = err instanceof Error ? err.message : String(err);
    return { statusCode: null, responseTime: rt, success: false, errorMessage: msg };
  }
}

// ── State ────────────────────────────────────────────────────────────────────
let currentSession: BotSession | null = null;
let visitHistory: VisitLog[] = [];
let logId = 1;
let stopFlag = false;
let sessionCount = 0;

// ── Public API ───────────────────────────────────────────────────────────────
export async function startBotSession(params: {
  targetUrl: string;
  totalVisits: number;
  delayMin: number;
  delayMax: number;
  mode: BotMode;
  keywords?: string[];
}): Promise<BotSession> {
  if (currentSession?.status === "running") {
    throw new Error("A session is already running. Stop it first.");
  }

  stopFlag = false;
  sessionCount++;

  const defaultKeywords = [
    params.targetUrl.replace(/https?:\/\//, "").split("/")[0],
    "sphn online",
    "sphn",
  ];

  const session: BotSession = {
    id: `session-${Date.now()}`,
    status: "running",
    targetUrl: params.targetUrl,
    totalVisits: params.totalVisits,
    completedVisits: 0,
    successfulVisits: 0,
    failedVisits: 0,
    mode: params.mode,
    startedAt: new Date().toISOString(),
    stoppedAt: null,
    delayMin: params.delayMin,
    delayMax: params.delayMax,
    keywords: params.keywords?.length ? params.keywords : defaultKeywords,
  };

  currentSession = session;
  visitHistory = [];
  logId = 1;

  runLoop(session).catch((err) => logger.error({ err }, "Bot loop error"));
  return session;
}

async function runLoop(s: BotSession): Promise<void> {
  logger.info({ id: s.id, total: s.totalVisits, mode: s.mode }, "Bot started");

  for (let i = 1; i <= s.totalVisits; i++) {
    if (stopFlag) {
      s.status = "stopped";
      s.stoppedAt = new Date().toISOString();
      break;
    }

    const ua = rand(USER_AGENTS);
    const keyword = rand(s.keywords);

    // Build referrer WITHOUT touching Google/Bing servers
    let referrer: string;
    let source: string;
    const mode = s.mode === "mixed"
      ? (["google", "bing", "social", "google"] as BotMode[])[randInt(0, 3)]
      : s.mode;

    if (mode === "google") {
      referrer = buildGoogleReferrer(keyword);
      source = "Google Search";
    } else if (mode === "bing") {
      referrer = buildBingReferrer(keyword);
      source = "Bing Search";
    } else if (mode === "social") {
      referrer = rand(SOCIAL_REFERRERS);
      source = new URL(referrer).hostname.replace("www.", "");
      source = source.charAt(0).toUpperCase() + source.slice(1);
    } else {
      referrer = buildDDGReferrer(keyword);
      source = "DuckDuckGo";
    }

    const result = await fetchWithSession(s.targetUrl, referrer, ua);

    const log: VisitLog = {
      id: logId++,
      sessionId: s.id,
      visitNumber: i,
      targetUrl: s.targetUrl,
      statusCode: result.statusCode,
      success: result.success,
      userAgent: ua,
      responseTime: result.responseTime,
      timestamp: new Date().toISOString(),
      errorMessage: result.errorMessage,
      mode,
      keyword,
      source,
    };

    visitHistory.push(log);
    s.completedVisits = i;
    result.success ? s.successfulVisits++ : s.failedVisits++;

    logger.info(
      { visit: i, source, status: result.statusCode, rt: result.responseTime },
      "Visit complete"
    );

    if (i < s.totalVisits && !stopFlag) {
      await sleep(randInt(s.delayMin, s.delayMax));
    }
  }

  if (s.status === "running") {
    s.status = "completed";
    s.stoppedAt = new Date().toISOString();
  }
}

export function stopBotSession(): BotSession {
  stopFlag = true;
  if (currentSession?.status === "running") {
    currentSession.status = "stopped";
    currentSession.stoppedAt = new Date().toISOString();
  }
  return currentSession ?? fallbackSession();
}

export function getBotStatus() {
  const isRunning = currentSession?.status === "running";
  const progress = currentSession
    ? Math.round((currentSession.completedVisits / currentSession.totalVisits) * 100)
    : 0;
  return { session: currentSession, isRunning, progress };
}

export function getVisitHistory(): VisitLog[] {
  return [...visitHistory].reverse();
}

export function getBotStats() {
  const tv = visitHistory.length;
  const sv = visitHistory.filter((v) => v.success).length;
  const fv = tv - sv;
  const rts = visitHistory.filter((v) => v.responseTime != null).map((v) => v.responseTime as number);
  const avg = rts.length ? Math.round(rts.reduce((a, b) => a + b, 0) / rts.length) : null;
  return {
    totalSessions: sessionCount,
    totalVisits: tv,
    successfulVisits: sv,
    failedVisits: fv,
    avgResponseTime: avg,
    successRate: tv > 0 ? Math.round((sv / tv) * 100) : 0,
  };
}

// ── Search engine ping (legitimate — tells Google/Bing your site exists) ─────
export async function pingSearchEngines(siteUrl: string) {
  const sitemapUrl = `${siteUrl.replace(/\/$/, "")}/sitemap.xml`;

  const services = [
    {
      name: "Google Ping",
      url: `https://www.google.com/ping?sitemap=${encodeURIComponent(sitemapUrl)}`,
    },
    {
      name: "Bing Ping",
      url: `https://www.bing.com/ping?sitemap=${encodeURIComponent(sitemapUrl)}`,
    },
    {
      name: "IndexNow (Bing)",
      url: `https://api.indexnow.org/indexnow?url=${encodeURIComponent(siteUrl)}&key=indexnow`,
    },
    {
      name: "Ping-O-Matic",
      url: `https://pingomatic.com/ping/?title=sphn&blogurl=${encodeURIComponent(siteUrl)}&rssurl=&chk_weblogscom=on&chk_blogs=on&chk_feedburner=on&chk_newsgator=on`,
    },
  ];

  const results = await Promise.allSettled(
    services.map(async (svc) => {
      const start = Date.now();
      try {
        const res = await fetch(svc.url, {
          method: "GET",
          headers: { "User-Agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" },
          signal: AbortSignal.timeout(8000),
          redirect: "follow",
        });
        return { service: svc.name, success: res.status < 400, statusCode: res.status, message: `Pinged in ${Date.now() - start}ms` };
      } catch (err) {
        return { service: svc.name, success: false, statusCode: null, message: err instanceof Error ? err.message : "Failed" };
      }
    })
  );

  const out = results.map((r) =>
    r.status === "fulfilled" ? r.value : { service: "Unknown", success: false, statusCode: null, message: "Error" }
  );

  return {
    results: out,
    successCount: out.filter((r) => r.success).length,
    totalCount: out.length,
  };
}

function fallbackSession(): BotSession {
  return {
    id: "none", status: "idle", targetUrl: "", totalVisits: 0,
    completedVisits: 0, successfulVisits: 0, failedVisits: 0,
    mode: "google", startedAt: null, stoppedAt: null, delayMin: 0, delayMax: 0, keywords: [],
  };
}
