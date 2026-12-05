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
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-white">Performance</h2>
        <p className="mt-1 text-sm text-slate-400">
          Measured audit processing latency, worker throughput, and empirical benchmark runs.
        </p>
      </div>

      <div className="rounded-2xl border border-white/[0.08] bg-[#090F0C] p-4 text-xs text-slate-300">
        <strong className="text-emerald-400">Scale Target Reference:</strong> 100,000 daily calls ≈{" "}
        <strong className="font-mono text-white">{metrics.daily_target_avg_rps} req/sec</strong>{" "}
        average. Metrics below reflect <strong className="text-white">actual measured</strong>{" "}
        processing durations from persisted audit records and recorded benchmark runs.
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

      <div className="rounded-2xl border border-white/[0.08] bg-[#090F0C] p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-white">Empirical Benchmark Runs</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Persisted throughput and percentile latency measurements
          </p>
        </div>

        {metrics.benchmark_runs.length === 0 ? (
          <EmptyState
            title="No benchmark runs recorded yet"
            description="Execute a workload benchmark to record p50/p95/p99 latency and throughput measurements."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#060A08] text-slate-400 border-b border-white/[0.07]">
                <tr>
                  <th className="py-3 px-3 font-medium">Run ID</th>
                  <th className="py-3 px-3 font-medium">Dataset Size</th>
                  <th className="py-3 px-3 font-medium">Total Time</th>
                  <th className="py-3 px-3 font-medium">Throughput</th>
                  <th className="py-3 px-3 font-medium">Avg / p50 / p95 / p99 (ms)</th>
                  <th className="py-3 px-3 font-medium">Failure Rate</th>
                  <th className="py-3 px-3 font-medium">Recorded</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] font-mono">
                {metrics.benchmark_runs.map((b) => (
                  <tr key={b.run_id} className="hover:bg-white/[0.025] transition-colors">
                    <td className="py-3 px-3 text-white">{b.run_id}</td>
                    <td className="py-3 px-3 text-slate-300">{b.dataset_size}</td>
                    <td className="py-3 px-3 text-slate-300">{b.total_time_ms} ms</td>
                    <td className="py-3 px-3 text-emerald-400">{b.throughput_rps} req/s</td>
                    <td className="py-3 px-3 text-slate-200">
                      {b.avg_latency_ms} / {b.p50_latency_ms} / {b.p95_latency_ms} /{" "}
                      {b.p99_latency_ms}
                    </td>
                    <td className="py-3 px-3 text-slate-300">{b.failure_rate}%</td>
                    <td className="py-3 px-3 font-sans text-slate-400">
                      {formatDateTime(b.created_at)}
                    </td>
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
