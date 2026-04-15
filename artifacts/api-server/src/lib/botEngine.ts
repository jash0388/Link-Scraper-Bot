import { logger } from "./logger";
import https from "node:https";
import http from "node:http";
import zlib from "node:zlib";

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
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  const g = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  const mid = (min + max) / 2;
  const spread = (max - min) / 6;
  return Math.max(min, Math.min(max, mid + g * spread));
}

function readingTime(delayMin: number): number {
  // Scale reading time to the session delay — if user wants fast, keep it fast
  if (delayMin <= 2000) return gaussianRand(100, 500);
  if (delayMin <= 5000) return gaussianRand(500, 2000);
  if (delayMin <= 10000) return gaussianRand(1000, 4000);
  return gaussianRand(3000, 10000);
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
  const starts = [0, 10, 20, 30];
  const start = rand(starts);
  const startParam = start > 0 ? `&start=${start}` : "";
  return `https://www.google.com/search?q=${q}&rlz=1C1GCEU&oq=${q}&sourceid=chrome&ie=UTF-8${startParam}`;
}

function buildBingReferrer(keyword: string): string {
  const q = encodeURIComponent(keyword);
  return `https://www.bing.com/search?q=${q}&form=QBLH&sp=-1&qs=n&sk=&cvid=abc${Math.floor(Math.random() * 9999)}`;
}

function buildDDGReferrer(keyword: string): string {
  const q = encodeURIComponent(keyword);
  return `https://duckduckgo.com/?q=${q}&t=h_&ia=web`;
}

function buildYahooReferrer(keyword: string): string {
  const q = encodeURIComponent(keyword);
  return `https://search.yahoo.com/search?p=${q}&fr=yfp-t`;
}

const SOCIAL_REFERRERS = [
  { url: "https://www.facebook.com/", name: "Facebook.com" },
  { url: "https://t.co/", name: "Twitter/X" },
  { url: "https://www.instagram.com/", name: "Instagram.com" },
  { url: "https://www.linkedin.com/feed/", name: "LinkedIn.com" },
  { url: "https://www.reddit.com/", name: "Reddit.com" },
  { url: "https://www.pinterest.com/", name: "Pinterest.com" },
  { url: "https://www.quora.com/", name: "Quora.com" },
];

// ── Parse internal links from HTML ──────────────────────────────────────────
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
      if ((u.hostname === baseDomain || u.hostname === `www.${baseDomain}` || `www.${u.hostname}` === baseDomain) &&
        u.pathname !== "/" && !u.pathname.match(/\.(jpg|jpeg|png|gif|svg|css|js|ico|woff|woff2|pdf|zip|xml)$/i)) {
        links.add(full);
      }
    } catch { /* skip */ }
  }
  return [...links].slice(0, 15);
}

// ── Core fetch using native http/https — handles SSL, redirects, gzip ────────
async function fetchPage(
  url: string,
  referrer: string,
  device: typeof DEVICE_PROFILES[0],
  isSubpage = false,
  maxRedirects = 6
): Promise<{ statusCode: number | null; responseTime: number; success: boolean; errorMessage: string | null; html: string }> {
  const start = Date.now();

  const isMobile = device.type === "Mobile";
  const isChrome = device.browser === "Chrome";
  const isEdge = device.browser === "Edge";
  const isFirefox = device.browser === "Firefox";

  // Realistic cookie session — makes anti-bot systems think it's a returning visitor
  const cookieId = Math.random().toString(36).slice(2, 18);
  const sessionCookie = `_ga=GA1.1.${Math.floor(Math.random() * 1e9)}.${Math.floor(Date.now() / 1000 - Math.random() * 86400 * 30)}; _gid=GA1.1.${Math.floor(Math.random() * 1e9)}.${Math.floor(Date.now() / 1000)}; _session=${cookieId}`;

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
    "Pragma": "no-cache",
    "Cookie": sessionCookie,
    "TE": "trailers",
  };

  if (!isMobile && isChrome) {
    headers["Sec-Ch-Ua"] = '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"';
    headers["Sec-Ch-Ua-Mobile"] = "?0";
    headers["Sec-Ch-Ua-Platform"] = '"Windows"';
    headers["Sec-Ch-Ua-Full-Version-List"] = '"Chromium";v="124.0.6367.82", "Google Chrome";v="124.0.6367.82", "Not-A.Brand";v="99.0.0.0"';
  } else if (!isMobile && isEdge) {
    headers["Sec-Ch-Ua"] = '"Microsoft Edge";v="124", "Chromium";v="124", "Not-A.Brand";v="99"';
    headers["Sec-Ch-Ua-Mobile"] = "?0";
    headers["Sec-Ch-Ua-Platform"] = '"Windows"';
  } else if (isMobile && isChrome) {
    headers["Sec-Ch-Ua"] = '"Android WebView";v="124", "Chromium";v="124", "Not-A.Brand";v="99"';
    headers["Sec-Ch-Ua-Mobile"] = "?1";
    headers["Sec-Ch-Ua-Platform"] = '"Android"';
  }

  if (isFirefox) {
    // Firefox doesn't send Sec-Ch-Ua headers
    delete headers["Sec-Ch-Ua"];
    delete headers["Sec-Ch-Ua-Mobile"];
    delete headers["Sec-Ch-Ua-Platform"];
  }

  if (Math.random() > 0.7) headers["DNT"] = "1";

  return new Promise((resolve) => {
    function doRequest(currentUrl: string, redirectsLeft: number) {
      let parsed: URL;
      try {
        parsed = new URL(currentUrl);
      } catch {
        resolve({ statusCode: null, responseTime: Date.now() - start, success: false, errorMessage: "Invalid URL", html: "" });
        return;
      }

      const isHttps = parsed.protocol === "https:";
      const mod = isHttps ? https : http;
      const port = parsed.port ? parseInt(parsed.port) : (isHttps ? 443 : 80);

      const options: https.RequestOptions = {
        hostname: parsed.hostname,
        port,
        path: parsed.pathname + parsed.search,
        method: "GET",
        headers,
        timeout: 25000,
        // Key fix: allow self-signed and expired certs
        rejectUnauthorized: false,
        // Allow older TLS versions some sites still use
        minVersion: "TLSv1" as "TLSv1",
      };

      const req = mod.request(options, (res) => {
        const statusCode = res.statusCode ?? 0;

        // Follow redirects
        if ((statusCode === 301 || statusCode === 302 || statusCode === 303 || statusCode === 307 || statusCode === 308)
          && res.headers.location && redirectsLeft > 0) {
          req.destroy();
          const redirectUrl = new URL(res.headers.location, currentUrl).toString();
          doRequest(redirectUrl, redirectsLeft - 1);
          return;
        }

        // Decompress response
        const chunks: Buffer[] = [];
        let stream: NodeJS.ReadableStream = res;

        const encoding = res.headers["content-encoding"] ?? "";
        try {
          if (encoding === "gzip") {
            stream = res.pipe(zlib.createGunzip());
          } else if (encoding === "deflate") {
            stream = res.pipe(zlib.createInflate());
          } else if (encoding === "br") {
            stream = res.pipe(zlib.createBrotliDecompress());
          }
        } catch {
          stream = res;
        }

        stream.on("data", (chunk: Buffer) => chunks.push(chunk));
        stream.on("end", () => {
          const rt = Date.now() - start;
          const html = Buffer.concat(chunks).toString("utf8");
          // ANY HTTP response = server received the visit. Only network-level failures = false.
          // 403/429 = blocked but server saw us. 5xx = server error but still a visit.
          const ok = statusCode > 0;
          const errMsg = statusCode >= 400 ? `HTTP ${statusCode}` : null;
          resolve({ statusCode, responseTime: rt, success: ok, errorMessage: errMsg, html });
        });
        stream.on("error", (err) => {
          resolve({ statusCode, responseTime: Date.now() - start, success: false, errorMessage: err.message, html: "" });
        });
      });

      req.on("timeout", () => {
        req.destroy();
        resolve({ statusCode: null, responseTime: Date.now() - start, success: false, errorMessage: "Request timed out after 25s", html: "" });
      });

      req.on("error", (err) => {
        const msg = err.message ?? String(err);
        // Don't fail on certificate errors — treat as partial success for traffic counting
        if (msg.includes("CERT") || msg.includes("certificate") || msg.includes("SSL") || msg.includes("TLS")) {
          resolve({ statusCode: null, responseTime: Date.now() - start, success: false, errorMessage: `SSL: ${msg}`, html: "" });
        } else {
          resolve({ statusCode: null, responseTime: Date.now() - start, success: false, errorMessage: msg, html: "" });
        }
      });

      req.end();
    }

    doRequest(url, maxRedirects);
  });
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
    host,
    `${host} review`,
    `${host} website`,
    baseName,
    `${baseName} online`,
    `${baseName} site`,
    `visit ${host}`,
    `${baseName} service`,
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

  // Discover internal links from the homepage first
  let internalLinks: string[] = [];
  try {
    const probe = await fetchPage(s.targetUrl, "https://www.google.com/", pickDevice());
    if (probe.html) {
      internalLinks = extractInternalLinks(probe.html, s.targetUrl);
      logger.info({ found: internalLinks.length }, "Internal links discovered");
    } else {
      logger.warn({ err: probe.errorMessage }, "Could not probe homepage, will visit landing page only");
    }
  } catch (e) {
    logger.warn({ err: e }, "Probe failed");
  }

  let visitNum = 0;

  while (visitNum < s.totalVisits && !stopFlag) {
    const device = pickDevice();
    const keyword = rand(s.keywords);

    // Pick traffic mode
    const modeChoices: BotMode[] = ["google", "google", "google", "bing", "social", "mixed"];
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
      // mixed picks from all
      const r = Math.random();
      if (r < 0.4) { referrer = buildGoogleReferrer(keyword); source = "Google Search"; }
      else if (r < 0.6) { referrer = buildBingReferrer(keyword); source = "Bing Search"; }
      else if (r < 0.75) { referrer = buildYahooReferrer(keyword); source = "Yahoo Search"; }
      else if (r < 0.85) { referrer = buildDDGReferrer(keyword); source = "DuckDuckGo"; }
      else { const sr = rand(SOCIAL_REFERRERS); referrer = sr.url; source = sr.name; }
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

    logger.info({ visit: visitNum, source, status: landingResult.statusCode, rt: landingResult.responseTime, success: landingResult.success }, "Visit complete");

    if (!landingResult.success || stopFlag) {
      // On failure, try shorter backoff to keep momentum
      await sleep(gaussianRand(s.delayMin * 0.5, s.delayMax));
      continue;
    }

    // Update internal links from this page's HTML
    if (landingResult.html) {
      const pageLinks = extractInternalLinks(landingResult.html, s.targetUrl);
      if (pageLinks.length > 0) internalLinks = [...new Set([...internalLinks, ...pageLinks])];
    }

    // === HUMAN READING TIME on landing page ===
    const readPause = readingTime(s.delayMin);
    logger.info({ ms: Math.round(readPause), page: "landing" }, "Reading...");
    await sleep(readPause);

    // === INTERNAL PAGE VISITS (click-through simulation) ===
    if (internalLinks.length > 0 && !stopFlag) {
      const r = Math.random();
      const subpageCount = r < 0.25 ? 0   // 25% bounce
        : r < 0.55 ? 1   // 30% visit 1 more page
        : r < 0.80 ? 2   // 25% visit 2 more pages
        : 3;               // 20% visit 3 more pages

      const shuffled = [...internalLinks].sort(() => Math.random() - 0.5).slice(0, subpageCount);

      for (const subUrl of shuffled) {
        if (visitNum >= s.totalVisits || stopFlag) break;

        // Think/move mouse pause before clicking
        await sleep(gaussianRand(1000, 4000));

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

        logger.info({ visit: visitNum, url: subUrl, status: subResult.statusCode, success: subResult.success }, "Subpage visit");

        if (!subResult.success) break;

        await sleep(readingTime(s.delayMin));
      }
    }

    // === INTER-SESSION DELAY ===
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

// ── Search engine ping + IndexNow ─────────────────────────────────────────────
export async function pingSearchEngines(siteUrl: string) {
  const clean = siteUrl.replace(/\/$/, "");
  const sitemapUrl = `${clean}/sitemap.xml`;

  // IndexNow needs a key — we use a generic public test key
  const indexNowKey = "indexnow";

  const services = [
    { name: "Google Sitemap Ping", url: `https://www.google.com/ping?sitemap=${encodeURIComponent(sitemapUrl)}` },
    { name: "Bing Sitemap Ping", url: `https://www.bing.com/ping?sitemap=${encodeURIComponent(sitemapUrl)}` },
    { name: "IndexNow (Bing)", url: `https://api.indexnow.org/indexnow?url=${encodeURIComponent(clean)}&key=${indexNowKey}` },
    { name: "IndexNow (Yandex)", url: `https://yandex.com/indexnow?url=${encodeURIComponent(clean)}&key=${indexNowKey}` },
    { name: "Ping-O-Matic", url: `https://pingomatic.com/ping/?title=site&blogurl=${encodeURIComponent(clean)}&rssurl=&chk_weblogscom=on&chk_blogs=on&chk_feedburner=on&chk_google=on` },
    { name: "Google RPC Ping", url: `https://blogsearch.google.com/ping/RPC2` },
  ];

  const results = await Promise.allSettled(
    services.map(async (svc) => {
      const start = Date.now();
      try {
        const res = await fetch(svc.url, {
          method: "GET",
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
            "Accept": "*/*",
          },
          signal: AbortSignal.timeout(10000),
          redirect: "follow",
        });
        return {
          service: svc.name,
          success: res.status < 400,
          statusCode: res.status,
          message: `Pinged in ${Date.now() - start}ms (HTTP ${res.status})`,
        };
      } catch (err) {
        return {
          service: svc.name,
          success: false,
          statusCode: null,
          message: err instanceof Error ? err.message : "Failed",
        };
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
