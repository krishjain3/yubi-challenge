import { Lock, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { RiskBadge } from "../components/RiskBadge";
import { ErrorBanner, LoadingState } from "../components/StateViews";
import { voiceguardApi } from "../services/api";
import type { PolicyRule } from "../types/voiceguard";
import { extractErrorMessage } from "../utils/formatting";

export function PoliciesPage() {
  const [policies, setPolicies] = useState<PolicyRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadPolicies = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await voiceguardApi.getPolicies();
      setPolicies(res);
    } catch (err) {
      setError(extractErrorMessage(err, "Failed to load safety policies"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPolicies();
  }, []);

  const handleToggle = async (rule: PolicyRule) => {
    if (rule.is_critical) return;
    setUpdatingId(rule.rule_id);
    setError(null);
    try {
      const updated = await voiceguardApi.updatePolicy(rule.rule_id, { enabled: !rule.enabled });
      setPolicies((prev) => prev.map((p) => (p.rule_id === updated.rule_id ? updated : p)));
    } catch (err) {
      setError(extractErrorMessage(err, "Failed to update policy"));
    } finally {
      setUpdatingId(null);
    }
  };

  if (loading) return <LoadingState message="Loading deterministic invariants and policies..." />;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-white">Policies &amp; Rules</h2>
        <p className="mt-1 text-sm text-slate-400">
          Manage deterministic safety invariants and configurable compliance rules.
        </p>
      </div>

      <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/10 p-4 text-xs text-emerald-200 flex items-center gap-3">
        <ShieldCheck className="w-5 h-5 shrink-0 text-emerald-400" />
        <span>
          Critical safety invariants (marked with a lock) are non-negotiable and cannot be
          disabled or overridden by an AI model.
        </span>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadPolicies} />}

      <div className="space-y-3">
        {policies.map((rule) => (
          <div
            key={rule.rule_id}
            className="rounded-2xl border border-white/[0.08] bg-[#090F0C] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-emerald-400/25 transition-colors"
          >
            <div className="space-y-2 text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono font-semibold text-emerald-400">{rule.rule_id}</span>
                <span className="font-semibold text-sm text-white">{rule.name}</span>
                <RiskBadge level={rule.severity} />
                {rule.is_critical && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/30 text-[10px] font-semibold">
                    <Lock className="w-3 h-3" /> IMMUTABLE INVARIANT
                  </span>
                )}
              </div>
              <p className="text-slate-300 leading-relaxed">{rule.description}</p>
              <p className="text-[11px] text-slate-400">
                Category: <span className="font-mono text-slate-300">{rule.category}</span> ·
                Correction: {rule.suggested_correction}
              </p>
            </div>

            <div className="shrink-0">
              {rule.is_critical ? (
                <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/[0.09] bg-[#060A08] text-xs text-slate-400 cursor-not-allowed">
                  <Lock className="w-3.5 h-3.5" /> Locked Active
                </span>
              ) : (
                <button
                  onClick={() => handleToggle(rule)}
                  disabled={updatingId === rule.rule_id}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold border transition ${
                    rule.enabled
                      ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                      : "border-white/[0.1] bg-[#060A08] text-slate-400 hover:text-white hover:border-white/25"
                  }`}
                >
                  {rule.enabled ? "Enabled" : "Disabled"}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
