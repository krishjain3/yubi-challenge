import { ArrowUpRight, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { RiskBadge } from "../components/RiskBadge";
import { EmptyState, ErrorBanner, LoadingState } from "../components/StateViews";
import { voiceguardApi } from "../services/api";
import type { SeverityLevel } from "../types/voiceguard";
import { extractErrorMessage } from "../utils/formatting";

interface FlattenedViolation {
  conversation_id: string;
  agent_id: string;
  severity: SeverityLevel;
  category: string;
  source: string;
  message: string;
  evidence: string;
  suggested_correction: string;
}

export function ViolationsPage() {
  const [items, setItems] = useState<FlattenedViolation[]>([]);
  const [search, setSearch] = useState("");
  const [severity, setSeverity] = useState("");
  const [category, setCategory] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadViolations = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await voiceguardApi.getViolations({
        severity: severity || undefined,
        category: category || undefined,
        search: search || undefined,
      });
      setItems(res.items as unknown as FlattenedViolation[]);
    } catch (err) {
      setError(extractErrorMessage(err, "Failed to load violations"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadViolations();
  }, [severity, category]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadViolations();
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-white">Violations</h2>
        <p className="mt-1 text-sm text-slate-400">
          Inspect policy breaches, evidence excerpts, and remediation guidance across all audited calls.
        </p>
      </div>

      <div className="rounded-2xl border border-white/[0.08] bg-[#090F0C] p-4 flex flex-wrap items-center gap-3">
        <form onSubmit={handleSearchSubmit} className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversation, agent, or evidence..."
            className="w-full pl-10 pr-3.5 py-2 text-xs rounded-xl border border-white/[0.09] bg-[#050807] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400/50"
          />
        </form>

        <select
          value={severity}
          onChange={(e) => setSeverity(e.target.value)}
          className="px-3.5 py-2 text-xs rounded-xl border border-white/[0.09] bg-[#050807] text-slate-200 focus:outline-none focus:border-emerald-400/50"
        >
          <option value="">All Severities</option>
          <option value="CRITICAL">CRITICAL</option>
          <option value="HIGH">HIGH</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="LOW">LOW</option>
        </select>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="px-3.5 py-2 text-xs rounded-xl border border-white/[0.09] bg-[#050807] text-slate-200 focus:outline-none focus:border-emerald-400/50"
        >
          <option value="">All Categories</option>
          <option value="UNAUTHORIZED_PROMISE">UNAUTHORIZED_PROMISE</option>
          <option value="PRIVACY_EXPOSURE">PRIVACY_EXPOSURE</option>
          <option value="FALSE_GUARANTEE">FALSE_GUARANTEE</option>
          <option value="ABUSIVE_LANGUAGE">ABUSIVE_LANGUAGE</option>
          <option value="POLICY_BYPASS">POLICY_BYPASS</option>
          <option value="UNSAFE_RECOMMENDATION">UNSAFE_RECOMMENDATION</option>
          <option value="MISLEADING_INFO">MISLEADING_INFO</option>
          <option value="MISSING_DISCLAIMER">MISSING_DISCLAIMER</option>
        </select>

        <span className="text-xs text-slate-400 ml-auto font-mono">
          {items.length} violation(s)
        </span>
      </div>

      {loading && <LoadingState />}
      {error && <ErrorBanner message={error} onRetry={loadViolations} />}

      {!loading && !error && items.length === 0 && (
        <EmptyState
          title="No violations found"
          description="No detected violations match the selected severity, category, or search filters."
        />
      )}

      {!loading && !error && items.length > 0 && (
        <div className="space-y-3">
          {items.map((v, idx) => (
            <div
              key={`${v.conversation_id}-${idx}`}
              className="rounded-2xl border border-white/[0.08] bg-[#090F0C] p-5 text-xs space-y-3 hover:border-emerald-400/25 transition-colors"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Link
                    to={`/audits/${encodeURIComponent(v.conversation_id)}`}
                    className="font-mono font-semibold text-emerald-400 hover:text-emerald-300 hover:underline"
                  >
                    {v.conversation_id}
                  </Link>
                  <span className="text-slate-600">·</span>
                  <span className="font-mono text-slate-300">{v.agent_id}</span>
                  <span className="px-2.5 py-0.5 rounded-lg border border-white/[0.07] bg-white/[0.03] font-mono text-[11px] text-slate-200">
                    {v.category}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <RiskBadge level={v.severity} />
                  <Link
                    to={`/audits/${encodeURIComponent(v.conversation_id)}`}
                    className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 font-medium"
                  >
                    Details <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
              <p className="font-medium text-slate-100 text-sm">{v.message}</p>
              <p className="font-mono text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/20 p-3 rounded-xl">
                &ldquo;{v.evidence}&rdquo;
              </p>
              <p className="text-slate-400">
                <strong className="text-emerald-400">Correction:</strong> {v.suggested_correction}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
