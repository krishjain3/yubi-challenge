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

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 p-4 flex flex-wrap items-center gap-3">
        <select
          value={severity}
          onChange={(e) => setSeverity(e.target.value)}
          className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-midnight-700 bg-slate-50 dark:bg-midnight-900"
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
          className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-midnight-700 bg-slate-50 dark:bg-midnight-900"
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

        <span className="text-xs text-slate-500 ml-auto font-mono">{items.length} violation(s)</span>
      </div>

      {loading && <LoadingState />}
      {error && <ErrorBanner message={error} onRetry={loadViolations} />}

      {!loading && !error && items.length === 0 && (
        <EmptyState
          title="No violations found"
          description="No detected violations match the selected severity or category filters."
        />
      )}

      {!loading && !error && items.length > 0 && (
        <div className="space-y-3">
          {items.map((v, idx) => (
            <div
              key={`${v.conversation_id}-${idx}`}
              className="rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 p-4 text-xs space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Link
                    to={`/audits/${encodeURIComponent(v.conversation_id)}`}
                    className="font-mono font-semibold text-tealaccent-400 hover:underline"
                  >
                    {v.conversation_id}
                  </Link>
                  <span className="text-slate-400">·</span>
                  <span className="font-mono text-slate-500">{v.agent_id}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-midnight-900 font-mono text-[11px]">
                    {v.category}
                  </span>
                </div>
                <RiskBadge level={v.severity} />
              </div>
              <p className="font-medium text-slate-800 dark:text-slate-200">{v.message}</p>
              <p className="font-mono text-[11px] text-rose-400 bg-rose-500/10 p-2 rounded">
                &ldquo;{v.evidence}&rdquo;
              </p>
              <p className="text-slate-500 dark:text-slate-400">
                <strong>Correction:</strong> {v.suggested_correction}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
