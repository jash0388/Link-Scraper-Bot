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
  { value: "google", label: "Google Search", icon: "🔍", desc: "Referrer set to Google results — your analytics counts it as organic search" },
  { value: "bing", label: "Bing Search", icon: "🅱️", desc: "Referrer set to Bing search results" },
  { value: "social", label: "Social Media", icon: "📱", desc: "Referrer from Facebook, Instagram, Twitter etc." },
  { value: "mixed", label: "Mixed (Best)", icon: "⚡", desc: "Rotates between Google, Bing, DuckDuckGo and social — most natural pattern" },
] as const;

function tag(label: string, color: string) {
  return `inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${color}`;
}

function BotDashboard() {
  const qc = useQueryClient();
  const [url, setUrl] = useState("https://sphn.online");
  const [visits, setVisits] = useState(500);
  const [delayMin, setDelayMin] = useState(1000);
  const [delayMax, setDelayMax] = useState(3000);
  const [mode, setMode] = useState<"google" | "bing" | "social" | "mixed">("mixed");
  const [keywords, setKeywords] = useState("sphn online\nsphn test\nsphn.online");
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
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="border-b border-border bg-card shadow-sm sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-6 py-3 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-primary flex items-center justify-center shadow-sm">
            <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>
          <div>
            <h1 className="text-base font-bold text-foreground leading-none">Traffic Bot</h1>
            <p className="text-xs text-muted-foreground mt-0.5">No Google automation — zero IP ban risk</p>
          </div>
          <div className="ml-auto flex items-center gap-3">
            {statusBadge()}
            {isRunning && (
              <span className="text-xs text-muted-foreground font-mono">{session?.completedVisits}/{session?.totalVisits}</span>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 py-6 space-y-5">

        {/* Safety notice */}
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-5 py-3 flex items-start gap-3">
          <span className="text-emerald-600 text-lg mt-0.5">🛡️</span>
          <div>
            <p className="text-sm font-semibold text-emerald-800">Human session simulation — 100% safe, zero IP ban risk</p>
            <p className="text-xs text-emerald-700 mt-0.5">
              Each "visitor" lands from a search result, <strong>reads the page</strong> (bell-curve reading time), then <strong>clicks through 1–3 internal pages</strong> like a real user. Referrers are set locally — Google's servers are never contacted. Delays use a natural gaussian distribution, not a uniform random.
            </p>
          </div>
        </div>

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

            {/* Bot config card */}
            <div className="bg-card rounded-xl border border-card-border shadow-sm p-5 space-y-4">
              <h2 className="font-semibold text-foreground">Bot Configuration</h2>

              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Target URL</label>
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  disabled={isRunning}
                  className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm font-mono focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
                  placeholder="https://example.com"
                />
              </div>

              {/* Mode */}
              <div className="space-y-2">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Traffic Source</label>
                <div className="grid grid-cols-2 gap-2">
                  {MODES.map((m) => (
                    <button
                      key={m.value}
                      onClick={() => !isRunning && setMode(m.value)}
                      disabled={isRunning}
                      className={`text-left px-3 py-2 rounded-lg border text-xs transition-all disabled:opacity-50 ${
                        mode === m.value
                          ? "border-primary bg-accent text-accent-foreground font-medium"
                          : "border-border hover:border-primary/50 text-foreground"
                      }`}
                    >
                      <div className="font-medium">{m.icon} {m.label}</div>
                      <div className="text-muted-foreground mt-0.5 text-[10px] leading-tight">{m.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Keywords */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Search Keywords (one per line)</label>
                <textarea
                  value={keywords}
                  onChange={(e) => setKeywords(e.target.value)}
                  disabled={isRunning}
                  rows={3}
                  className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm font-mono focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50 resize-none"
                  placeholder="sphn online&#10;sphn test&#10;sphn.online"
                />
                <p className="text-[10px] text-muted-foreground">Used to build realistic search referrer URLs</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Total Page Views</label>
                  <input
                    type="number"
                    value={visits}
                    onChange={(e) => setVisits(Number(e.target.value))}
                    disabled={isRunning}
                    min={1}
                    className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
                  />
                  <p className="text-[10px] text-muted-foreground">Each session visits 1–4 pages</p>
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
                  <p className="text-[10px] text-muted-foreground">Time between sessions (plus reading time)</p>
                </div>
              </div>

              {/* Progress */}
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

            {/* Ping card */}
            <div className="bg-card rounded-xl border border-card-border shadow-sm p-5 space-y-3">
              <div>
                <h2 className="font-semibold text-foreground">Ping Search Engines</h2>
                <p className="text-xs text-muted-foreground mt-0.5">Tells Google & Bing your site exists so it gets indexed faster. Totally legitimate.</p>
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
              <h2 className="font-semibold text-foreground">Live Visit Log</h2>
              <span className="text-xs text-muted-foreground">{history?.length ?? 0} entries</span>
            </div>
            <div className="overflow-auto flex-1 max-h-[600px]">
              {!history || history.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mb-3">
                    <svg className="w-5 h-5 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                  </div>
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
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium ${log.success ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-destructive"}`}>
                              {log.success ? "✓ OK" : "✗ Err"}
                            </span>
                          </td>
                          <td className="px-4 py-2.5">
                            <span className={`px-2 py-0.5 rounded-full font-medium ${sourceColor(log.source ?? "")}`}>
                              {log.source}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-muted-foreground max-w-[120px] truncate">{log.keyword ?? "—"}</td>
                          <td className="px-4 py-2.5 text-foreground">{dev} <span className="text-muted-foreground">/ {browser}</span></td>
                          <td className="px-4 py-2.5 font-mono text-muted-foreground">
                            {log.responseTime != null ? fmt(log.responseTime) : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>

        {/* Footer stats */}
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
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BotDashboard />
    </QueryClientProvider>
  );
}
