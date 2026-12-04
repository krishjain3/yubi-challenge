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
      {error && <ErrorBanner message={error} onRetry={loadHealth} />}

      {health && (
        <div className="rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 p-6 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">System Runtime Configuration</h2>
            <button
              onClick={loadHealth}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-midnight-700 hover:bg-slate-100 dark:hover:bg-midnight-800"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-midnight-900">
              <span className="text-slate-500 block font-sans">Service Status</span>
              <span className="text-emerald-400 font-semibold">{health.status}</span>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-midnight-900">
              <span className="text-slate-500 block font-sans">Database</span>
              <span>{health.database}</span>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-midnight-900">
              <span className="text-slate-500 block font-sans">AI Analysis Mode</span>
              <span>{health.ai_provider}</span>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-midnight-900">
              <span className="text-slate-500 block font-sans">Active Model</span>
              <span>{health.llm_model}</span>
            </div>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 p-6 space-y-3 text-xs">
        <h2 className="text-sm font-semibold">Synthetic Demonstration Dataset</h2>
        <p className="text-slate-500 dark:text-slate-400">
          Load the 16-conversation synthetic dataset (containing compliant calls, critical invariant breaches, and multi-turn edge cases) into the database. Idempotent via conversation ID deduplication.
        </p>
        <button
          onClick={handleLoadSample}
          disabled={loadingSample}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-tealaccent-600 hover:bg-tealaccent-500 text-white font-medium disabled:opacity-50"
        >
          <Database className="w-4 h-4" />
          {loadingSample ? "Loading..." : "Load Synthetic Demo Dataset"}
        </button>
        {sampleMessage && <p className="text-emerald-400 pt-1">{sampleMessage}</p>}
      </div>
    </div>
  );
}
