import { Activity, Clock, Gauge, Server } from "lucide-react";
import { useEffect, useState } from "react";
import { StatCard } from "../components/StatCard";
import { EmptyState, ErrorBanner, LoadingState } from "../components/StateViews";
import { voiceguardApi } from "../services/api";
import type { PerformanceMetrics } from "../types/voiceguard";
import { extractErrorMessage, formatDateTime } from "../utils/formatting";

export function PerformancePage() {
  const [metrics, setMetrics] = useState<PerformanceMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMetrics = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await voiceguardApi.getPerformance();
      setMetrics(res);
    } catch (err) {
      setError(extractErrorMessage(err, "Failed to load performance metrics"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMetrics();
  }, []);

  if (loading) return <LoadingState message="Loading latency percentiles and benchmark runs..." />;
  if (error || !metrics) return <ErrorBanner message={error || "Unavailable"} onRetry={loadMetrics} />;

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 p-4 text-xs text-slate-600 dark:text-slate-400">
        <strong>Scale Target Reference:</strong> 100,000 daily calls ≈ <strong>{metrics.daily_target_avg_rps} req/sec</strong> average.
        Metrics below reflect <strong>actual measured</strong> processing durations from persisted audit records and recorded benchmark runs.
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Avg Processing Latency"
          value={`${metrics.avg_latency_ms} ms`}
          sublabel={`Across ${metrics.sample_count} persisted audits`}
          icon={Clock}
          accent="teal"
        />
        <StatCard
          label="p50 / p95 Latency"
          value={`${metrics.p50_latency_ms} / ${metrics.p95_latency_ms} ms`}
          sublabel={`p99: ${metrics.p99_latency_ms} ms`}
          icon={Activity}
          accent="emerald"
        />
        <StatCard
          label="Observed Single-Worker RPS"
          value={`${metrics.observed_single_worker_rps} req/s`}
          sublabel="Derived from actual audit duration"
          icon={Gauge}
          accent="amber"
        />
        <StatCard
          label="Daily Target Avg Rate"
          value={`${metrics.daily_target_avg_rps} req/s`}
          sublabel="100,000 calls / 86,400 sec"
          icon={Server}
          accent="neutral"
        />
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 p-5 space-y-4">
        <h2 className="text-sm font-semibold">Empirical Benchmark Runs</h2>
        {metrics.benchmark_runs.length === 0 ? (
          <EmptyState
            title="No benchmark runs recorded yet"
            description="Run 'python benchmarks/benchmark.py' to execute a synthetic workload and record p50/p95/p99 latency and throughput."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-midnight-700">
                <tr>
                  <th className="py-2.5 pr-3">Run ID</th>
                  <th className="py-2.5 pr-3">Dataset Size</th>
                  <th className="py-2.5 pr-3">Total Time</th>
                  <th className="py-2.5 pr-3">Throughput</th>
                  <th className="py-2.5 pr-3">Avg / p50 / p95 / p99 (ms)</th>
                  <th className="py-2.5 pr-3">Failure Rate</th>
                  <th className="py-2.5">Recorded</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-midnight-700 font-mono">
                {metrics.benchmark_runs.map((b) => (
                  <tr key={b.run_id}>
                    <td className="py-2.5 pr-3">{b.run_id}</td>
                    <td className="py-2.5 pr-3">{b.dataset_size}</td>
                    <td className="py-2.5 pr-3">{b.total_time_ms} ms</td>
                    <td className="py-2.5 pr-3 text-tealaccent-400">{b.throughput_rps} req/s</td>
                    <td className="py-2.5 pr-3">
                      {b.avg_latency_ms} / {b.p50_latency_ms} / {b.p95_latency_ms} / {b.p99_latency_ms}
                    </td>
                    <td className="py-2.5 pr-3">{b.failure_rate}%</td>
                    <td className="py-2.5 font-sans text-slate-500">{formatDateTime(b.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
