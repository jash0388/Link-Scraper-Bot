import { logger } from "./logger";

export interface BotSession {
  id: string;
  status: "idle" | "running" | "stopped" | "completed";
  targetUrl: string;
  totalVisits: number;
  completedVisits: number;
  successfulVisits: number;
  failedVisits: number;
  startedAt: string | null;
  stoppedAt: string | null;
  delayMin: number;
  delayMax: number;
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
}

const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1",
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.144 Mobile Safari/537.36",
  "Mozilla/5.0 (iPad; CPU OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:121.0) Gecko/20100101 Firefox/121.0",
];

const REFERRERS = [
  "https://www.google.com/search?q=sphn+online",
  "https://www.google.com/search?q=sphn.online+site",
  "https://www.google.co.in/search?q=sphn+online",
  "https://www.google.com/",
  "https://www.bing.com/search?q=sphn+online",
  "https://search.yahoo.com/search?p=sphn+online",
  "https://duckduckgo.com/?q=sphn+online",
  "https://www.facebook.com/",
  "https://twitter.com/",
  "https://www.instagram.com/",
  "https://www.linkedin.com/",
  "https://t.co/",
  null,
];

const ACCEPT_LANGUAGES = [
  "en-US,en;q=0.9",
  "en-IN,en;q=0.9,hi;q=0.8",
  "en-GB,en;q=0.9",
  "hi-IN,hi;q=0.9,en-US;q=0.8,en;q=0.7",
  "en-US,en;q=0.9,es;q=0.8",
  "en-AU,en;q=0.9",
];

let currentSession: BotSession | null = null;
let visitHistory: VisitLog[] = [];
let visitLogIdCounter = 1;
let stopFlag = false;
let allSessions: BotSession[] = [];

function randomBetween(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomItem<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function visitUrl(
  url: string,
  userAgent: string,
  referrer: string | null
): Promise<{ statusCode: number | null; responseTime: number | null; success: boolean; errorMessage: string | null }> {
  const start = Date.now();
  try {
    const headers: Record<string, string> = {
      "User-Agent": userAgent,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
      "Accept-Language": randomItem(ACCEPT_LANGUAGES),
      "Accept-Encoding": "gzip, deflate, br",
      Connection: "keep-alive",
      "Upgrade-Insecure-Requests": "1",
      "Cache-Control": "max-age=0",
      "Sec-Fetch-Dest": "document",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Site": referrer ? "cross-site" : "none",
      "Sec-Fetch-User": "?1",
    };

    if (referrer) {
      headers["Referer"] = referrer;
      headers["Origin"] = new URL(referrer).origin;
    }

    const response = await fetch(url, {
      method: "GET",
      headers,
      redirect: "follow",
      signal: AbortSignal.timeout(15000),
    });

    const responseTime = Date.now() - start;
    const success = response.status >= 200 && response.status < 400;

    await response.text();

    return {
      statusCode: response.status,
      responseTime,
      success,
      errorMessage: success ? null : `HTTP ${response.status}`,
    };
  } catch (err: unknown) {
    const responseTime = Date.now() - start;
    const message = err instanceof Error ? err.message : String(err);
    return {
      statusCode: null,
      responseTime,
      success: false,
      errorMessage: message,
    };
  }
}

export async function startBotSession(params: {
  targetUrl: string;
  totalVisits: number;
  delayMin: number;
  delayMax: number;
}): Promise<BotSession> {
  if (currentSession && currentSession.status === "running") {
    throw new Error("A bot session is already running. Stop it first.");
  }

  stopFlag = false;
  const session: BotSession = {
    id: `session-${Date.now()}`,
    status: "running",
    targetUrl: params.targetUrl,
    totalVisits: params.totalVisits,
    completedVisits: 0,
    successfulVisits: 0,
    failedVisits: 0,
    startedAt: new Date().toISOString(),
    stoppedAt: null,
    delayMin: params.delayMin,
    delayMax: params.delayMax,
  };

  currentSession = session;
  allSessions.push(session);
  visitHistory = [];
  visitLogIdCounter = 1;

  runBotLoop(session).catch((err) => {
    logger.error({ err }, "Bot loop error");
  });

  return session;
}

async function runBotLoop(session: BotSession): Promise<void> {
  logger.info({ sessionId: session.id, totalVisits: session.totalVisits }, "Bot loop started");

  for (let i = 1; i <= session.totalVisits; i++) {
    if (stopFlag) {
      session.status = "stopped";
      session.stoppedAt = new Date().toISOString();
      logger.info({ sessionId: session.id, completedVisits: session.completedVisits }, "Bot stopped by user");
      break;
    }

    const userAgent = randomItem(USER_AGENTS);
    const referrer = randomItem(REFERRERS);
    const visitNumber = i;

    logger.info({ visitNumber, userAgent: userAgent.slice(0, 40) }, "Visiting URL");

    const result = await visitUrl(session.targetUrl, userAgent, referrer);

    const log: VisitLog = {
      id: visitLogIdCounter++,
      sessionId: session.id,
      visitNumber,
      targetUrl: session.targetUrl,
      statusCode: result.statusCode,
      success: result.success,
      userAgent,
      responseTime: result.responseTime,
      timestamp: new Date().toISOString(),
      errorMessage: result.errorMessage,
    };

    visitHistory.push(log);
    session.completedVisits = i;
    if (result.success) {
      session.successfulVisits++;
    } else {
      session.failedVisits++;
    }

    if (i < session.totalVisits && !stopFlag) {
      const delay = randomBetween(session.delayMin, session.delayMax);
      await sleep(delay);
    }
  }

  if (session.status === "running") {
    session.status = "completed";
    session.stoppedAt = new Date().toISOString();
    logger.info({ sessionId: session.id }, "Bot session completed");
  }
}

export function stopBotSession(): BotSession {
  stopFlag = true;
  if (currentSession && currentSession.status === "running") {
    currentSession.status = "stopped";
    currentSession.stoppedAt = new Date().toISOString();
  }
  return currentSession ?? {
    id: "none",
    status: "idle",
    targetUrl: "",
    totalVisits: 0,
    completedVisits: 0,
    successfulVisits: 0,
    failedVisits: 0,
    startedAt: null,
    stoppedAt: null,
    delayMin: 0,
    delayMax: 0,
  };
}

export function getBotStatus(): { session: BotSession | null; isRunning: boolean; progress: number } {
  const isRunning = currentSession?.status === "running";
  const progress = currentSession
    ? Math.round((currentSession.completedVisits / currentSession.totalVisits) * 100)
    : 0;
  return { session: currentSession, isRunning, progress };
}

export function getVisitHistory(): VisitLog[] {
  return [...visitHistory].reverse();
}

export function getBotStats(): {
  totalSessions: number;
  totalVisits: number;
  successfulVisits: number;
  failedVisits: number;
  avgResponseTime: number | null;
  successRate: number;
} {
  const totalVisits = visitHistory.length;
  const successfulVisits = visitHistory.filter((v) => v.success).length;
  const failedVisits = visitHistory.filter((v) => !v.success).length;
  const responseTimes = visitHistory.filter((v) => v.responseTime !== null).map((v) => v.responseTime as number);
  const avgResponseTime = responseTimes.length > 0
    ? Math.round(responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length)
    : null;
  const successRate = totalVisits > 0 ? Math.round((successfulVisits / totalVisits) * 100) : 0;

  return {
    totalSessions: allSessions.length,
    totalVisits,
    successfulVisits,
    failedVisits,
    avgResponseTime,
    successRate,
  };
}
