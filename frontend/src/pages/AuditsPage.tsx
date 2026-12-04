import { Download, RefreshCw, RotateCcw, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { RiskBadge } from "../components/RiskBadge";
import { EmptyState, ErrorBanner, LoadingState } from "../components/StateViews";
import { voiceguardApi } from "../services/api";
import type { AuditReport, ProcessingStatus, QueueStatusSummary } from "../types/voiceguard";
import { extractErrorMessage, formatDateTime } from "../utils/formatting";

function processingBadgeClass(status: ProcessingStatus): string {
  switch (status) {
    case "COMPLETED":
      return "bg-emerald-500/15 text-emerald-400 border-emerald-500/30";
    case "PROCESSING":
      return "bg-sky-500/15 text-sky-400 border-sky-500/30";
    case "PENDING":
      return "bg-amber-500/15 text-amber-400 border-amber-500/30";
    case "FAILED":
      return "bg-rose-500/15 text-rose-400 border-rose-500/30";
  }
}

export function AuditsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [items, setItems] = useState<AuditReport[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState(searchParams.get("search") || "");
  const [riskLevel, setRiskLevel] = useState(searchParams.get("risk_level") || "");
  const [statusFilter, setStatusFilter] = useState("");
  const [procStatusFilter, setProcStatusFilter] = useState("");
  const [queueSummary, setQueueSummary] = useState<QueueStatusSummary | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const pageSize = 15;

  const fetchAudits = async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, qRes] = await Promise.all([
        voiceguardApi.getAudits({
          page,
          page_size: pageSize,
          search: search || undefined,
          risk_level: riskLevel || undefined,
          status: statusFilter || undefined,
          processing_status: procStatusFilter || undefined,
        }),
        voiceguardApi.getQueueStatus().catch(() => null),
      ]);
      setItems(res.items);
      setTotal(res.total);
      if (qRes) setQueueSummary(qRes);
    } catch (err) {
      setError(extractErrorMessage(err, "Failed to load conversation audits"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAudits();
  }, [page, riskLevel, statusFilter, procStatusFilter]);

  const handleRetry = async (conversationId: string) => {
    setRetryingId(conversationId);
    setError(null);
    try {
      await voiceguardApi.retryAudit(conversationId);
      await fetchAudits();
    } catch (err) {
      setError(extractErrorMessage(err, "Failed to retry job"));
    } finally {
      setRetryingId(null);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setSearchParams(search ? { search } : {});
    fetchAudits();
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-4">
      {queueSummary && (
        <div className="rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4 font-mono">
            <span className="text-amber-400">PENDING: {queueSummary.pending}</span>
            <span className="text-sky-400">PROCESSING: {queueSummary.processing}</span>
            <span className="text-emerald-400">COMPLETED: {queueSummary.completed}</span>
            <span className="text-rose-400">FAILED: {queueSummary.failed}</span>
          </div>
          <button
            onClick={fetchAudits}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-midnight-700 hover:bg-slate-100 dark:hover:bg-midnight-800 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      )}

      {/* Filter & Export Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 p-4 flex flex-wrap items-center justify-between gap-3">
        <form onSubmit={handleSearchSubmit} className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Conversation ID or Agent..."
              className="pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-midnight-700 bg-slate-50 dark:bg-midnight-900 focus:outline-none focus:border-tealaccent-500"
            />
          </div>

          <select
            value={riskLevel}
            onChange={(e) => {
              setPage(1);
              setRiskLevel(e.target.value);
            }}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-midnight-700 bg-slate-50 dark:bg-midnight-900"
          >
            <option value="">All Risk Levels</option>
            <option value="CRITICAL">CRITICAL</option>
            <option value="HIGH">HIGH</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="LOW">LOW</option>
            <option value="SAFE">SAFE</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-midnight-700 bg-slate-50 dark:bg-midnight-900"
          >
            <option value="">All Statuses</option>
            <option value="violation_detected">Violation Detected</option>
            <option value="compliant">Compliant</option>
          </select>

          <select
            value={procStatusFilter}
            onChange={(e) => {
              setPage(1);
              setProcStatusFilter(e.target.value);
            }}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-midnight-700 bg-slate-50 dark:bg-midnight-900"
          >
            <option value="">All Job States</option>
            <option value="PENDING">PENDING</option>
            <option value="PROCESSING">PROCESSING</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="FAILED">FAILED</option>
          </select>

          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-tealaccent-600 hover:bg-tealaccent-500 text-white text-xs font-medium transition"
          >
            Apply
          </button>
        </form>

        <div className="flex items-center gap-2">
          <a
            href={voiceguardApi.getExportUrl("csv", { risk_level: riskLevel || undefined, search: search || undefined })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-midnight-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-midnight-800 transition"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </a>
          <a
            href={voiceguardApi.getExportUrl("json", { risk_level: riskLevel || undefined, search: search || undefined })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-midnight-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-midnight-800 transition"
          >
            <Download className="w-3.5 h-3.5" /> Export JSON
          </a>
        </div>
      </div>

      {loading && <LoadingState />}
      {error && <ErrorBanner message={error} onRetry={fetchAudits} />}

      {!loading && !error && items.length === 0 && (
        <EmptyState
          title="No matching audit reports"
          description="Try clearing your search filters or upload new conversation transcripts."
        />
      )}

      {!loading && !error && items.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-midnight-900 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-midnight-700">
                <tr>
                  <th className="py-3 px-4">Conversation ID</th>
                  <th className="py-3 px-4">Agent ID</th>
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Risk Score</th>
                  <th className="py-3 px-4">Risk Level</th>
                  <th className="py-3 px-4">Job Status</th>
                  <th className="py-3 px-4">Violations</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-midnight-700">
                {items.map((item) => (
                  <tr key={item.conversation_id} className="hover:bg-slate-50 dark:hover:bg-midnight-800/40">
                    <td className="py-3 px-4 font-mono font-medium">{item.conversation_id}</td>
                    <td className="py-3 px-4">{item.agent_id}</td>
                    <td className="py-3 px-4 text-slate-500 dark:text-slate-400">
                      {formatDateTime(item.timestamp)}
                    </td>
                    <td className="py-3 px-4 font-mono">{item.risk_score}</td>
                    <td className="py-3 px-4">
                      <RiskBadge level={item.risk_level} />
                    </td>
                    <td className="py-3 px-4">
                      <span
                        title={item.error_message || undefined}
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${processingBadgeClass(
                          item.processing_status
                        )}`}
                      >
                        {item.processing_status}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono">{item.violation_count}</td>
                    <td className="py-3 px-4 text-slate-500 dark:text-slate-400">{item.analysis_method}</td>
                    <td className="py-3 px-4 text-right space-x-2">
                      {item.processing_status === "FAILED" && (
                        <button
                          onClick={() => handleRetry(item.conversation_id)}
                          disabled={retryingId === item.conversation_id}
                          className="inline-flex items-center gap-1 text-amber-400 hover:underline font-medium disabled:opacity-50"
                        >
                          <RotateCcw className="w-3 h-3" />
                          {retryingId === item.conversation_id ? "Retrying..." : "Retry"}
                        </button>
                      )}
                      <Link
                        to={`/audits/${encodeURIComponent(item.conversation_id)}`}
                        className="text-tealaccent-400 hover:underline font-medium"
                      >
                        View Details
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-3 border-t border-slate-200 dark:border-midnight-700 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>
              Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
            </span>
            <div className="flex items-center gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-midnight-700 disabled:opacity-40"
              >
                Previous
              </button>
              <span>
                Page {page} of {totalPages}
              </span>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-midnight-700 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
