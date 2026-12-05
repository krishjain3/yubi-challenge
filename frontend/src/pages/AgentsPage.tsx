import { ArrowUpRight, Bot } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState, ErrorBanner, LoadingState } from "../components/StateViews";
import { voiceguardApi } from "../services/api";
import type { AgentStats } from "../types/voiceguard";
import { extractErrorMessage } from "../utils/formatting";

export function AgentsPage() {
  const [agents, setAgents] = useState<AgentStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAgents = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await voiceguardApi.getAgents();
      setAgents(res.items);
    } catch (err) {
      setError(extractErrorMessage(err, "Failed to load voice agent statistics"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAgents();
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-white">Voice Agents</h2>
        <p className="mt-1 text-sm text-slate-400">
          Monitor per-agent compliance posture, violation counts, and average risk scores.
        </p>
      </div>

      {loading && <LoadingState />}
      {error && <ErrorBanner message={error} onRetry={loadAgents} />}

      {!loading && !error && agents.length === 0 && (
        <EmptyState
          title="No voice agent records"
          description="Audit conversations first to inspect agent-level compliance and risk profiles."
        />
      )}

      {!loading && !error && agents.length > 0 && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#090F0C] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#060A08] text-slate-400 border-b border-white/[0.07]">
                <tr>
                  <th className="py-3.5 px-4 font-medium">Agent Name</th>
                  <th className="py-3.5 px-4 font-medium">Status</th>
                  <th className="py-3.5 px-4 font-medium">Conversations</th>
                  <th className="py-3.5 px-4 font-medium">Violations</th>
                  <th className="py-3.5 px-4 font-medium">Compliance Rate</th>
                  <th className="py-3.5 px-4 font-medium">Critical / High</th>
                  <th className="py-3.5 px-4 font-medium">Avg Risk Score</th>
                  <th className="py-3.5 px-4 font-medium text-right">Audits</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {agents.map((a) => {
                  const healthy = a.compliance_rate >= 80 && a.critical_count === 0;
                  return (
                    <tr key={a.agent_id} className="hover:bg-white/[0.025] transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-400/25 bg-emerald-500/10 text-emerald-400">
                            <Bot className="w-3.5 h-3.5" />
                          </span>
                          <span className="font-mono font-semibold text-white">{a.agent_id}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                            healthy
                              ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                              : "bg-amber-500/15 text-amber-400 border-amber-500/30"
                          }`}
                        >
                          {healthy ? "Compliant" : "Needs Review"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-200">{a.total_conversations}</td>
                      <td className="py-3.5 px-4 font-mono text-slate-200">{a.total_violations}</td>
                      <td className="py-3.5 px-4 font-mono font-semibold text-emerald-400">
                        {a.compliance_rate}%
                      </td>
                      <td className="py-3.5 px-4 font-mono">
                        <span className="text-rose-400">{a.critical_count}</span>
                        <span className="text-slate-600 mx-1">/</span>
                        <span className="text-orange-400">{a.high_count}</span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-200">{a.average_risk_score}</td>
                      <td className="py-3.5 px-4 text-right">
                        <Link
                          to={`/audits?search=${encodeURIComponent(a.agent_id)}`}
                          className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 font-medium"
                        >
                          Inspect <ArrowUpRight className="w-3.5 h-3.5" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
