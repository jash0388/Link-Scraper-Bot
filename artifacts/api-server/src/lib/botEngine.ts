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

// ── Device profiles: UA + viewport + language bundled together ───────────────
const DEVICE_PROFILES = [
  // --- Desktop Chrome (most common ~65% of real traffic)
  { ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36", type: "Desktop", browser: "Chrome", lang: "en-US,en;q=0.9", weight: 20 },
  { ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36", type: "Desktop", browser: "Chrome", lang: "en-IN,en;q=0.9,hi;q=0.8", weight: 15 },
  { ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36", type: "Desktop", browser: "Chrome", lang: "en-US,en;q=0.9", weight: 10 },
  // --- Desktop Firefox
  { ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0", type: "Desktop", browser: "Firefox", lang: "en-US,en;q=0.9", weight: 8 },
  { ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14.4; rv:125.0) Gecko/20100101 Firefox/125.0", type: "Desktop", browser: "Firefox", lang: "en-GB,en;q=0.9", weight: 4 },
  // --- Desktop Safari (Mac)
  { ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Safari/605.1.15", type: "Desktop", browser: "Safari", lang: "en-US,en;q=0.9", weight: 5 },
  // --- Desktop Edge
  { ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0", type: "Desktop", browser: "Edge", lang: "en-US,en;q=0.9", weight: 5 },
  // --- Mobile Chrome Android
  { ua: "Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.6367.82 Mobile Safari/537.36", type: "Mobile", browser: "Chrome", lang: "en-US,en;q=0.9", weight: 10 },
  { ua: "Mozilla/5.0 (Linux; Android 13; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36", type: "Mobile", browser: "Chrome", lang: "en-IN,en;q=0.9", weight: 8 },
  { ua: "Mozilla/5.0 (Linux; Android 12; Redmi Note 11) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36", type: "Mobile", browser: "Chrome", lang: "en-IN,hi;q=0.8,en;q=0.7", weight: 6 },
  // --- Mobile Safari iPhone
  { ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Mobile/15E148 Safari/604.1", type: "Mobile", browser: "Safari", lang: "en-US,en;q=0.9", weight: 7 },
  { ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 16_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1", type: "Mobile", browser: "Safari", lang: "en-GB,en;q=0.9", weight: 2 },
];

// Weighted random selection
function pickDevice() {
  const total = DEVICE_PROFILES.reduce((s, d) => s + d.weight, 0);
  let r = Math.random() * total;
  for (const d of DEVICE_PROFILES) { r -= d.weight; if (r <= 0) return d; }
  return DEVICE_PROFILES[0];
}

// ── Gaussian (bell-curve) random — more human-like than pure uniform ─────────
function gaussianRand(min: number, max: number): number {
  // Box-Muller: clusters around midpoint
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  let g = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  // Map from standard normal (-3..3 range) to [min, max]
  const mid = (min + max) / 2;
  const spread = (max - min) / 6;
  return Math.max(min, Math.min(max, mid + g * spread));
}

// Simulate "reading" pause: humans read fast headlines (2s) or slow articles (45s)
function readingTime(pageType: "landing" | "article" | "quick"): number {
  if (pageType === "quick") return gaussianRand(2000, 8000);
  if (pageType === "article") return gaussianRand(20000, 60000);
  return gaussianRand(8000, 30000); // landing page
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function rand<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

// ── Referrer builders — NEVER contact Google/Bing servers ───────────────────
function buildGoogleReferrer(keyword: string): string {
  const q = encodeURIComponent(keyword);
  const starts = [1, 2, 3, 4, 5, 6, 7, 8];
  const start = rand(starts) === 1 ? "" : `&start=${(rand(starts) - 1) * 10}`;
  return `https://www.google.com/search?q=${q}&rlz=1C1GCEU&oq=${q}&sourceid=chrome&ie=UTF-8${start}`;
}

function buildBingReferrer(keyword: string): string {
  const q = encodeURIComponent(keyword);
  return `https://www.bing.com/search?q=${q}&form=QBLH&sp=-1&qs=n&sk=&cvid=abc${Math.floor(Math.random() * 9999)}`;
}

function buildDDGReferrer(keyword: string): string {
  const q = encodeURIComponent(keyword);
  return `https://duckduckgo.com/?q=${q}&t=h_&ia=web`;
}

const SOCIAL_REFERRERS = [
  { url: "https://www.facebook.com/", name: "Facebook.com" },
  { url: "https://t.co/", name: "Twitter/X" },
  { url: "https://www.instagram.com/", name: "Instagram.com" },
  { url: "https://www.linkedin.com/feed/", name: "LinkedIn.com" },
  { url: "https://www.reddit.com/", name: "Reddit.com" },
];

// ── Parse internal links from HTML ──────────────────────────────────────────
function extractInternalLinks(html: string, base: string): string[] {
  const baseDomain = new URL(base).hostname;
  const hrefRe = /href=["']([^"'#?]+)["']/gi;
  const links = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = hrefRe.exec(html)) !== null) {
    const href = m[1].trim();
    try {
      const full = new URL(href, base).toString();
      const u = new URL(full);
      if ((u.hostname === baseDomain || u.hostname === `www.${baseDomain}` || `www.${u.hostname}` === baseDomain) &&
        u.pathname !== "/" && !u.pathname.match(/\.(jpg|jpeg|png|gif|svg|css|js|ico|woff|pdf)$/i)) {
        links.add(full);
      }
    } catch { /* skip */ }
  }
  return [...links].slice(0, 10);
}

// ── Core browser-like fetch — realistic headers, no Google contact ───────────
async function fetchPage(
  url: string,
  referrer: string,
  device: typeof DEVICE_PROFILES[0],
  isSubpage = false
): Promise<{ statusCode: number | null; responseTime: number; success: boolean; errorMessage: string | null; html: string }> {
  const start = Date.now();
  const isMobile = device.type === "Mobile";

  const headers: Record<string, string> = {
    "User-Agent": device.ua,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
    "Accept-Language": device.lang,
    "Accept-Encoding": "gzip, deflate, br",
    "Referer": referrer,
    "Connection": "keep-alive",
    "Upgrade-Insecure-Requests": "1",
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": isSubpage ? "same-origin" : "cross-site",
    "Sec-Fetch-User": "?1",
    "Cache-Control": isSubpage ? "max-age=0" : "no-cache",
    "DNT": Math.random() > 0.7 ? "1" : undefined as unknown as string,
    ...((!isMobile && device.browser === "Chrome") ? {
      "Sec-Ch-Ua": '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"',
      "Sec-Ch-Ua-Mobile": "?0",
      "Sec-Ch-Ua-Platform": '"Windows"',
    } : {}),
    ...((!isMobile && device.browser === "Edge") ? {
      "Sec-Ch-Ua": '"Microsoft Edge";v="124", "Chromium";v="124", "Not-A.Brand";v="99"',
      "Sec-Ch-Ua-Mobile": "?0",
      "Sec-Ch-Ua-Platform": '"Windows"',
    } : {}),
  };

  // Remove undefined values
  Object.keys(headers).forEach(k => headers[k] === undefined && delete headers[k]);

  try {
    const res = await fetch(url, {
      method: "GET",
      headers,
      redirect: "follow",
      signal: AbortSignal.timeout(20000),
    });
    const rt = Date.now() - start;
    const html = await res.text();
    const ok = res.status >= 200 && res.status < 400;
    return { statusCode: res.status, responseTime: rt, success: ok, errorMessage: ok ? null : `HTTP ${res.status}`, html };
  } catch (err) {
    const rt = Date.now() - start;
    const msg = err instanceof Error ? err.message : String(err);
    return { statusCode: null, responseTime: rt, success: false, errorMessage: msg, html: "" };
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

  const host = new URL(params.targetUrl).hostname.replace(/^www\./, "");
  const defaultKeywords = [host, `${host} review`, `visit ${host}`, host.split(".")[0]];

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
    keywords: params.keywords?.filter(Boolean).length ? params.keywords.filter(Boolean) : defaultKeywords,
  };

  currentSession = session;
  visitHistory = [];
  logId = 1;

  runLoop(session).catch((err) => logger.error({ err }, "Bot loop error"));
  return session;
}

async function runLoop(s: BotSession): Promise<void> {
  logger.info({ id: s.id, total: s.totalVisits, mode: s.mode }, "Bot started");

  // Discover internal links from the homepage first
  let internalLinks: string[] = [];
  try {
    const probe = await fetchPage(s.targetUrl, "https://www.google.com/", pickDevice());
    internalLinks = extractInternalLinks(probe.html, s.targetUrl);
    logger.info({ found: internalLinks.length }, "Internal links discovered");
  } catch { /* use just homepage */ }

  let visitNum = 0;

  while (visitNum < s.totalVisits && !stopFlag) {
    // Each iteration = one full human "session" (1-4 pages per session)
    const device = pickDevice();
    const keyword = rand(s.keywords);

    // Pick traffic mode
    const modeChoices: BotMode[] = ["google", "bing", "social", "google", "google", "mixed"];
    const activeMode = s.mode === "mixed" ? rand(modeChoices) : s.mode;

    let referrer: string;
    let source: string;
    if (activeMode === "google") {
      referrer = buildGoogleReferrer(keyword);
      source = "Google Search";
    } else if (activeMode === "bing") {
      referrer = buildBingReferrer(keyword);
      source = "Bing Search";
    } else if (activeMode === "social") {
      const sr = rand(SOCIAL_REFERRERS);
      referrer = sr.url;
      source = sr.name;
    } else {
      referrer = buildDDGReferrer(keyword);
      source = "DuckDuckGo";
    }

    // === LANDING PAGE VISIT ===
    if (visitNum >= s.totalVisits || stopFlag) break;
    visitNum++;

    const landingResult = await fetchPage(s.targetUrl, referrer, device, false);

    const landingLog: VisitLog = {
      id: logId++,
      sessionId: s.id,
      visitNumber: visitNum,
      targetUrl: s.targetUrl,
      statusCode: landingResult.statusCode,
      success: landingResult.success,
      userAgent: device.ua,
      responseTime: landingResult.responseTime,
      timestamp: new Date().toISOString(),
      errorMessage: landingResult.errorMessage,
      mode: activeMode,
      keyword,
      source,
    };
    visitHistory.push(landingLog);
    s.completedVisits = visitNum;
    landingResult.success ? s.successfulVisits++ : s.failedVisits++;

    logger.info({ visit: visitNum, source, status: landingResult.statusCode, rt: landingResult.responseTime }, "Visit complete");

    if (!landingResult.success || stopFlag) {
      // On failure, back off longer before next attempt
      await sleep(gaussianRand(s.delayMax, s.delayMax * 2.5));
      continue;
    }

    // Update internal links from this page's HTML
    const pageLinks = extractInternalLinks(landingResult.html, s.targetUrl);
    if (pageLinks.length > 0) internalLinks = [...new Set([...internalLinks, ...pageLinks])];

    // === HUMAN READING TIME on landing page ===
    const readPause = readingTime("landing");
    logger.info({ ms: Math.round(readPause), page: "landing" }, "Reading...");
    await sleep(readPause);

    // === INTERNAL PAGE VISITS (1-3 subpages, like a real user clicking around) ===
    if (internalLinks.length > 0 && !stopFlag) {
      // Real humans visit 1-3 more pages, not always all of them
      const subpageCount = Math.random() < 0.3 ? 0   // 30% bounce after landing
        : Math.random() < 0.5 ? 1   // 35% visit 1 more page
          : Math.random() < 0.7 ? 2   // 21% visit 2 more pages
            : 3;                         // 14% visit 3 more pages

      const shuffled = [...internalLinks].sort(() => Math.random() - 0.5).slice(0, subpageCount);

      for (const subUrl of shuffled) {
        if (visitNum >= s.totalVisits || stopFlag) break;

        // Small pause before clicking a link (human thinks, moves mouse)
        await sleep(gaussianRand(800, 3000));

        visitNum++;
        const subResult = await fetchPage(subUrl, s.targetUrl, device, true);

        const subLog: VisitLog = {
          id: logId++,
          sessionId: s.id,
          visitNumber: visitNum,
          targetUrl: subUrl,
          statusCode: subResult.statusCode,
          success: subResult.success,
          userAgent: device.ua,
          responseTime: subResult.responseTime,
          timestamp: new Date().toISOString(),
          errorMessage: subResult.errorMessage,
          mode: activeMode,
          keyword,
          source: `${source} → internal`,
        };
        visitHistory.push(subLog);
        s.completedVisits = visitNum;
        subResult.success ? s.successfulVisits++ : s.failedVisits++;

        logger.info({ visit: visitNum, url: subUrl, status: subResult.statusCode }, "Subpage visit");

        if (!subResult.success) break;

        // Reading time on subpage
        await sleep(readingTime(Math.random() > 0.5 ? "article" : "quick"));
      }
    }

    // === INTER-SESSION DELAY (time between different users) ===
    if (visitNum < s.totalVisits && !stopFlag) {
      // Gaussian delay between sessions — more natural than pure random
      const sessionGap = gaussianRand(s.delayMin, s.delayMax);
      logger.info({ ms: Math.round(sessionGap) }, "Next session in...");
      await sleep(sessionGap);
    }
  }

  if (!stopFlag) {
    s.status = "completed";
    s.stoppedAt = new Date().toISOString();
  } else if (s.status === "running") {
    s.status = "stopped";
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

// ── Search engine ping ────────────────────────────────────────────────────────
export async function pingSearchEngines(siteUrl: string) {
  const sitemapUrl = `${siteUrl.replace(/\/$/, "")}/sitemap.xml`;
  const services = [
    { name: "Google Ping", url: `https://www.google.com/ping?sitemap=${encodeURIComponent(sitemapUrl)}` },
    { name: "Bing Ping", url: `https://www.bing.com/ping?sitemap=${encodeURIComponent(sitemapUrl)}` },
    { name: "IndexNow (Bing)", url: `https://api.indexnow.org/indexnow?url=${encodeURIComponent(siteUrl)}&key=indexnow` },
    { name: "Ping-O-Matic", url: `https://pingomatic.com/ping/?title=sphn&blogurl=${encodeURIComponent(siteUrl)}&rssurl=&chk_weblogscom=on&chk_blogs=on` },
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
  return { results: out, successCount: out.filter((r) => r.success).length, totalCount: out.length };
}

function fallbackSession(): BotSession {
  return {
    id: "none", status: "idle", targetUrl: "", totalVisits: 0, completedVisits: 0,
    successfulVisits: 0, failedVisits: 0, mode: "google", startedAt: null, stoppedAt: null,
    delayMin: 0, delayMax: 0, keywords: [],
  };
}
