import { Database, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { ErrorBanner, LoadingState } from "../components/StateViews";
import { voiceguardApi } from "../services/api";
import type { HealthStatus } from "../types/voiceguard";
import { extractErrorMessage } from "../utils/formatting";

export function SettingsPage() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sampleMessage, setSampleMessage] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);

  const loadHealth = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await voiceguardApi.getHealth();
      setHealth(res);
    } catch (err) {
      setError(extractErrorMessage(err, "Failed to check backend health"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHealth();
  }, []);

  const handleLoadSample = async () => {
    setLoadingSample(true);
    setSampleMessage(null);
    setError(null);
    try {
      const res = await voiceguardApi.loadSampleDataset();
      setSampleMessage(
        `Synthetic dataset processed: ${res.processed_count} new, ${res.duplicate_count} already present, ${res.failed_count} failed.`
      );
    } catch (err) {
      setError(extractErrorMessage(err, "Failed to load synthetic dataset"));
    } finally {
      setLoadingSample(false);
    }
  };

  if (loading) return <LoadingState message="Checking system configuration..." />;

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-white">Settings</h2>
        <p className="mt-1 text-sm text-slate-400">
          Inspect backend runtime health, AI provider configuration, and demonstration data controls.
        </p>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadHealth} />}

      {health && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#090F0C] p-6 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">System Runtime Configuration</h3>
            <button
              onClick={loadHealth}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-white/[0.09] text-slate-200 hover:border-emerald-400/35 hover:text-white transition"
            >
              <RefreshCw className="w-3.5 h-3.5 text-emerald-400" /> Refresh
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono">
            <div className="p-3.5 rounded-xl border border-white/[0.06] bg-[#060A08]">
              <span className="text-slate-400 block font-sans mb-1">Service Status</span>
              <span className="text-emerald-400 font-semibold">{health.status}</span>
            </div>
            <div className="p-3.5 rounded-xl border border-white/[0.06] bg-[#060A08]">
              <span className="text-slate-400 block font-sans mb-1">Database</span>
              <span className="text-slate-100">{health.database}</span>
            </div>
            <div className="p-3.5 rounded-xl border border-white/[0.06] bg-[#060A08]">
              <span className="text-slate-400 block font-sans mb-1">AI Analysis Mode</span>
              <span className="text-slate-100">{health.ai_provider}</span>
            </div>
            <div className="p-3.5 rounded-xl border border-white/[0.06] bg-[#060A08]">
              <span className="text-slate-400 block font-sans mb-1">Active Model</span>
              <span className="text-slate-100">{health.llm_model}</span>
            </div>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-white/[0.08] bg-[#090F0C] p-6 space-y-3.5 text-xs">
        <h3 className="text-sm font-semibold text-white">Synthetic Demonstration Dataset</h3>
        <p className="text-slate-400 leading-relaxed">
          Load the 16-conversation synthetic dataset (containing compliant calls, critical invariant
          breaches, and multi-turn edge cases) into the database. Idempotent via conversation ID
          deduplication.
        </p>
        <button
          onClick={handleLoadSample}
          disabled={loadingSample}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#04110B] font-semibold transition disabled:opacity-50"
        >
          <Database className="w-4 h-4" />
          {loadingSample ? "Loading..." : "Load Synthetic Demo Dataset"}
        </button>
        {sampleMessage && <p className="text-emerald-400 pt-1">{sampleMessage}</p>}
      </div>
    </div>
  );
}
