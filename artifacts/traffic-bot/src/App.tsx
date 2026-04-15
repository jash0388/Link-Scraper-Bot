import { useState } from "react";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import {
  useStartBot,
  useStopBot,
  usePingSearchEngines,
  useGetBotStatus,
  useGetBotHistory,
  useGetBotStats,
  getGetBotStatusQueryKey,
  getGetBotHistoryQueryKey,
  getGetBotStatsQueryKey,
} from "@workspace/api-client-react";

const queryClient = new QueryClient();

const MODES = [
  { value: "google", label: "Google Search", icon: "🔍", desc: "Referrer set to Google results" },
  { value: "bing", label: "Bing Search", icon: "🅱️", desc: "Referrer set to Bing search results" },
  { value: "social", label: "Social Media", icon: "📱", desc: "Referrer from Facebook, Instagram, Twitter etc." },
  { value: "mixed", label: "Mixed (Best)", icon: "⚡", desc: "Rotates between Google, Bing, DuckDuckGo and social" },
] as const;

function tag(label: string, color: string) {
  return `inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${color}`;
}

// ── SEO Types ──────────────────────────────────────────────────────────────────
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

// ── SEO Analyzer Tab ──────────────────────────────────────────────────────────
function SeoTab({ defaultUrl }: { defaultUrl: string }) {
  const [url, setUrl] = useState(defaultUrl);
  const [keywords, setKeywords] = useState("sphn online\nsphn test\nsphn exam\nsphn");
  const [result, setResult] = useState<SeoResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "fail" | "warning" | "pass">("all");

  const analyze = async () => {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const kws = keywords.split("\n").map((k) => k.trim()).filter(Boolean);
      const res = await fetch("/api/seo/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, keywords: kws }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json() as SeoResult;
      setResult(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Analysis failed");
    } finally {
      setLoading(false);
    }
  };

  const gradeColor = (g: string) => {
    if (g === "A") return "text-emerald-600 bg-emerald-50 border-emerald-200";
    if (g === "B") return "text-blue-600 bg-blue-50 border-blue-200";
    if (g === "C") return "text-yellow-600 bg-yellow-50 border-yellow-200";
    if (g === "D") return "text-orange-600 bg-orange-50 border-orange-200";
    return "text-red-600 bg-red-50 border-red-200";
  };

  const statusIcon = (s: string) => s === "pass" ? "✓" : s === "warning" ? "⚠" : "✗";
  const statusColor = (s: string) => s === "pass"
    ? "text-emerald-700 bg-emerald-50 border-emerald-200"
    : s === "warning"
      ? "text-yellow-700 bg-yellow-50 border-yellow-200"
      : "text-red-700 bg-red-50 border-red-200";
  const impactDot = (i: string) => i === "high" ? "bg-red-400" : i === "medium" ? "bg-yellow-400" : "bg-gray-300";

  const filtered = result?.checks.filter((c) => filter === "all" || c.status === filter) ?? [];

  return (
    <div className="space-y-5">
      {/* Info banner */}
      <div className="bg-blue-50 border border-blue-200 rounded-xl px-5 py-3 flex items-start gap-3">
        <span className="text-blue-600 text-lg mt-0.5">🎯</span>
        <div>
          <p className="text-sm font-semibold text-blue-800">Real SEO fixes that actually rank your site on Google</p>
          <p className="text-xs text-blue-700 mt-0.5">
            This scanner checks your page exactly like Googlebot does — title tags, keywords, headings, meta data, structured data, and more. Fix the red items first to move up in search results.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Config */}
        <div className="bg-card rounded-xl border border-card-border shadow-sm p-5 space-y-4">
          <h2 className="font-semibold text-foreground">Scan Your Site</h2>
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Website URL</label>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm font-mono focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="https://sphn.online"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Target Keywords (one per line)</label>
            <textarea
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              rows={4}
              className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm font-mono focus:outline-none focus:ring-2 focus:ring-ring resize-none"
              placeholder="sphn online&#10;sphn test&#10;sphn exam"
            />
            <p className="text-[10px] text-muted-foreground">Enter the exact search terms you want to rank for</p>
          </div>
          <button onClick={analyze} disabled={loading}
            className="w-full py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity">
            {loading ? "🔍 Scanning…" : "🔍 Analyze SEO"}
          </button>

          {error && (
            <div className="text-xs text-destructive bg-red-50 border border-red-200 rounded-lg p-3">{error}</div>
          )}

          {result && (
            <div className="space-y-3 pt-1">
              {/* Grade */}
              <div className="flex items-center gap-3">
                <div className={`w-16 h-16 rounded-xl border-2 flex items-center justify-center ${gradeColor(result.grade)}`}>
                  <span className="text-3xl font-black">{result.grade}</span>
                </div>
                <div>
                  <p className="text-2xl font-black text-foreground">{result.score}<span className="text-sm text-muted-foreground">/100</span></p>
                  <p className="text-xs text-muted-foreground">SEO Score</p>
                </div>
              </div>
              {/* Summary */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-emerald-50 rounded-lg p-2">
                  <p className="text-lg font-bold text-emerald-700">{result.summary.passed}</p>
                  <p className="text-[10px] text-emerald-600 font-medium">Passed</p>
                </div>
                <div className="bg-yellow-50 rounded-lg p-2">
                  <p className="text-lg font-bold text-yellow-700">{result.summary.warnings}</p>
                  <p className="text-[10px] text-yellow-600 font-medium">Warnings</p>
                </div>
                <div className="bg-red-50 rounded-lg p-2">
                  <p className="text-lg font-bold text-red-700">{result.summary.failed}</p>
                  <p className="text-[10px] text-red-600 font-medium">Failed</p>
                </div>
              </div>
              {/* Missing keywords */}
              {result.topKeywordsMissing.length > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3">
                  <p className="text-xs font-semibold text-red-800 mb-1">Keywords NOT on your page:</p>
                  {result.topKeywordsMissing.map((k) => (
                    <span key={k} className="inline-block bg-red-100 text-red-700 text-[10px] font-mono px-1.5 py-0.5 rounded mr-1 mb-1">"{k}"</span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Checks list */}
        <div className="lg:col-span-2 bg-card rounded-xl border border-card-border shadow-sm overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-border flex items-center justify-between gap-3 flex-wrap">
            <h2 className="font-semibold text-foreground">SEO Checks & Fixes</h2>
            {result && (
              <div className="flex gap-1">
                {(["all", "fail", "warning", "pass"] as const).map((f) => (
                  <button key={f} onClick={() => setFilter(f)}
                    className={`px-2.5 py-1 text-xs rounded-md font-medium transition-colors ${filter === f ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/80"}`}>
                    {f === "all" ? "All" : f === "fail" ? "❌ Failed" : f === "warning" ? "⚠ Warnings" : "✓ Passed"}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="overflow-auto flex-1 max-h-[650px]">
            {!result && !loading ? (
              <div className="flex flex-col items-center justify-center py-20 text-center px-6">
                <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mb-4 text-2xl">🔍</div>
                <p className="text-sm font-semibold text-foreground">Enter your URL and click Analyze</p>
                <p className="text-xs text-muted-foreground mt-1 max-w-xs">We'll check every factor Google uses to rank your site and show you exactly what to fix.</p>
              </div>
            ) : loading ? (
              <div className="flex flex-col items-center justify-center py-20 gap-3">
                <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
                <p className="text-sm text-muted-foreground">Fetching and analyzing your site…</p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {filtered.map((check) => (
                  <div key={check.id} className="px-5 py-4 hover:bg-muted/20 transition-colors">
                    <div className="flex items-start gap-3">
                      <span className={`mt-0.5 flex-shrink-0 w-6 h-6 rounded-full border flex items-center justify-center text-xs font-bold ${statusColor(check.status)}`}>
                        {statusIcon(check.status)}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-semibold text-foreground">{check.label}</p>
                          <span className={`w-2 h-2 rounded-full flex-shrink-0 ${impactDot(check.impact)}`} title={`${check.impact} impact`} />
                          <span className="text-[10px] text-muted-foreground uppercase tracking-wide">{check.impact} impact</span>
                        </div>
                        {check.value && (
                          <p className="text-xs font-mono text-muted-foreground mt-0.5 truncate max-w-full">{check.value}</p>
                        )}
                        {check.status !== "pass" && (
                          <div className="mt-2 bg-muted/50 rounded-lg px-3 py-2">
                            <p className="text-xs text-foreground whitespace-pre-wrap leading-relaxed">{check.recommendation}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                {filtered.length === 0 && result && (
                  <div className="py-12 text-center text-sm text-muted-foreground">No checks match this filter.</div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Top keywords found */}
      {result && result.keywords.length > 0 && (
        <div className="bg-card rounded-xl border border-card-border shadow-sm p-5">
          <h3 className="font-semibold text-foreground mb-3">Top Keywords Found on Your Page</h3>
          <div className="flex flex-wrap gap-2">
            {result.keywords.slice(0, 30).map((k) => (
              <span key={k.word} className="inline-flex items-center gap-1.5 bg-muted px-2.5 py-1 rounded-lg text-xs">
                <span className="font-mono font-medium text-foreground">{k.word}</span>
                <span className="text-muted-foreground">×{k.count}</span>
                <span className="text-[10px] text-muted-foreground">({k.density})</span>
              </span>
            ))}
          </div>
          <p className="text-xs text-muted-foreground mt-3">These are the words Google uses to determine what your page is about. Your target keywords should appear near the top of this list.</p>
        </div>
      )}
    </div>
  );
}

// ── Bot Dashboard ─────────────────────────────────────────────────────────────
function BotDashboard() {
  const qc = useQueryClient();
  const [url, setUrl] = useState("https://sphn.online");
  const [visits, setVisits] = useState(500);
  const [delayMin, setDelayMin] = useState(1000);
  const [delayMax, setDelayMax] = useState(3000);
  const [mode, setMode] = useState<"google" | "bing" | "social" | "mixed">("mixed");
  const [keywords, setKeywords] = useState("sphn online\nsphn test\nsphn exam\nsphn");
  const [pingLog, setPingLog] = useState<{ service: string; success: boolean; message: string }[]>([]);
  const [pinging, setPinging] = useState(false);

  const { data: status } = useGetBotStatus({
    query: { queryKey: getGetBotStatusQueryKey(), refetchInterval: 1500 },
  });
  const { data: history } = useGetBotHistory({
    query: { queryKey: getGetBotHistoryQueryKey(), refetchInterval: 2000 },
  });
  const { data: stats } = useGetBotStats({
    query: { queryKey: getGetBotStatsQueryKey(), refetchInterval: 2000 },
  });

  const startMut = useStartBot({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetBotStatusQueryKey() });
        qc.invalidateQueries({ queryKey: getGetBotHistoryQueryKey() });
        qc.invalidateQueries({ queryKey: getGetBotStatsQueryKey() });
      },
    },
  });
  const stopMut = useStopBot({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getGetBotStatusQueryKey() }) },
  });
  const pingMut = usePingSearchEngines({
    mutation: {
      onSuccess: (data) => {
        setPingLog(data.results ?? []);
        setPinging(false);
      },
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

  const handlePing = () => {
    setPinging(true);
    setPingLog([]);
    pingMut.mutate({ data: { url } });
  };

  const statusBadge = () => {
    if (!session) return <span className={tag("Idle", "bg-gray-100 text-gray-500")}>Idle</span>;
    if (session.status === "running") return <span className={tag("Running", "bg-emerald-100 text-emerald-700")}>● Running</span>;
    if (session.status === "completed") return <span className={tag("Done", "bg-blue-100 text-blue-700")}>✓ Completed</span>;
    return <span className={tag("Stopped", "bg-amber-100 text-amber-700")}>■ Stopped</span>;
  };

  const sourceColor = (src: string) => {
    if (src.includes("→ internal")) return "bg-gray-100 text-gray-600";
    if (src.toLowerCase().includes("google")) return "bg-blue-50 text-blue-700";
    if (src.toLowerCase().includes("bing")) return "bg-green-50 text-green-700";
    if (src.toLowerCase().includes("duck")) return "bg-orange-50 text-orange-700";
    return "bg-purple-50 text-purple-700";
  };

  const fmt = (ms: number) => ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;

  return (
    <div className="space-y-5">
      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Total Visits", value: stats?.totalVisits ?? 0, color: "text-primary" },
          { label: "Successful", value: stats?.successfulVisits ?? 0, color: "text-emerald-600" },
          { label: "Failed", value: stats?.failedVisits ?? 0, color: "text-destructive" },
          { label: "Success Rate", value: `${stats?.successRate ?? 0}%`, color: "text-blue-600" },
        ].map((s) => (
          <div key={s.label} className="bg-card rounded-xl border border-card-border p-4 shadow-sm">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{s.label}</p>
            <p className={`text-3xl font-bold mt-1 ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* Config */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-card rounded-xl border border-card-border shadow-sm p-5 space-y-4">
            <h2 className="font-semibold text-foreground">Bot Configuration</h2>

            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Target URL</label>
              <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} disabled={isRunning}
                className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm font-mono focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
                placeholder="https://example.com" />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Traffic Source</label>
              <div className="grid grid-cols-2 gap-2">
                {MODES.map((m) => (
                  <button key={m.value} onClick={() => !isRunning && setMode(m.value)} disabled={isRunning}
                    className={`text-left px-3 py-2 rounded-lg border text-xs transition-all disabled:opacity-50 ${mode === m.value ? "border-primary bg-accent text-accent-foreground font-medium" : "border-border hover:border-primary/50 text-foreground"}`}>
                    <div className="font-medium">{m.icon} {m.label}</div>
                    <div className="text-muted-foreground mt-0.5 text-[10px] leading-tight">{m.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Search Keywords (one per line)</label>
              <textarea value={keywords} onChange={(e) => setKeywords(e.target.value)} disabled={isRunning} rows={3}
                className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm font-mono focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50 resize-none"
                placeholder="sphn online&#10;sphn test&#10;sphn.online" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Total Page Views</label>
                <input type="number" value={visits} onChange={(e) => setVisits(Number(e.target.value))} disabled={isRunning} min={1}
                  className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Session Interval</label>
                <div className="flex gap-1 items-center">
                  <select value={delayMin} onChange={(e) => setDelayMin(Number(e.target.value))} disabled={isRunning}
                    className="flex-1 px-2 py-2 rounded-lg border border-input bg-background text-xs focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50">
                    {[500,1000,2000,3000,5000,10000,15000,20000].map(v => <option key={v} value={v}>{v < 1000 ? `${v}ms` : `${v/1000}s`}</option>)}
                  </select>
                  <span className="text-muted-foreground text-xs">–</span>
                  <select value={delayMax} onChange={(e) => setDelayMax(Number(e.target.value))} disabled={isRunning}
                    className="flex-1 px-2 py-2 rounded-lg border border-input bg-background text-xs focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50">
                    {[1000,2000,3000,5000,10000,15000,30000,45000,60000].map(v => <option key={v} value={v}>{v < 1000 ? `${v}ms` : `${v/1000}s`}</option>)}
                  </select>
                </div>
              </div>
            </div>

            {session && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Progress</span>
                  <span className="font-medium">{session.completedVisits}/{session.totalVisits} visits</span>
                </div>
                <div className="h-2 bg-secondary rounded-full overflow-hidden">
                  <div className="h-full bg-primary rounded-full transition-all duration-700" style={{ width: `${progress}%` }} />
                </div>
              </div>
            )}

            <div className="flex gap-2">
              <button onClick={handleStart} disabled={isRunning || startMut.isPending}
                className="flex-1 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity">
                {startMut.isPending ? "Starting…" : "▶ Start Bot"}
              </button>
              <button onClick={() => stopMut.mutate({})} disabled={!isRunning}
                className="flex-1 py-2.5 rounded-lg bg-destructive text-destructive-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity">
                ■ Stop
              </button>
            </div>
          </div>

          {/* Ping */}
          <div className="bg-card rounded-xl border border-card-border shadow-sm p-5 space-y-3">
            <div>
              <h2 className="font-semibold text-foreground">Ping Search Engines</h2>
              <p className="text-xs text-muted-foreground mt-0.5">Tells Google & Bing your site exists — gets it indexed faster.</p>
            </div>
            <button onClick={handlePing} disabled={pinging}
              className="w-full py-2.5 rounded-lg border border-primary text-primary text-sm font-semibold hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
              {pinging ? "Pinging…" : "📡 Ping Google, Bing & More"}
            </button>
            {pingLog.length > 0 && (
              <div className="space-y-1.5">
                {pingLog.map((r, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs">
                    <span className={r.success ? "text-emerald-600" : "text-destructive"}>{r.success ? "✓" : "✗"}</span>
                    <span className="font-medium text-foreground">{r.service}</span>
                    <span className="text-muted-foreground">{r.message}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Visit log */}
        <div className="lg:col-span-3 bg-card rounded-xl border border-card-border shadow-sm overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="font-semibold text-foreground">Live Visit Log</h2>
              {isRunning && <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />}
            </div>
            <span className="text-xs text-muted-foreground">{history?.length ?? 0} entries</span>
          </div>
          <div className="overflow-auto flex-1 max-h-[600px]">
            {!history || history.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="text-3xl mb-3">🤖</div>
                <p className="text-sm font-medium text-foreground">No visits yet</p>
                <p className="text-xs text-muted-foreground mt-1">Start the bot to see the live log</p>
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-card border-b border-border z-10">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium text-muted-foreground">#</th>
                    <th className="text-left px-4 py-2.5 font-medium text-muted-foreground">Status</th>
                    <th className="text-left px-4 py-2.5 font-medium text-muted-foreground">Source</th>
                    <th className="text-left px-4 py-2.5 font-medium text-muted-foreground">Keyword</th>
                    <th className="text-left px-4 py-2.5 font-medium text-muted-foreground">Device</th>
                    <th className="text-left px-4 py-2.5 font-medium text-muted-foreground">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((log) => {
                    const ua = log.userAgent;
                    const dev = ua.includes("iPhone") || (ua.includes("Android") && ua.includes("Mobile")) ? "📱 Mobile"
                      : ua.includes("iPad") ? "📟 Tablet" : "🖥 Desktop";
                    const browser = ua.includes("Firefox") ? "Firefox" : ua.includes("Edg/") ? "Edge"
                      : (ua.includes("Safari") && !ua.includes("Chrome")) ? "Safari" : "Chrome";
                    return (
                      <tr key={log.id} className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-2.5 font-mono text-muted-foreground">{log.visitNumber}</td>
                        <td className="px-4 py-2.5">
                          {(() => {
                            const sc = log.statusCode;
                            if (!log.success) return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium bg-red-50 text-red-700">✗ Failed</span>;
                            if (sc && sc >= 400) return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium bg-amber-50 text-amber-700" title={`HTTP ${sc}`}>⚠ {sc}</span>;
                            return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium bg-emerald-50 text-emerald-700">✓ {sc ?? "OK"}</span>;
                          })()}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className={`px-2 py-0.5 rounded-full font-medium ${sourceColor(log.source ?? "")}`}>{log.source}</span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-muted-foreground max-w-[120px] truncate">{log.keyword ?? "—"}</td>
                        <td className="px-4 py-2.5 text-foreground">{dev} <span className="text-muted-foreground">/ {browser}</span></td>
                        <td className="px-4 py-2.5 font-mono text-muted-foreground">{log.responseTime != null ? fmt(log.responseTime) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {stats && stats.avgResponseTime != null && (
        <div className="bg-card rounded-xl border border-card-border shadow-sm px-5 py-4 flex flex-wrap gap-8">
          <div><p className="text-xs text-muted-foreground">Avg Response</p><p className="text-lg font-bold text-foreground mt-0.5">{fmt(stats.avgResponseTime)}</p></div>
          <div><p className="text-xs text-muted-foreground">Sessions Run</p><p className="text-lg font-bold text-foreground mt-0.5">{stats.totalSessions}</p></div>
          {session?.startedAt && (
            <div><p className="text-xs text-muted-foreground">Started</p><p className="text-lg font-bold text-foreground mt-0.5">{new Date(session.startedAt).toLocaleTimeString()}</p></div>
          )}
          {session && (
            <div><p className="text-xs text-muted-foreground">Mode</p><p className="text-lg font-bold text-foreground mt-0.5 capitalize">{session.mode}</p></div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Root App ──────────────────────────────────────────────────────────────────
type TabId = "bot" | "seo";

function Root() {
  const [tab, setTab] = useState<TabId>("bot");
  const [botUrl] = useState("https://sphn.online");

  const tabs: { id: TabId; label: string; icon: string }[] = [
    { id: "seo", label: "SEO Analyzer", icon: "🎯" },
    { id: "bot", label: "Traffic Bot", icon: "🤖" },
  ];

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="border-b border-border bg-card shadow-sm sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-6 py-3 flex items-center gap-4">
          <div className="w-9 h-9 rounded-xl bg-primary flex items-center justify-center shadow-sm flex-shrink-0">
            <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>
          <div>
            <h1 className="text-base font-bold text-foreground leading-none">SEO & Traffic Tool</h1>
            <p className="text-xs text-muted-foreground mt-0.5">Rank higher on Google + boost traffic</p>
          </div>
          {/* Tab switcher */}
          <div className="ml-auto flex items-center gap-1 bg-muted p-1 rounded-lg">
            {tabs.map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 text-sm font-medium rounded-md transition-all ${tab === t.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
                {t.icon} {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 py-6">
        {tab === "seo" ? <SeoTab defaultUrl={botUrl} /> : <BotDashboard />}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Root />
    </QueryClientProvider>
  );
}
