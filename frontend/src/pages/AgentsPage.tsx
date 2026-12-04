import { useEffect, useState } from "react";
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

  if (loading) return <LoadingState />;
  if (error) return <ErrorBanner message={error} onRetry={loadAgents} />;
  if (agents.length === 0) {
    return (
      <EmptyState
        title="No voice agent records"
        description="Audit conversations first to inspect agent-level compliance and risk profiles."
      />
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 dark:bg-midnight-900 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-midnight-700">
            <tr>
              <th className="py-3 px-4">Agent ID</th>
              <th className="py-3 px-4">Conversations</th>
              <th className="py-3 px-4">Compliance Rate</th>
              <th className="py-3 px-4">Total Violations</th>
              <th className="py-3 px-4">Critical</th>
              <th className="py-3 px-4">High</th>
              <th className="py-3 px-4">Avg Risk Score</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-midnight-700">
            {agents.map((a) => (
              <tr key={a.agent_id} className="hover:bg-slate-50 dark:hover:bg-midnight-800/40">
                <td className="py-3 px-4 font-mono font-semibold">{a.agent_id}</td>
                <td className="py-3 px-4 font-mono">{a.total_conversations}</td>
                <td className="py-3 px-4 font-mono">{a.compliance_rate}%</td>
                <td className="py-3 px-4 font-mono">{a.total_violations}</td>
                <td className="py-3 px-4 font-mono text-rose-400">{a.critical_count}</td>
                <td className="py-3 px-4 font-mono text-orange-400">{a.high_count}</td>
                <td className="py-3 px-4 font-mono">{a.average_risk_score}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
