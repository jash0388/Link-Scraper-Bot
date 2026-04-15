import { useState, useCallback } from "react";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import {
  useStartBot, useStopBot, usePingSearchEngines,
  useGetBotStatus, useGetBotHistory, useGetBotStats,
  getGetBotStatusQueryKey, getGetBotHistoryQueryKey, getGetBotStatsQueryKey,
} from "@workspace/api-client-react";

const queryClient = new QueryClient();

// ── Helpers ───────────────────────────────────────────────────────────────────
function cls(...args: (string | false | undefined | null)[]): string {
  return args.filter(Boolean).join(" ");
}

function fmt(ms: number) {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`;
}

function fmtEta(remainingVisits: number, avgMs: number | null): string {
  if (!avgMs || remainingVisits <= 0) return "—";
  const ms = remainingVisits * avgMs;
  if (ms < 60000) return `~${Math.ceil(ms / 1000)}s`;
  return `~${Math.ceil(ms / 60000)}m`;
}

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = useCallback((text: string, id: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(id);
      setTimeout(() => setCopied(null), 2000);
    });
  }, []);
  return { copied, copy };
}

// ── SEO Types ─────────────────────────────────────────────────────────────────
interface SeoCheck {
  id: string;
  category: "critical" | "important" | "good";
  status: "pass" | "warning" | "fail";
  label: string;
  value: string | null;
  recommendation: string;
  impact: "high" | "medium" | "low";
}
interface SeoResult {
  url: string;
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  fetchedAt: string;
  checks: SeoCheck[];
  keywords: { word: string; count: number; density: string }[];
  topKeywordsMissing: string[];
  summary: { passed: number; warnings: number; failed: number };
}

// Detect if recommendation contains code snippets to show in a code block
function extractCode(rec: string): { text: string; code: string | null } {
  const codePatterns = [/<[a-zA-Z][\s\S]*?>[\s\S]*?<\/[a-zA-Z]+>/, /<[a-zA-Z][^>]*\/?>/, /User-agent:[\s\S]+/, /\{[\s\S]+\}/];
  for (const p of codePatterns) {
    const m = rec.match(p);
    if (m && m[0].length > 10) {
      const code = m[0].trim();
      const text = rec.replace(code, "").trim();
      return { text: text || rec, code };
    }
  }
  return { text: rec, code: null };
}

// ── SEO Analyzer ──────────────────────────────────────────────────────────────
function SeoTab({ defaultUrl }: { defaultUrl: string }) {
  const [url, setUrl] = useState(defaultUrl);
  const [keywords, setKeywords] = useState("sphn online\nsphn test\nsphn exam\nsphn");
  const [result, setResult] = useState<SeoResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "fail" | "warning" | "pass">("all");
  const { copied, copy } = useCopy();

  const analyze = async () => {
    setLoading(true); setError(null); setResult(null);
    try {
      const kws = keywords.split("\n").map((k) => k.trim()).filter(Boolean);
      const res = await fetch("/api/seo/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, keywords: kws }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setResult(await res.json() as SeoResult);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Analysis failed");
    } finally { setLoading(false); }
  };

  const gradeColor = (g: string) => ({
    A: "text-emerald-600 bg-emerald-50 border-emerald-300",
    B: "text-blue-600 bg-blue-50 border-blue-300",
    C: "text-yellow-600 bg-yellow-50 border-yellow-300",
    D: "text-orange-600 bg-orange-50 border-orange-300",
    F: "text-red-600 bg-red-50 border-red-300",
  }[g] ?? "text-gray-600 bg-gray-50 border-gray-300");

  const statusIcon = (s: string) => s === "pass" ? "✓" : s === "warning" ? "⚠" : "✗";
  const statusStyle = (s: string) =>
    s === "pass" ? "text-emerald-700 bg-emerald-50 border-emerald-200"
    : s === "warning" ? "text-yellow-700 bg-yellow-50 border-yellow-200"
    : "text-red-700 bg-red-50 border-red-200";

  const impactBadge = (i: string) =>
    i === "high" ? "bg-red-100 text-red-700" : i === "medium" ? "bg-yellow-100 text-yellow-700" : "bg-gray-100 text-gray-600";

  const filtered = result?.checks
    .filter((c) => filter === "all" || c.status === filter)
    .sort((a, b) => {
      const order = { fail: 0, warning: 1, pass: 2 };
      const iOrder = { high: 0, medium: 1, low: 2 };
      return (order[a.status] - order[b.status]) || (iOrder[a.impact] - iOrder[b.impact]);
    }) ?? [];

  return (
    <div className="space-y-5">
      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-xl px-5 py-4 flex items-start gap-3">
        <span className="text-2xl mt-0.5">🎯</span>
        <div>
          <p className="text-sm font-bold text-blue-900">Real SEO fixes that actually rank your site on Google</p>
          <p className="text-xs text-blue-700 mt-0.5">This scanner checks your page exactly like Googlebot — title, keywords, headings, meta tags, structured data, and more. Fix the red items first to climb in search results.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Config panel */}
        <div className="bg-card rounded-xl border border-card-border shadow-sm p-5 space-y-4">
          <h2 className="font-bold text-foreground text-base">Scan Your Site</h2>
          <div className="space-y-1">
            <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest">Website URL</label>
            <input type="url" value={url} onChange={(e) => setUrl(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm font-mono focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="https://sphn.online" />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest">Target Keywords</label>
            <textarea value={keywords} onChange={(e) => setKeywords(e.target.value)} rows={4}
              className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm font-mono focus:outline-none focus:ring-2 focus:ring-ring resize-none"
              placeholder="sphn online&#10;sphn test&#10;sphn exam" />
            <p className="text-[10px] text-muted-foreground">One keyword/phrase per line</p>
          </div>
          <button onClick={analyze} disabled={loading}
            className="w-full py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-bold hover:opacity-90 disabled:opacity-50 transition-opacity">
            {loading ? "🔍 Scanning…" : "🔍 Analyze SEO"}
          </button>
          {error && <div className="text-xs text-destructive bg-red-50 border border-red-200 rounded-lg p-3">{error}</div>}

          {result && (
            <div className="space-y-3 pt-1 border-t border-border">
              <div className="flex items-center gap-4 pt-2">
                <div className={cls("w-16 h-16 rounded-xl border-2 flex items-center justify-center flex-shrink-0", gradeColor(result.grade))}>
                  <span className="text-3xl font-black">{result.grade}</span>
                </div>
                <div>
                  <p className="text-3xl font-black text-foreground leading-none">{result.score}<span className="text-sm font-normal text-muted-foreground">/100</span></p>
                  <p className="text-xs text-muted-foreground mt-1">SEO Score</p>
                  {result.score < 60 && <p className="text-[10px] text-red-600 font-medium mt-0.5">Needs urgent fixes</p>}
                  {result.score >= 60 && result.score < 80 && <p className="text-[10px] text-yellow-600 font-medium mt-0.5">Room to improve</p>}
                  {result.score >= 80 && <p className="text-[10px] text-emerald-600 font-medium mt-0.5">Looking good!</p>}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-emerald-50 border border-emerald-100 rounded-lg p-2">
                  <p className="text-xl font-black text-emerald-700">{result.summary.passed}</p>
                  <p className="text-[10px] text-emerald-600 font-semibold">Passed</p>
                </div>
                <div className="bg-yellow-50 border border-yellow-100 rounded-lg p-2">
                  <p className="text-xl font-black text-yellow-700">{result.summary.warnings}</p>
                  <p className="text-[10px] text-yellow-600 font-semibold">Warnings</p>
                </div>
                <div className="bg-red-50 border border-red-100 rounded-lg p-2">
                  <p className="text-xl font-black text-red-700">{result.summary.failed}</p>
                  <p className="text-[10px] text-red-600 font-semibold">Failed</p>
                </div>
              </div>
              {result.topKeywordsMissing.length > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3">
                  <p className="text-[10px] font-bold text-red-800 uppercase tracking-wide mb-1.5">Keywords missing from page:</p>
                  <div className="flex flex-wrap gap-1">
                    {result.topKeywordsMissing.map((k) => (
                      <span key={k} className="bg-red-100 text-red-700 text-[10px] font-mono px-1.5 py-0.5 rounded">"{k}"</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Checks */}
        <div className="lg:col-span-2 bg-card rounded-xl border border-card-border shadow-sm overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-border flex items-center justify-between gap-3 flex-wrap bg-muted/30">
            <h2 className="font-bold text-foreground">SEO Checks & Fixes</h2>
            {result && (
              <div className="flex gap-1">
                {(["all", "fail", "warning", "pass"] as const).map((f) => (
                  <button key={f} onClick={() => setFilter(f)}
                    className={cls("px-2.5 py-1 text-[11px] rounded-md font-semibold transition-colors",
                      filter === f ? "bg-primary text-primary-foreground" : "bg-background border border-border text-muted-foreground hover:bg-muted")}>
                    {f === "all" ? `All (${result.checks.length})` : f === "fail" ? `✗ Failed (${result.summary.failed})` : f === "warning" ? `⚠ Warn (${result.summary.warnings})` : `✓ Pass (${result.summary.passed})`}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="overflow-auto flex-1 max-h-[680px]">
            {!result && !loading ? (
              <div className="flex flex-col items-center justify-center py-24 text-center px-6">
                <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-4 text-3xl">🔍</div>
                <p className="text-sm font-bold text-foreground">Enter your URL and click Analyze</p>
                <p className="text-xs text-muted-foreground mt-1 max-w-xs">We check every factor Google uses to rank sites — and show exactly what HTML to add/fix.</p>
              </div>
            ) : loading ? (
              <div className="flex flex-col items-center justify-center py-24 gap-4">
                <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
                <div className="text-center">
                  <p className="text-sm font-semibold text-foreground">Fetching and analyzing your site…</p>
                  <p className="text-xs text-muted-foreground mt-1">Checking 16+ SEO factors</p>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {filtered.map((check) => {
                  const { text, code } = extractCode(check.recommendation);
                  return (
                    <div key={check.id} className={cls("px-5 py-4 transition-colors hover:bg-muted/20", check.status === "fail" && "border-l-2 border-red-400", check.status === "warning" && "border-l-2 border-yellow-400")}>
                      <div className="flex items-start gap-3">
                        <span className={cls("mt-0.5 flex-shrink-0 w-6 h-6 rounded-full border flex items-center justify-center text-xs font-bold", statusStyle(check.status))}>
                          {statusIcon(check.status)}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-semibold text-foreground">{check.label}</p>
                            <span className={cls("text-[10px] px-1.5 py-0.5 rounded font-semibold uppercase tracking-wide", impactBadge(check.impact))}>
                              {check.impact}
                            </span>
                          </div>
                          {check.value && (
                            <p className="text-xs font-mono text-muted-foreground mt-0.5 truncate">{check.value}</p>
                          )}
                          {check.status !== "pass" && (
                            <div className="mt-2 space-y-2">
                              <p className="text-xs text-foreground leading-relaxed">{text}</p>
                              {code && (
                                <div className="relative">
                                  <pre className="text-[11px] font-mono bg-gray-900 text-green-300 rounded-lg p-3 overflow-x-auto whitespace-pre-wrap leading-relaxed">{code}</pre>
                                  <button
                                    onClick={() => copy(code, check.id)}
                                    className="absolute top-2 right-2 px-2 py-1 text-[10px] font-semibold rounded bg-gray-700 hover:bg-gray-600 text-gray-200 transition-colors">
                                    {copied === check.id ? "✓ Copied!" : "📋 Copy"}
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                          {check.status === "pass" && (
                            <p className="text-xs text-emerald-700 mt-1">{check.recommendation}</p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
                {filtered.length === 0 && result && (
                  <div className="py-16 text-center text-sm text-muted-foreground">No checks match this filter.</div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {result && result.keywords.length > 0 && (
        <div className="bg-card rounded-xl border border-card-border shadow-sm p-5">
          <h3 className="font-bold text-foreground mb-3">Top Keywords Found on Your Page</h3>
          <div className="flex flex-wrap gap-2">
            {result.keywords.slice(0, 30).map((k) => (
              <span key={k.word} className="inline-flex items-center gap-1.5 bg-muted px-2.5 py-1 rounded-lg text-xs">
                <span className="font-mono font-semibold text-foreground">{k.word}</span>
                <span className="text-muted-foreground">×{k.count}</span>
                <span className="text-[10px] text-muted-foreground">({k.density})</span>
              </span>
            ))}
          </div>
          <p className="text-xs text-muted-foreground mt-3">Your target keywords should appear near the top of this list. If they don't, add them to your page's headings and body text.</p>
        </div>
      )}
    </div>
  );
}

// ── Bot Dashboard ─────────────────────────────────────────────────────────────
const MODES = [
  { value: "google", label: "Google", icon: "🔍", desc: "Google search referrer" },
  { value: "bing", label: "Bing", icon: "🅱️", desc: "Bing search referrer" },
  { value: "social", label: "Social", icon: "📱", desc: "Social media referrer" },
  { value: "mixed", label: "Mixed ⚡", icon: "⚡", desc: "Rotates all sources" },
] as const;

function BotDashboard() {
  const qc = useQueryClient();
  const [url, setUrl] = useState("https://sphn.online");
  const [visits, setVisits] = useState(100);
  const [delayMin, setDelayMin] = useState(2000);
  const [delayMax, setDelayMax] = useState(5000);
  const [mode, setMode] = useState<"google" | "bing" | "social" | "mixed">("mixed");
  const [keywords, setKeywords] = useState("sphn online\nsphn test\nsphn exam\nsphn");
  const [pingLog, setPingLog] = useState<{ service: string; success: boolean; message: string }[]>([]);
  const [pinging, setPinging] = useState(false);

  const { data: status } = useGetBotStatus({ query: { queryKey: getGetBotStatusQueryKey(), refetchInterval: 1500 } });
  const { data: history } = useGetBotHistory({ query: { queryKey: getGetBotHistoryQueryKey(), refetchInterval: 2000 } });
  const { data: stats } = useGetBotStats({ query: { queryKey: getGetBotStatsQueryKey(), refetchInterval: 2000 } });

  const startMut = useStartBot({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetBotStatusQueryKey() });
        qc.invalidateQueries({ queryKey: getGetBotHistoryQueryKey() });
        qc.invalidateQueries({ queryKey: getGetBotStatsQueryKey() });
      },
    },
  });
  const stopMut = useStopBot({ mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getGetBotStatusQueryKey() }) } });
  const pingMut = usePingSearchEngines({
    mutation: {
      onSuccess: (data) => { setPingLog(data.results ?? []); setPinging(false); },
      onError: () => setPinging(false),
    },
  });

  const isRunning = status?.isRunning ?? false;
  const progress = status?.progress ?? 0;
  const session = status?.session;

  const handleStart = () => {
    const kws = keywords.split("\n").map((k) => k.trim()).filter(Boolean);
    startMut.mutate({ data: { targetUrl: url, totalVisits: visits, delayMin, delayMax, mode, keywords: kws } });
  };

  const devInfo = (ua: string) => {
    const isMobile = ua.includes("iPhone") || (ua.includes("Android") && ua.includes("Mobile"));
    const isTablet = ua.includes("iPad");
    const browser = ua.includes("Firefox") ? "Firefox" : ua.includes("Edg/") ? "Edge" : (ua.includes("Safari") && !ua.includes("Chrome")) ? "Safari" : "Chrome";
    const type = isMobile ? "📱 Mobile" : isTablet ? "📟 Tablet" : "🖥 Desktop";
    return `${type} / ${browser}`;
  };

  const sourceStyle = (src: string) => {
    if (src.includes("→ internal")) return "bg-gray-100 text-gray-500";
    if (src.toLowerCase().includes("google")) return "bg-blue-50 text-blue-700 font-semibold";
    if (src.toLowerCase().includes("bing")) return "bg-green-50 text-green-700 font-semibold";
    if (src.toLowerCase().includes("duck")) return "bg-orange-50 text-orange-700 font-semibold";
    if (src.toLowerCase().includes("yahoo")) return "bg-purple-50 text-purple-700 font-semibold";
    return "bg-pink-50 text-pink-700 font-semibold";
  };

  const statusCell = (log: { success: boolean; statusCode: number | null; errorMessage: string | null }) => {
    if (!log.success) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-50 text-red-700 border border-red-200">
          ✗ {log.errorMessage?.includes("HTTP") ? log.errorMessage : "Failed"}
        </span>
      );
    }
    const sc = log.statusCode;
    if (sc === 200 || sc === 201) return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">✓ {sc}</span>;
    if (sc && sc >= 300 && sc < 400) return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">↪ {sc}</span>;
    return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">⚠ {sc}</span>;
  };

  const remaining = session ? session.totalVisits - session.completedVisits : 0;
  const eta = fmtEta(remaining, stats?.avgResponseTime ?? null);

  return (
    <div className="space-y-4">
      {/* Real browser banner */}
      <div className="bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 rounded-xl px-4 py-3 flex items-center gap-3">
        <span className="text-xl">🌐</span>
        <div className="flex-1">
          <p className="text-xs font-bold text-emerald-800">Real Browser Mode — Chromium 138</p>
          <p className="text-[11px] text-emerald-700">Every visit opens a real Chrome browser tab. Bypasses Cloudflare, fires Google Analytics, loads the full page. Visits take 2–5 seconds each (like a real human).</p>
        </div>
        <div className="flex-shrink-0 bg-emerald-100 border border-emerald-300 rounded-lg px-2.5 py-1.5 text-center">
          <p className="text-[10px] font-bold text-emerald-700 uppercase tracking-wide">Status</p>
          <p className="text-xs font-black text-emerald-800">{isRunning ? "🟢 Active" : "⚪ Idle"}</p>
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { label: "Total Visits", value: stats?.totalVisits ?? 0, color: "text-primary", sub: `${stats?.totalSessions ?? 0} session${(stats?.totalSessions ?? 0) !== 1 ? "s" : ""}` },
          { label: "Successful", value: stats?.successfulVisits ?? 0, color: "text-emerald-600", sub: "200 OK" },
          { label: "Failed", value: stats?.failedVisits ?? 0, color: "text-red-500", sub: "network errors" },
          { label: "Success Rate", value: `${stats?.successRate ?? 0}%`, color: stats && stats.successRate >= 80 ? "text-emerald-600" : "text-amber-600", sub: "of visits" },
          { label: "Avg Load Time", value: stats?.avgResponseTime ? fmt(stats.avgResponseTime) : "—", color: "text-blue-600", sub: "per page" },
        ].map((s) => (
          <div key={s.label} className="bg-card rounded-xl border border-card-border p-4 shadow-sm">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest">{s.label}</p>
            <p className={cls("text-2xl font-black mt-1 leading-none", s.color)}>{s.value}</p>
            <p className="text-[10px] text-muted-foreground mt-1">{s.sub}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* Config */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-card rounded-xl border border-card-border shadow-sm p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-foreground">Bot Configuration</h2>
              {session && (
                <span className={cls("text-[11px] px-2 py-0.5 rounded-full font-bold border",
                  session.status === "running" ? "bg-emerald-50 text-emerald-700 border-emerald-200" :
                  session.status === "completed" ? "bg-blue-50 text-blue-700 border-blue-200" :
                  "bg-amber-50 text-amber-700 border-amber-200")}>
                  {session.status === "running" ? "● Running" : session.status === "completed" ? "✓ Done" : "■ Stopped"}
                </span>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest">Target URL</label>
              <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} disabled={isRunning}
                className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm font-mono focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
                placeholder="https://example.com" />
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest">Traffic Source</label>
              <div className="grid grid-cols-2 gap-2">
                {MODES.map((m) => (
                  <button key={m.value} onClick={() => !isRunning && setMode(m.value)} disabled={isRunning}
                    className={cls("text-left px-3 py-2.5 rounded-lg border text-xs transition-all disabled:opacity-50",
                      mode === m.value ? "border-primary bg-primary/5 text-primary font-semibold" : "border-border hover:border-primary/40 text-foreground")}>
                    <div className="font-semibold">{m.icon} {m.label}</div>
                    <div className="text-muted-foreground mt-0.5 text-[10px] leading-tight">{m.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest">Search Keywords</label>
              <textarea value={keywords} onChange={(e) => setKeywords(e.target.value)} disabled={isRunning} rows={3}
                className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm font-mono focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50 resize-none"
                placeholder="sphn online&#10;sphn test&#10;sphn.online" />
              <p className="text-[10px] text-muted-foreground">Used as Google/Bing search terms before clicking your site</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest">Total Visits</label>
                <input type="number" value={visits} onChange={(e) => setVisits(Number(e.target.value))} disabled={isRunning} min={1} max={10000}
                  className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50" />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest">Session Gap</label>
                <div className="flex gap-1 items-center">
                  <select value={delayMin} onChange={(e) => setDelayMin(Number(e.target.value))} disabled={isRunning}
                    className="flex-1 px-2 py-2 rounded-lg border border-input bg-background text-xs focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50">
                    {[500,1000,2000,3000,5000,10000,15000,30000].map(v => <option key={v} value={v}>{v < 1000 ? `${v}ms` : `${v/1000}s`}</option>)}
                  </select>
                  <span className="text-muted-foreground text-xs font-bold">–</span>
                  <select value={delayMax} onChange={(e) => setDelayMax(Number(e.target.value))} disabled={isRunning}
                    className="flex-1 px-2 py-2 rounded-lg border border-input bg-background text-xs focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50">
                    {[1000,2000,3000,5000,10000,15000,30000,60000].map(v => <option key={v} value={v}>{v < 1000 ? `${v}ms` : `${v/1000}s`}</option>)}
                  </select>
                </div>
              </div>
            </div>

            {session && (
              <div className="space-y-2 bg-muted/30 rounded-lg p-3">
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground font-medium">Progress</span>
                  <span className="font-bold text-foreground">{session.completedVisits} / {session.totalVisits} visits</span>
                </div>
                <div className="h-2.5 bg-secondary rounded-full overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-primary to-blue-400 rounded-full transition-all duration-700" style={{ width: `${progress}%` }} />
                </div>
                <div className="flex justify-between text-[10px] text-muted-foreground">
                  <span>{progress}% complete</span>
                  <span>ETA: {isRunning ? eta : "—"}</span>
                </div>
              </div>
            )}

            <div className="flex gap-2">
              <button onClick={handleStart} disabled={isRunning || startMut.isPending}
                className="flex-1 py-3 rounded-lg bg-gradient-to-r from-primary to-blue-500 text-primary-foreground text-sm font-bold hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity shadow-sm">
                {startMut.isPending ? "Starting…" : "▶ Start Bot"}
              </button>
              <button onClick={() => stopMut.mutate({})} disabled={!isRunning}
                className="flex-1 py-3 rounded-lg bg-red-500 text-white text-sm font-bold hover:bg-red-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm">
                ■ Stop
              </button>
            </div>
          </div>

          {/* Ping */}
          <div className="bg-card rounded-xl border border-card-border shadow-sm p-5 space-y-3">
            <div>
              <h2 className="font-bold text-foreground">Ping Search Engines</h2>
              <p className="text-xs text-muted-foreground mt-0.5">Tells Google & Bing your site exists — accelerates indexing.</p>
            </div>
            <button onClick={() => { setPinging(true); setPingLog([]); pingMut.mutate({ data: { url } }); }} disabled={pinging}
              className="w-full py-2.5 rounded-lg border-2 border-primary text-primary text-sm font-bold hover:bg-primary hover:text-primary-foreground disabled:opacity-50 transition-colors">
              {pinging ? "📡 Pinging…" : "📡 Ping Google, Bing & More"}
            </button>
            {pingLog.length > 0 && (
              <div className="space-y-1.5 bg-muted/30 rounded-lg p-3">
                {pingLog.map((r, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs">
                    <span className={r.success ? "text-emerald-600 font-bold" : "text-red-500 font-bold"}>{r.success ? "✓" : "✗"}</span>
                    <span className="font-semibold text-foreground">{r.service}</span>
                    <span className="text-muted-foreground text-[10px] ml-auto">{r.message}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Live log */}
        <div className="lg:col-span-3 bg-card rounded-xl border border-card-border shadow-sm overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-border flex items-center justify-between bg-muted/30">
            <div className="flex items-center gap-2.5">
              <h2 className="font-bold text-foreground">Live Visit Log</h2>
              {isRunning && (
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-[10px] text-emerald-600 font-semibold">Live</span>
                </div>
              )}
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="font-medium">{history?.length ?? 0} entries</span>
              {stats?.avgResponseTime && <span className="bg-muted rounded px-2 py-0.5">{fmt(stats.avgResponseTime)} avg</span>}
            </div>
          </div>

          <div className="overflow-auto flex-1 max-h-[600px]">
            {!history || history.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center px-6">
                <div className="text-5xl mb-4">🤖</div>
                <p className="text-sm font-bold text-foreground">No visits yet</p>
                <p className="text-xs text-muted-foreground mt-1">Configure the bot and click ▶ Start Bot</p>
                <div className="mt-4 bg-muted/50 rounded-xl px-4 py-3 text-[11px] text-muted-foreground max-w-xs text-left space-y-1">
                  <p className="font-semibold text-foreground">What happens when you start:</p>
                  <p>1. A real Chrome browser opens</p>
                  <p>2. It searches Google for your keyword</p>
                  <p>3. It visits your site with the search referrer</p>
                  <p>4. Analytics fires as if a real user visited</p>
                </div>
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-card border-b border-border z-10">
                  <tr className="bg-muted/40">
                    <th className="text-left px-3 py-2.5 font-semibold text-muted-foreground">#</th>
                    <th className="text-left px-3 py-2.5 font-semibold text-muted-foreground">Status</th>
                    <th className="text-left px-3 py-2.5 font-semibold text-muted-foreground">Source</th>
                    <th className="text-left px-3 py-2.5 font-semibold text-muted-foreground">Keyword</th>
                    <th className="text-left px-3 py-2.5 font-semibold text-muted-foreground">Device</th>
                    <th className="text-right px-3 py-2.5 font-semibold text-muted-foreground">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((log) => (
                    <tr key={log.id} className="border-b border-border last:border-0 hover:bg-muted/20 transition-colors">
                      <td className="px-3 py-2.5 font-mono text-muted-foreground text-[11px]">{log.visitNumber}</td>
                      <td className="px-3 py-2.5">{statusCell(log)}</td>
                      <td className="px-3 py-2.5">
                        <span className={cls("text-[11px] px-2 py-0.5 rounded-md", sourceStyle(log.source))}>{log.source}</span>
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground font-mono text-[11px] max-w-[120px] truncate">{log.keyword ?? "—"}</td>
                      <td className="px-3 py-2.5 text-muted-foreground text-[11px] whitespace-nowrap">{devInfo(log.userAgent)}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                        {log.responseTime != null ? fmt(log.responseTime) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Root ──────────────────────────────────────────────────────────────────────
type TabId = "bot" | "seo";

function Root() {
  const [tab, setTab] = useState<TabId>("bot");
  const [botUrl] = useState("https://sphn.online");

  const tabs: { id: TabId; label: string; icon: string }[] = [
    { id: "bot", label: "Traffic Bot", icon: "🤖" },
    { id: "seo", label: "SEO Analyzer", icon: "🎯" },
  ];

  return (
    <QueryClientProvider client={queryClient}>
      <div className="min-h-screen bg-background">
        {/* Header */}
        <header className="sticky top-0 z-50 bg-card/95 backdrop-blur border-b border-border shadow-sm">
          <div className="max-w-7xl mx-auto px-4 sm:px-6">
            <div className="flex items-center justify-between h-14">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary to-blue-500 flex items-center justify-center text-sm">🤖</div>
                <div>
                  <p className="text-sm font-black text-foreground leading-none">SEO & Traffic Tool</p>
                  <p className="text-[10px] text-muted-foreground">Rank higher on Google + boost traffic</p>
                </div>
              </div>
              <div className="flex items-center gap-1 bg-muted rounded-xl p-1">
                {tabs.map((t) => (
                  <button key={t.id} onClick={() => setTab(t.id)}
                    className={cls("px-4 py-2 rounded-lg text-sm font-semibold transition-all",
                      tab === t.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                    {t.icon} {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </header>

        {/* Content */}
        <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
          {tab === "bot" ? <BotDashboard /> : <SeoTab defaultUrl={botUrl} />}
        </main>
      </div>
    </QueryClientProvider>
  );
}

export default Root;
