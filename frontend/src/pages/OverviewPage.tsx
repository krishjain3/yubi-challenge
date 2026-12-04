import {
  AlertOctagon,
  CheckCircle2,
  Database,
  FileSearch,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { RiskBadge } from "../components/RiskBadge";
import { StatCard } from "../components/StatCard";
import { EmptyState, ErrorBanner, LoadingState } from "../components/StateViews";
import { voiceguardApi } from "../services/api";
import type { OverviewAnalytics } from "../types/voiceguard";
import { extractErrorMessage, formatDateTime } from "../utils/formatting";

const RISK_COLORS: Record<string, string> = {
  CRITICAL: "#f43f5e",
  HIGH: "#fb923c",
  MEDIUM: "#fbbf24",
  LOW: "#38bdf8",
  SAFE: "#34d399",
};

export function OverviewPage() {
  const [data, setData] = useState<OverviewAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);

  const fetchOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await voiceguardApi.getOverview();
      setData(res);
    } catch (err) {
      setError(extractErrorMessage(err, "Failed to load overview analytics"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview();
  }, []);

  const handleLoadSample = async () => {
    setLoadingSample(true);
    setError(null);
    try {
      await voiceguardApi.loadSampleDataset();
      await fetchOverview();
    } catch (err) {
      setError(extractErrorMessage(err, "Failed to load synthetic dataset"));
    } finally {
      setLoadingSample(false);
    }
  };

  if (loading) return <LoadingState message="Computing safety analytics from audit database..." />;
  if (error) return <ErrorBanner message={error} onRetry={fetchOverview} />;

  if (!data || data.total_conversations === 0) {
    return (
      <EmptyState
        title="No audited conversations yet"
        description="Upload a CSV or JSON transcript file, or load the clearly labelled synthetic demonstration dataset to populate real audit records."
        action={
          <div className="flex flex-wrap gap-3">
            <button
              onClick={handleLoadSample}
              disabled={loadingSample}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-tealaccent-600 hover:bg-tealaccent-500 text-white text-xs font-medium transition disabled:opacity-50"
            >
              <Database className="w-4 h-4" />
              {loadingSample ? "Loading Synthetic Data..." : "Load Synthetic Demo Dataset"}
            </button>
            <Link
              to="/upload"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-midnight-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-midnight-800 transition"
            >
              Upload Transcripts
            </Link>
          </div>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Queue & Processing Pipeline Strip */}
      {data.queue_status && (
        <div className="rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Processing Pipeline
            </span>
            <span className="font-mono text-amber-400">
              Pending: {data.queue_status.pending}
            </span>
            <span className="font-mono text-sky-400">
              Processing: {data.queue_status.processing}
            </span>
            <span className="font-mono text-emerald-400">
              Completed: {data.queue_status.completed}
            </span>
            <span className="font-mono text-rose-400">
              Failed: {data.queue_status.failed}
            </span>
          </div>
          <button
            onClick={fetchOverview}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-midnight-700 hover:bg-slate-100 dark:hover:bg-midnight-800 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Conversations Audited"
          value={data.total_conversations}
          sublabel={`Avg risk score: ${data.average_risk_score}`}
          icon={FileSearch}
          accent="teal"
        />
        <StatCard
          label="Violations Detected"
          value={data.total_violations}
          sublabel={`${data.high_risk_count} high/critical calls`}
          icon={AlertOctagon}
          accent="amber"
        />
        <StatCard
          label="Critical Alerts"
          value={data.critical_alerts}
          sublabel="Non-negotiable invariant breaches"
          icon={ShieldAlert}
          accent="rose"
        />
        <StatCard
          label="Compliance Rate"
          value={`${data.compliance_rate}%`}
          sublabel="Conversations passing all checks"
          icon={CheckCircle2}
          accent="emerald"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 p-5">
          <h2 className="text-sm font-semibold mb-4">Audit & Violation Trends</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.trend_series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="date" tick={{ fill: "#94A3B8", fontSize: 11 }} />
                <YAxis tick={{ fill: "#94A3B8", fontSize: 11 }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0B111D",
                    borderColor: "#1E293B",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Line type="monotone" dataKey="total" name="Total Audited" stroke="#14B8A6" strokeWidth={2} />
                <Line type="monotone" dataKey="violations" name="With Violations" stroke="#F43F5E" strokeWidth={2} />
                <Line type="monotone" dataKey="compliant" name="Compliant" stroke="#34D399" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 p-5">
          <h2 className="text-sm font-semibold mb-4">Risk Distribution</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.risk_distribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="name" tick={{ fill: "#94A3B8", fontSize: 11 }} />
                <YAxis tick={{ fill: "#94A3B8", fontSize: 11 }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0B111D",
                    borderColor: "#1E293B",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="count" name="Conversations" radius={[4, 4, 0, 0]}>
                  {data.risk_distribution.map((entry) => (
                    <Cell key={entry.name} fill={RISK_COLORS[entry.name] || "#14B8A6"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Category Distribution */}
      {data.category_distribution.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 p-5">
          <h2 className="text-sm font-semibold mb-4">Violation Categories</h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.category_distribution} layout="vertical" margin={{ left: 30 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis type="number" tick={{ fill: "#94A3B8", fontSize: 11 }} allowDecimals={false} />
                <YAxis
                  type="category"
                  dataKey="category"
                  width={165}
                  tick={{ fill: "#94A3B8", fontSize: 11 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0B111D",
                    borderColor: "#1E293B",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="count" name="Occurrences" fill="#2DD4BF" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Tables Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold">High-Risk & Critical Alerts</h2>
            <Link to="/audits?risk_level=CRITICAL" className="text-xs text-tealaccent-400 hover:underline">
              View all
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-midnight-700">
                <tr>
                  <th className="py-2 pr-3">Conversation</th>
                  <th className="py-2 pr-3">Agent</th>
                  <th className="py-2 pr-3">Top Violation</th>
                  <th className="py-2">Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-midnight-700">
                {data.high_risk_conversations.map((item) => (
                  <tr key={item.conversation_id} className="hover:bg-slate-50 dark:hover:bg-midnight-800/50">
                    <td className="py-2.5 pr-3 font-mono">
                      <Link to={`/audits/${item.conversation_id}`} className="text-tealaccent-400 hover:underline">
                        {item.conversation_id}
                      </Link>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">{item.agent_id}</td>
                    <td className="py-2.5 pr-3 font-mono text-[11px]">{item.top_violation}</td>
                    <td className="py-2.5">
                      <RiskBadge level={item.risk_level} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold">Recent Audit Activity</h2>
            <Link to="/audits" className="text-xs text-tealaccent-400 hover:underline">
              Open audits
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-midnight-700">
                <tr>
                  <th className="py-2 pr-3">Conversation</th>
                  <th className="py-2 pr-3">Score</th>
                  <th className="py-2 pr-3">Risk</th>
                  <th className="py-2">Audited</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-midnight-700">
                {data.recent_audits.map((item) => (
                  <tr key={item.conversation_id} className="hover:bg-slate-50 dark:hover:bg-midnight-800/50">
                    <td className="py-2.5 pr-3 font-mono">
                      <Link to={`/audits/${item.conversation_id}`} className="text-tealaccent-400 hover:underline">
                        {item.conversation_id}
                      </Link>
                    </td>
                    <td className="py-2.5 pr-3 font-mono">{item.risk_score}</td>
                    <td className="py-2.5 pr-3">
                      <RiskBadge level={item.risk_level} />
                    </td>
                    <td className="py-2.5 text-slate-500 dark:text-slate-400">
                      {formatDateTime(item.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
