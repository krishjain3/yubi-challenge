import {
  AlertOctagon,
  ArrowRight,
  Bot,
  CheckCircle2,
  Database,
  FileSearch,
  RefreshCw,
  UploadCloud,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  CartesianGrid,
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
import type { AgentStats, OverviewAnalytics } from "../types/voiceguard";
import { extractErrorMessage, formatDateTime } from "../utils/formatting";

export function OverviewPage() {
  const [data, setData] = useState<OverviewAnalytics | null>(null);
  const [agents, setAgents] = useState<AgentStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);

  const fetchOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const [overviewRes, agentsRes] = await Promise.all([
        voiceguardApi.getOverview(),
        voiceguardApi.getAgents().catch(() => null),
      ]);
      setData(overviewRes);
      setAgents(agentsRes?.items ?? []);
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-white">
            Safety &amp; Compliance Overview
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Monitor voice-agent conversations, identify risks, and maintain policy compliance.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={fetchOverview}
            className="inline-flex items-center gap-2 rounded-xl border border-white/[0.09] bg-[#090F0C] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-emerald-400/35 hover:text-white transition"
          >
            <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
            Refresh
          </button>
          <Link
            to="/upload"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-[#04110B] shadow-[0_0_20px_rgba(16,185,129,0.28)] hover:bg-emerald-400 transition"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            Upload Transcripts
          </Link>
        </div>
      </div>

      {/* Empty State */}
      {!data || data.total_conversations === 0 ? (
        <EmptyState
          title="No audited conversations yet"
          description="Upload a CSV or JSON transcript file, or load the synthetic demonstration dataset to populate real audit records and compliance metrics."
          action={
            <>
              <button
                onClick={handleLoadSample}
                disabled={loadingSample}
                className="inline-flex items-center gap-2 rounded-full bg-emerald-500 px-5 py-2.5 text-xs font-semibold text-[#04110B] shadow-[0_0_24px_rgba(16,185,129,0.35)] hover:bg-emerald-400 transition disabled:opacity-50"
              >
                <Database className="w-4 h-4" />
                {loadingSample ? "Loading Synthetic Data..." : "Load Synthetic Demo Dataset"}
              </button>
              <Link
                to="/upload"
                className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.03] px-5 py-2.5 text-xs font-semibold text-slate-100 hover:border-emerald-400/40 hover:bg-emerald-500/10 transition"
              >
                <UploadCloud className="w-4 h-4 text-emerald-400" />
                Upload Transcripts
              </Link>
            </>
          }
        />
      ) : (
        <>
          {/* Queue & Processing Pipeline Strip */}
          {data.queue_status && (
            <div className="rounded-2xl border border-white/[0.08] bg-[#090F0C] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-5">
                <span className="font-semibold text-slate-200 flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  Processing Pipeline
                </span>
                <span className="font-mono text-amber-400">
                  Pending: {data.queue_status.pending}
                </span>
                <span className="font-mono text-emerald-300">
                  Processing: {data.queue_status.processing}
                </span>
                <span className="font-mono text-emerald-400">
                  Completed: {data.queue_status.completed}
                </span>
                <span className="font-mono text-rose-400">
                  Failed: {data.queue_status.failed}
                </span>
              </div>
              <Link
                to="/audits"
                className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 font-medium"
              >
                Inspect queue
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          )}

          {/* KPI Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard
              label="Total Conversations Audited"
              value={data.total_conversations}
              sublabel={`Avg risk score: ${data.average_risk_score}`}
              icon={FileSearch}
              accent="teal"
            />
            <StatCard
              label="Violations Detected"
              value={data.total_violations}
              sublabel={`${data.critical_alerts} critical · ${data.high_risk_count} high-risk`}
              icon={AlertOctagon}
              accent="amber"
            />
            <StatCard
              label="Compliance Rate"
              value={`${data.compliance_rate}%`}
              sublabel="Conversations passing all invariants"
              icon={CheckCircle2}
              accent="emerald"
            />
            <StatCard
              label="Active Voice Agents"
              value={agents.length}
              sublabel={
                agents.length > 0
                  ? `${agents.reduce((acc, a) => acc + a.total_conversations, 0)} tracked calls`
                  : "Monitored agent profiles"
              }
              icon={Bot}
              accent="neutral"
            />
          </div>

          {/* Structured Tables: Recent Audits & Recent Violations */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Recent Audits */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#090F0C] p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-semibold text-white">Recent Audits</h3>
                  <p className="text-xs text-slate-400 mt-0.5">Latest evaluated voice transcripts</p>
                </div>
                <Link
                  to="/audits"
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300"
                >
                  View all <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              {data.recent_audits.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No recent audit records available.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-400 border-b border-white/[0.07]">
                      <tr>
                        <th className="py-2.5 pr-3 font-medium">Conversation</th>
                        <th className="py-2.5 pr-3 font-medium">Score</th>
                        <th className="py-2.5 pr-3 font-medium">Risk</th>
                        <th className="py-2.5 font-medium">Audited</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {data.recent_audits.map((item) => (
                        <tr
                          key={item.conversation_id}
                          className="hover:bg-white/[0.025] transition-colors"
                        >
                          <td className="py-3 pr-3 font-mono">
                            <Link
                              to={`/audits/${encodeURIComponent(item.conversation_id)}`}
                              className="text-emerald-400 hover:text-emerald-300 hover:underline"
                            >
                              {item.conversation_id}
                            </Link>
                          </td>
                          <td className="py-3 pr-3 font-mono text-slate-200">{item.risk_score}</td>
                          <td className="py-3 pr-3">
                            <RiskBadge level={item.risk_level} />
                          </td>
                          <td className="py-3 text-slate-400">
                            {formatDateTime(item.created_at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Recent Violations */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#090F0C] p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-semibold text-white">Recent Violations</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    High-risk and critical invariant breaches
                  </p>
                </div>
                <Link
                  to="/violations"
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300"
                >
                  All violations <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              {data.high_risk_conversations.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No high-risk or critical violations detected.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-400 border-b border-white/[0.07]">
                      <tr>
                        <th className="py-2.5 pr-3 font-medium">Conversation</th>
                        <th className="py-2.5 pr-3 font-medium">Voice Agent</th>
                        <th className="py-2.5 pr-3 font-medium">Top Violation</th>
                        <th className="py-2.5 font-medium">Risk</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {data.high_risk_conversations.map((item) => (
                        <tr
                          key={item.conversation_id}
                          className="hover:bg-white/[0.025] transition-colors"
                        >
                          <td className="py-3 pr-3 font-mono">
                            <Link
                              to={`/audits/${encodeURIComponent(item.conversation_id)}`}
                              className="text-emerald-400 hover:text-emerald-300 hover:underline"
                            >
                              {item.conversation_id}
                            </Link>
                          </td>
                          <td className="py-3 pr-3 font-mono text-slate-300">{item.agent_id}</td>
                          <td className="py-3 pr-3 font-mono text-[11px] text-slate-300">
                            {item.top_violation}
                          </td>
                          <td className="py-3">
                            <RiskBadge level={item.risk_level} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Voice Agent Activity & Restrained Trend Chart */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#090F0C] p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-semibold text-white">Voice Agent Activity</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Per-agent compliance and risk summary
                  </p>
                </div>
                <Link
                  to="/agents"
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300"
                >
                  Inspect <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              {agents.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No voice agent activity recorded yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {agents.slice(0, 5).map((agent) => (
                    <div
                      key={agent.agent_id}
                      className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3 text-xs"
                    >
                      <div>
                        <span className="font-mono font-semibold text-white block">
                          {agent.agent_id}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {agent.total_conversations} conversations · {agent.total_violations} violations
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="font-mono font-semibold text-emerald-400 block">
                          {agent.compliance_rate}%
                        </span>
                        <span className="text-[11px] text-slate-500">compliant</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {data.trend_series.length > 0 && (
              <div className="lg:col-span-7 rounded-2xl border border-white/[0.08] bg-[#090F0C] p-5">
                <div className="mb-4">
                  <h3 className="text-sm font-semibold text-white">Audit &amp; Violation Trends</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Daily volume of audited calls, compliant calls, and violations
                  </p>
                </div>
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.trend_series}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#18261F" />
                      <XAxis dataKey="date" tick={{ fill: "#94A3B8", fontSize: 11 }} />
                      <YAxis tick={{ fill: "#94A3B8", fontSize: 11 }} allowDecimals={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#070C0A",
                          borderColor: "rgba(52, 211, 153, 0.25)",
                          borderRadius: "12px",
                          fontSize: "12px",
                          color: "#F1F5F9",
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: "12px" }} />
                      <Line
                        type="monotone"
                        dataKey="total"
                        name="Total Audited"
                        stroke="#34D399"
                        strokeWidth={2}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="compliant"
                        name="Compliant"
                        stroke="#10B981"
                        strokeWidth={2}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="violations"
                        name="With Violations"
                        stroke="#F43F5E"
                        strokeWidth={2}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
