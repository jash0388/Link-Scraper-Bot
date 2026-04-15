import { logger } from "./logger";
import { chromium, Browser } from "playwright";

const CHROMIUM_PATH =
  "/nix/store/5afrhwm7zqn1vb7p5z1mc2rkh2grsfgz-ungoogled-chromium-138.0.7204.100/bin/chromium";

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

// ── Device profiles ──────────────────────────────────────────────────────────
const DEVICE_PROFILES = [
  { ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36", type: "Desktop", browser: "Chrome", lang: "en-US", width: 1920, height: 1080, weight: 20 },
  { ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36", type: "Desktop", browser: "Chrome", lang: "en-IN", width: 1366, height: 768, weight: 15 },
  { ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36", type: "Desktop", browser: "Chrome", lang: "en-US", width: 1440, height: 900, weight: 10 },
  { ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0", type: "Desktop", browser: "Firefox", lang: "en-US", width: 1920, height: 1080, weight: 8 },
  { ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Safari/605.1.15", type: "Desktop", browser: "Safari", lang: "en-US", width: 1440, height: 900, weight: 5 },
  { ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0", type: "Desktop", browser: "Edge", lang: "en-US", width: 1920, height: 1080, weight: 5 },
  { ua: "Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.6367.82 Mobile Safari/537.36", type: "Mobile", browser: "Chrome", lang: "en-US", width: 393, height: 851, weight: 10 },
  { ua: "Mozilla/5.0 (Linux; Android 13; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36", type: "Mobile", browser: "Chrome", lang: "en-IN", width: 360, height: 800, weight: 8 },
  { ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Mobile/15E148 Safari/604.1", type: "Mobile", browser: "Safari", lang: "en-US", width: 390, height: 844, weight: 7 },
];

function pickDevice() {
  const total = DEVICE_PROFILES.reduce((s, d) => s + d.weight, 0);
  let r = Math.random() * total;
  for (const d of DEVICE_PROFILES) { r -= d.weight; if (r <= 0) return d; }
  return DEVICE_PROFILES[0];
}

function gaussianRand(min: number, max: number): number {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  const g = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  const mid = (min + max) / 2;
  const spread = (max - min) / 6;
  return Math.max(min, Math.min(max, mid + g * spread));
}

function readingTime(delayMin: number): number {
  if (delayMin <= 2000) return gaussianRand(500, 2000);
  if (delayMin <= 5000) return gaussianRand(2000, 5000);
  if (delayMin <= 10000) return gaussianRand(4000, 10000);
  return gaussianRand(8000, 20000);
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function rand<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

// ── Referrer builders ────────────────────────────────────────────────────────
function buildGoogleReferrer(keyword: string): string {
  const q = encodeURIComponent(keyword);
  return `https://www.google.com/search?q=${q}&rlz=1C1GCEU&oq=${q}&sourceid=chrome&ie=UTF-8`;
}
function buildBingReferrer(keyword: string): string {
  const q = encodeURIComponent(keyword);
  return `https://www.bing.com/search?q=${q}&form=QBLH`;
}
function buildDDGReferrer(keyword: string): string {
  return `https://duckduckgo.com/?q=${encodeURIComponent(keyword)}&t=h_&ia=web`;
}
function buildYahooReferrer(keyword: string): string {
  return `https://search.yahoo.com/search?p=${encodeURIComponent(keyword)}`;
}

const SOCIAL_REFERRERS = [
  { url: "https://www.facebook.com/", name: "Facebook.com" },
  { url: "https://t.co/", name: "Twitter/X" },
  { url: "https://www.instagram.com/", name: "Instagram.com" },
  { url: "https://www.linkedin.com/feed/", name: "LinkedIn.com" },
  { url: "https://www.reddit.com/", name: "Reddit.com" },
  { url: "https://www.pinterest.com/", name: "Pinterest.com" },
];

// ── Browser singleton ────────────────────────────────────────────────────────
let _browser: Browser | null = null;

async function getBrowser(): Promise<Browser> {
  if (_browser && _browser.isConnected()) return _browser;
  logger.info("Launching Chromium browser...");
  _browser = await chromium.launch({
    executablePath: CHROMIUM_PATH,
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--disable-blink-features=AutomationControlled",
      "--disable-features=IsolateOrigins,site-per-process",
      "--no-first-run",
      "--no-default-browser-check",
    ],
  });
  logger.info("Chromium browser ready");
  return _browser;
}

// ── Core visit using real Chromium ────────────────────────────────────────────
async function fetchPage(
  url: string,
  referrer: string,
  device: typeof DEVICE_PROFILES[0],
  isSubpage = false
): Promise<{ statusCode: number | null; responseTime: number; success: boolean; errorMessage: string | null; html: string }> {
  const start = Date.now();

  let browser: Browser;
  try {
    browser = await getBrowser();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ err: msg }, "Failed to get browser");
    return { statusCode: null, responseTime: Date.now() - start, success: false, errorMessage: `Browser error: ${msg}`, html: "" };
  }

  const gaId = `GA1.1.${Math.floor(Math.random() * 1e9)}.${Math.floor(Date.now() / 1000 - Math.random() * 86400 * 30)}`;
  const gid = `GA1.1.${Math.floor(Math.random() * 1e9)}.${Math.floor(Date.now() / 1000)}`;

  const context = await browser.newContext({
    userAgent: device.ua,
    locale: device.lang,
    viewport: { width: device.width, height: device.height },
    isMobile: device.type === "Mobile",
    hasTouch: device.type === "Mobile",
    timezoneId: rand(["America/New_York", "America/Chicago", "America/Los_Angeles", "Europe/London", "Asia/Calcutta"]),
    extraHTTPHeaders: {
      "Accept-Language": device.lang + ",en;q=0.9",
    },
  });

  // Set realistic cookies (returning visitor)
  try {
    const hostname = new URL(url).hostname;
    await context.addCookies([
      { name: "_ga", value: gaId, domain: hostname, path: "/", expires: Math.floor(Date.now() / 1000) + 63072000 },
      { name: "_gid", value: gid, domain: hostname, path: "/", expires: Math.floor(Date.now() / 1000) + 86400 },
    ]);
  } catch { /* skip if domain doesn't match */ }

  const page = await context.newPage();

  // Remove Playwright automation fingerprint
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => undefined });
    (window as Record<string, unknown>).chrome = { runtime: {} };
  });

  let statusCode: number | null = null;
  let html = "";
  let errorMessage: string | null = null;

  try {
    const response = await page.goto(url, {
      referer: referrer,
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });

    statusCode = response?.status() ?? null;

    // Wait a moment for analytics scripts to fire
    await sleep(gaussianRand(800, 2000));

    if (statusCode && statusCode < 400) {
      html = await page.content();
    }

    if (statusCode && statusCode >= 400) {
      errorMessage = `HTTP ${statusCode}`;
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    // Treat timeout as partial success if we got the page partly
    if (msg.includes("Timeout") && statusCode) {
      errorMessage = "Load timeout (page started)";
    } else {
      errorMessage = msg.slice(0, 120);
    }
  } finally {
    await context.close().catch(() => null);
  }

  const rt = Date.now() - start;
  const success = statusCode !== null && statusCode > 0 && statusCode < 400;

  return { statusCode, responseTime: rt, success, errorMessage, html };
}

// ── Extract internal links ───────────────────────────────────────────────────
function extractInternalLinks(html: string, base: string): string[] {
  const baseDomain = new URL(base).hostname;
  const hrefRe = /href=["']([^"'#?][^"']*?)["']/gi;
  const links = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = hrefRe.exec(html)) !== null) {
    const href = m[1].trim();
    try {
      const full = new URL(href, base).toString();
      const u = new URL(full);
      if (
        (u.hostname === baseDomain || u.hostname === `www.${baseDomain}` || `www.${u.hostname}` === baseDomain) &&
        u.pathname !== "/" &&
        !u.pathname.match(/\.(jpg|jpeg|png|gif|svg|css|js|ico|woff|woff2|pdf|zip|xml)$/i)
      ) {
        links.add(full);
      }
    } catch { /* skip */ }
  }
  return [...links].slice(0, 15);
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
  const baseName = host.split(".")[0];
  const defaultKeywords = [
    host, `${host} review`, `${host} website`,
    baseName, `${baseName} online`, `${baseName} site`,
    `visit ${host}`, `${baseName} service`,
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

  // Warm up the browser
  await getBrowser().catch((err) => logger.warn({ err }, "Browser warmup failed"));

  let internalLinks: string[] = [];

  let visitNum = 0;

  while (visitNum < s.totalVisits && !stopFlag) {
    const device = pickDevice();
    const keyword = rand(s.keywords);

    const modeChoices: BotMode[] = ["google", "google", "google", "bing", "social", "mixed"];
    const activeMode = s.mode === "mixed" ? rand(modeChoices) : s.mode;

    let referrer: string;
    let source: string;
    if (activeMode === "google") {
      referrer = buildGoogleReferrer(keyword); source = "Google Search";
    } else if (activeMode === "bing") {
      referrer = buildBingReferrer(keyword); source = "Bing Search";
    } else if (activeMode === "social") {
      const sr = rand(SOCIAL_REFERRERS); referrer = sr.url; source = sr.name;
    } else {
      const r = Math.random();
      if (r < 0.4) { referrer = buildGoogleReferrer(keyword); source = "Google Search"; }
      else if (r < 0.6) { referrer = buildBingReferrer(keyword); source = "Bing Search"; }
      else if (r < 0.75) { referrer = buildYahooReferrer(keyword); source = "Yahoo Search"; }
      else if (r < 0.85) { referrer = buildDDGReferrer(keyword); source = "DuckDuckGo"; }
      else { const sr = rand(SOCIAL_REFERRERS); referrer = sr.url; source = sr.name; }
    }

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

    logger.info({ visit: visitNum, source, status: landingResult.statusCode, rt: landingResult.responseTime, success: landingResult.success }, "Visit complete");

    if (landingResult.html) {
      const pageLinks = extractInternalLinks(landingResult.html, s.targetUrl);
      if (pageLinks.length > 0) internalLinks = [...new Set([...internalLinks, ...pageLinks])];
    }

    if (!landingResult.success || stopFlag) {
      await sleep(gaussianRand(s.delayMin * 0.5, s.delayMax));
      continue;
    }

    // Reading time on landing page
    const readPause = readingTime(s.delayMin);
    logger.info({ ms: Math.round(readPause), page: "landing" }, "Reading...");
    await sleep(readPause);

    // Click-through to internal pages
    if (internalLinks.length > 0 && !stopFlag) {
      const r = Math.random();
      const subpageCount = r < 0.3 ? 0 : r < 0.6 ? 1 : r < 0.85 ? 2 : 3;
      const shuffled = [...internalLinks].sort(() => Math.random() - 0.5).slice(0, subpageCount);

      for (const subUrl of shuffled) {
        if (visitNum >= s.totalVisits || stopFlag) break;
        await sleep(gaussianRand(1500, 5000));
        visitNum++;

        const subResult = await fetchPage(subUrl, s.targetUrl, device, true);
        visitHistory.push({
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
        });
        s.completedVisits = visitNum;
        subResult.success ? s.successfulVisits++ : s.failedVisits++;

        logger.info({ visit: visitNum, url: subUrl, status: subResult.statusCode }, "Subpage visit");
        if (!subResult.success) break;
        await sleep(readingTime(s.delayMin));
      }
    }

    if (visitNum < s.totalVisits && !stopFlag) {
      const sessionGap = gaussianRand(s.delayMin, s.delayMax);
      logger.info({ ms: Math.round(sessionGap) }, "Next session in...");
      await sleep(sessionGap);
    }
  }

  if (!stopFlag) {
    s.status = "completed";
    s.stoppedAt = new Date().toISOString();
    logger.info({ id: s.id, successful: s.successfulVisits, failed: s.failedVisits }, "Bot completed");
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

function fallbackSession(): BotSession {
  return {
    id: "none",
    status: "idle",
    targetUrl: "",
    totalVisits: 0,
    completedVisits: 0,
    successfulVisits: 0,
    failedVisits: 0,
    mode: "google",
    startedAt: null,
    stoppedAt: null,
    delayMin: 1000,
    delayMax: 3000,
    keywords: [],
  };
}

// ── Search engine ping ────────────────────────────────────────────────────────
import https from "node:https";
import http from "node:http";

export async function pingSearchEngines(siteUrl: string) {
  const clean = siteUrl.replace(/\/$/, "");
  const sitemapUrl = `${clean}/sitemap.xml`;
  const indexNowKey = "indexnow";

  const services = [
    { name: "Google Sitemap Ping", url: `https://www.google.com/ping?sitemap=${encodeURIComponent(sitemapUrl)}` },
    { name: "Bing Sitemap Ping", url: `https://www.bing.com/ping?sitemap=${encodeURIComponent(sitemapUrl)}` },
    { name: "IndexNow (Bing)", url: `https://api.indexnow.org/indexnow?url=${encodeURIComponent(clean)}&key=${indexNowKey}` },
    { name: "IndexNow (Yandex)", url: `https://yandex.com/indexnow?url=${encodeURIComponent(clean)}&key=${indexNowKey}` },
  ];

  const results = await Promise.all(
    services.map(
      (svc) =>
        new Promise<{ name: string; status: number | null; ok: boolean }>((resolve) => {
          const parsed = new URL(svc.url);
          const mod = parsed.protocol === "https:" ? https : http;
          const req = mod.request({ hostname: parsed.hostname, path: parsed.pathname + parsed.search, method: "GET", headers: { "User-Agent": "Mozilla/5.0 (compatible; SitemapBot/1.0)" }, timeout: 10000, rejectUnauthorized: false }, (res) => {
            res.resume();
            resolve({ name: svc.name, status: res.statusCode ?? null, ok: (res.statusCode ?? 0) < 400 });
          });
          req.on("error", () => resolve({ name: svc.name, status: null, ok: false }));
          req.on("timeout", () => { req.destroy(); resolve({ name: svc.name, status: null, ok: false }); });
          req.end();
        })
    )
  );

  return results;
}
