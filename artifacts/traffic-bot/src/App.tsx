import { useState, useEffect, useCallback } from "react";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import {
  useStartBot,
  useStopBot,
  useGetBotStatus,
  useGetBotHistory,
  useGetBotStats,
  getGetBotStatusQueryKey,
  getGetBotHistoryQueryKey,
  getGetBotStatsQueryKey,
} from "@workspace/api-client-react";

const queryClient = new QueryClient();

function BotDashboard() {
  const qc = useQueryClient();
  const [targetUrl, setTargetUrl] = useState("https://sphn.online");
  const [totalVisits, setTotalVisits] = useState(100);
  const [delayMin, setDelayMin] = useState(3000);
  const [delayMax, setDelayMax] = useState(8000);

  const { data: status, refetch: refetchStatus } = useGetBotStatus({
    query: { queryKey: getGetBotStatusQueryKey(), refetchInterval: 2000 },
  });
  const { data: history, refetch: refetchHistory } = useGetBotHistory({
    query: { queryKey: getGetBotHistoryQueryKey(), refetchInterval: 3000 },
  });
  const { data: stats, refetch: refetchStats } = useGetBotStats({
    query: { queryKey: getGetBotStatsQueryKey(), refetchInterval: 3000 },
  });

  const startMutation = useStartBot({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetBotStatusQueryKey() });
        qc.invalidateQueries({ queryKey: getGetBotHistoryQueryKey() });
        qc.invalidateQueries({ queryKey: getGetBotStatsQueryKey() });
      },
    },
  });

  const stopMutation = useStopBot({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetBotStatusQueryKey() });
      },
    },
  });

  const handleStart = () => {
    startMutation.mutate({
      data: { targetUrl, totalVisits, delayMin, delayMax },
    });
  };

  const handleStop = () => {
    stopMutation.mutate({});
  };

  const isRunning = status?.isRunning ?? false;
  const progress = status?.progress ?? 0;
  const session = status?.session;

  const statusColor = () => {
    if (!session) return "text-gray-400";
    if (session.status === "running") return "text-emerald-500";
    if (session.status === "completed") return "text-blue-500";
    if (session.status === "stopped") return "text-amber-500";
    return "text-gray-400";
  };

  const statusLabel = () => {
    if (!session) return "Idle";
    if (session.status === "running") return "Running";
    if (session.status === "completed") return "Completed";
    if (session.status === "stopped") return "Stopped";
    return "Idle";
  };

  const formatTime = (ms: number) => {
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
  };

  const formatDelay = (ms: number): string => {
    if (ms < 1000) return `${ms}ms`;
    return `${ms / 1000}s`;
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="border-b border-border bg-card shadow-sm">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary flex items-center justify-center">
            <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>
          <div>
            <h1 className="text-lg font-semibold text-foreground">Traffic Bot</h1>
            <p className="text-xs text-muted-foreground">Organic-looking traffic generator</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className={`text-sm font-medium ${statusColor()}`}>{statusLabel()}</span>
            {isRunning && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
        {/* Stats row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: "Total Visits", value: stats?.totalVisits ?? 0, color: "text-primary" },
            { label: "Successful", value: stats?.successfulVisits ?? 0, color: "text-emerald-600" },
            { label: "Failed", value: stats?.failedVisits ?? 0, color: "text-destructive" },
            {
              label: "Success Rate",
              value: `${stats?.successRate ?? 0}%`,
              color: "text-blue-600",
            },
          ].map((stat) => (
            <div key={stat.label} className="bg-card rounded-xl border border-card-border p-5 shadow-sm">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{stat.label}</p>
              <p className={`text-3xl font-bold mt-1 ${stat.color}`}>{stat.value}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          {/* Config panel */}
          <div className="lg:col-span-2 bg-card rounded-xl border border-card-border shadow-sm p-6 space-y-5">
            <h2 className="font-semibold text-foreground">Bot Configuration</h2>

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">Target URL</label>
              <input
                data-testid="input-target-url"
                type="url"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                disabled={isRunning}
                className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50 font-mono"
                placeholder="https://example.com"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">Total Visits</label>
              <input
                data-testid="input-total-visits"
                type="number"
                value={totalVisits}
                onChange={(e) => setTotalVisits(Number(e.target.value))}
                disabled={isRunning}
                min={1}
                max={10000}
                className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">Min Delay</label>
                <select
                  data-testid="select-delay-min"
                  value={delayMin}
                  onChange={(e) => setDelayMin(Number(e.target.value))}
                  disabled={isRunning}
                  className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
                >
                  <option value={1000}>1s</option>
                  <option value={2000}>2s</option>
                  <option value={3000}>3s</option>
                  <option value={5000}>5s</option>
                  <option value={8000}>8s</option>
                  <option value={10000}>10s</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">Max Delay</label>
                <select
                  data-testid="select-delay-max"
                  value={delayMax}
                  onChange={(e) => setDelayMax(Number(e.target.value))}
                  disabled={isRunning}
                  className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
                >
                  <option value={3000}>3s</option>
                  <option value={5000}>5s</option>
                  <option value={8000}>8s</option>
                  <option value={10000}>10s</option>
                  <option value={15000}>15s</option>
                  <option value={20000}>20s</option>
                  <option value={30000}>30s</option>
                </select>
              </div>
            </div>

            {/* Progress */}
            {session && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Progress</span>
                  <span className="font-medium text-foreground">
                    {session.completedVisits} / {session.totalVisits}
                  </span>
                </div>
                <div className="h-2 bg-secondary rounded-full overflow-hidden">
                  <div
                    className="h-full bg-primary rounded-full transition-all duration-500"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="text-xs text-muted-foreground text-right">{progress}% complete</p>
              </div>
            )}

            <div className="flex gap-3 pt-1">
              <button
                data-testid="button-start"
                onClick={handleStart}
                disabled={isRunning || startMutation.isPending}
                className="flex-1 px-4 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
              >
                {startMutation.isPending ? "Starting..." : "Start Bot"}
              </button>
              <button
                data-testid="button-stop"
                onClick={handleStop}
                disabled={!isRunning || stopMutation.isPending}
                className="flex-1 px-4 py-2.5 rounded-lg bg-destructive text-destructive-foreground text-sm font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
              >
                {stopMutation.isPending ? "Stopping..." : "Stop"}
              </button>
            </div>

            {/* Anti-detection info */}
            <div className="bg-accent rounded-lg p-4 space-y-2">
              <p className="text-xs font-semibold text-accent-foreground">Anti-Detection Features Active</p>
              <ul className="text-xs text-accent-foreground space-y-1">
                <li className="flex items-center gap-1.5">
                  <span className="text-emerald-600">✓</span> Rotating real browser user agents
                </li>
                <li className="flex items-center gap-1.5">
                  <span className="text-emerald-600">✓</span> Google/Bing/DuckDuckGo referrers
                </li>
                <li className="flex items-center gap-1.5">
                  <span className="text-emerald-600">✓</span> Realistic browser headers
                </li>
                <li className="flex items-center gap-1.5">
                  <span className="text-emerald-600">✓</span> Random human-like delays
                </li>
                <li className="flex items-center gap-1.5">
                  <span className="text-emerald-600">✓</span> Multi-device simulation
                </li>
              </ul>
            </div>
          </div>

          {/* Visit log */}
          <div className="lg:col-span-3 bg-card rounded-xl border border-card-border shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-border flex items-center justify-between">
              <h2 className="font-semibold text-foreground">Visit Log</h2>
              <span className="text-xs text-muted-foreground">{history?.length ?? 0} entries</span>
            </div>
            <div className="overflow-auto max-h-[520px]">
              {!history || history.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mb-3">
                    <svg className="w-6 h-6 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                    </svg>
                  </div>
                  <p className="text-sm font-medium text-foreground">No visits yet</p>
                  <p className="text-xs text-muted-foreground mt-1">Start the bot to see visit logs</p>
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-card border-b border-border">
                    <tr>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">#</th>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">Status</th>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">Code</th>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">Response</th>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">Device</th>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((log) => {
                      const ua = log.userAgent;
                      const device = ua.includes("iPhone") || ua.includes("Android") && ua.includes("Mobile")
                        ? "Mobile"
                        : ua.includes("iPad") || ua.includes("Android")
                        ? "Tablet"
                        : "Desktop";
                      const browser = ua.includes("Firefox") ? "Firefox" : ua.includes("Edg") ? "Edge" : ua.includes("Safari") && !ua.includes("Chrome") ? "Safari" : "Chrome";
                      return (
                        <tr
                          key={log.id}
                          data-testid={`visit-row-${log.id}`}
                          className="border-b border-border last:border-0 hover:bg-muted/40 transition-colors"
                        >
                          <td className="px-4 py-2.5 font-mono text-muted-foreground">{log.visitNumber}</td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                                log.success
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-red-50 text-destructive"
                              }`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${log.success ? "bg-emerald-500" : "bg-destructive"}`} />
                              {log.success ? "OK" : "Error"}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-foreground">{log.statusCode ?? "—"}</td>
                          <td className="px-4 py-2.5 font-mono text-muted-foreground">
                            {log.responseTime != null ? formatTime(log.responseTime) : "—"}
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="text-foreground">{device}</span>
                            <span className="text-muted-foreground ml-1">/ {browser}</span>
                          </td>
                          <td className="px-4 py-2.5 text-muted-foreground">
                            {new Date(log.timestamp).toLocaleTimeString()}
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

        {/* Additional stats */}
        {stats && stats.avgResponseTime != null && (
          <div className="bg-card rounded-xl border border-card-border shadow-sm p-5">
            <div className="flex flex-wrap gap-6">
              <div>
                <p className="text-xs text-muted-foreground">Avg Response Time</p>
                <p className="text-lg font-semibold text-foreground mt-0.5">{formatTime(stats.avgResponseTime)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Total Sessions</p>
                <p className="text-lg font-semibold text-foreground mt-0.5">{stats.totalSessions}</p>
              </div>
              {session && (
                <>
                  <div>
                    <p className="text-xs text-muted-foreground">Session Started</p>
                    <p className="text-lg font-semibold text-foreground mt-0.5">
                      {session.startedAt ? new Date(session.startedAt).toLocaleTimeString() : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Delay Range</p>
                    <p className="text-lg font-semibold text-foreground mt-0.5">
                      {formatDelay(session.delayMin)} – {formatDelay(session.delayMax)}
                    </p>
                  </div>
                </>
              )}
            </div>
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
