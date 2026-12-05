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
      return "bg-emerald-400/10 text-emerald-200 border-emerald-400/30";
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
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-white">
            Conversation Audits
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Search, filter, and inspect audited voice-agent transcripts and background job states.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={voiceguardApi.getExportUrl("csv", {
              risk_level: riskLevel || undefined,
              search: search || undefined,
            })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/[0.09] bg-[#090F0C] text-xs font-medium text-slate-200 hover:border-emerald-400/35 hover:text-white transition"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" /> Export CSV
          </a>
          <a
            href={voiceguardApi.getExportUrl("json", {
              risk_level: riskLevel || undefined,
              search: search || undefined,
            })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/[0.09] bg-[#090F0C] text-xs font-medium text-slate-200 hover:border-emerald-400/35 hover:text-white transition"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" /> Export JSON
          </a>
        </div>
      </div>

      {/* Queue Summary Strip */}
      {queueSummary && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#090F0C] px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-5 font-mono">
            <span className="text-amber-400">PENDING: {queueSummary.pending}</span>
            <span className="text-emerald-200">PROCESSING: {queueSummary.processing}</span>
            <span className="text-emerald-400">COMPLETED: {queueSummary.completed}</span>
            <span className="text-rose-400">FAILED: {queueSummary.failed}</span>
          </div>
          <button
            onClick={fetchAudits}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/[0.09] text-slate-200 hover:border-emerald-400/35 hover:text-white transition"
          >
            <RefreshCw className="w-3.5 h-3.5 text-emerald-400" /> Refresh
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#090F0C] p-4">
        <form onSubmit={handleSearchSubmit} className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Conversation ID or Agent..."
              className="w-full pl-10 pr-3.5 py-2 text-xs rounded-xl border border-white/[0.09] bg-[#050807] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400/50"
            />
          </div>

          <select
            value={riskLevel}
            onChange={(e) => {
              setPage(1);
              setRiskLevel(e.target.value);
            }}
            className="px-3.5 py-2 text-xs rounded-xl border border-white/[0.09] bg-[#050807] text-slate-200 focus:outline-none focus:border-emerald-400/50"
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
            className="px-3.5 py-2 text-xs rounded-xl border border-white/[0.09] bg-[#050807] text-slate-200 focus:outline-none focus:border-emerald-400/50"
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
            className="px-3.5 py-2 text-xs rounded-xl border border-white/[0.09] bg-[#050807] text-slate-200 focus:outline-none focus:border-emerald-400/50"
          >
            <option value="">All Job States</option>
            <option value="PENDING">PENDING</option>
            <option value="PROCESSING">PROCESSING</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="FAILED">FAILED</option>
          </select>

          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#04110B] text-xs font-semibold transition"
          >
            Apply
          </button>
        </form>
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
        <div className="rounded-2xl border border-white/[0.08] bg-[#090F0C] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#060A08] text-slate-400 border-b border-white/[0.07]">
                <tr>
                  <th className="py-3.5 px-4 font-medium">Conversation ID</th>
                  <th className="py-3.5 px-4 font-medium">Voice Agent</th>
                  <th className="py-3.5 px-4 font-medium">Audit Status</th>
                  <th className="py-3.5 px-4 font-medium">Risk Level</th>
                  <th className="py-3.5 px-4 font-medium">Violations</th>
                  <th className="py-3.5 px-4 font-medium">Created Date</th>
                  <th className="py-3.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {items.map((item) => (
                  <tr
                    key={item.conversation_id}
                    className="hover:bg-white/[0.025] transition-colors"
                  >
                    <td className="py-3.5 px-4 font-mono font-medium text-white">
                      {item.conversation_id}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-300">{item.agent_id}</td>
                    <td className="py-3.5 px-4">
                      <span
                        title={item.error_message || undefined}
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${processingBadgeClass(
                          item.processing_status
                        )}`}
                      >
                        {item.processing_status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <RiskBadge level={item.risk_level} />
                        <span className="font-mono text-[11px] text-slate-400">
                          {item.risk_score}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-200">{item.violation_count}</td>
                    <td className="py-3.5 px-4 text-slate-400">
                      {formatDateTime(item.timestamp)}
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-3">
                      {item.processing_status === "FAILED" && (
                        <button
                          onClick={() => handleRetry(item.conversation_id)}
                          disabled={retryingId === item.conversation_id}
                          className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300 hover:underline font-medium disabled:opacity-50"
                        >
                          <RotateCcw className="w-3 h-3" />
                          {retryingId === item.conversation_id ? "Retrying..." : "Retry"}
                        </button>
                      )}
                      <Link
                        to={`/audits/${encodeURIComponent(item.conversation_id)}`}
                        className="text-emerald-400 hover:text-emerald-300 hover:underline font-medium"
                      >
                        View Details
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="px-5 py-3.5 border-t border-white/[0.07] bg-[#060A08] flex items-center justify-between text-xs text-slate-400">
            <span>
              Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
            </span>
            <div className="flex items-center gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-3 py-1.5 rounded-lg border border-white/[0.09] text-slate-200 hover:border-emerald-400/35 disabled:opacity-40 transition"
              >
                Previous
              </button>
              <span className="px-2">
                Page {page} of {totalPages}
              </span>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1.5 rounded-lg border border-white/[0.09] text-slate-200 hover:border-emerald-400/35 disabled:opacity-40 transition"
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
