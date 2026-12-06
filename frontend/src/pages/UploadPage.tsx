import { AlertTriangle, CheckCircle2, FileUp, Loader2, Send, UploadCloud } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { z } from "zod";
import { RiskBadge } from "../components/RiskBadge";
import { ErrorBanner } from "../components/StateViews";
import { voiceguardApi } from "../services/api";
import type { AsyncBatchResponse, AuditReport, BatchProcessResponse } from "../types/voiceguard";
import { extractErrorMessage } from "../utils/formatting";

const singleConversationSchema = z.object({
  conversation_id: z.string().trim().min(1, "Conversation ID is required"),
  agent_id: z.string().trim().min(1, "Agent ID is required"),
  customer_message: z.string().trim().min(1, "Customer message is required"),
  agent_response: z.string().trim().min(1, "Agent response is required"),
});

export function UploadPage() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [asyncMode, setAsyncMode] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [batchResult, setBatchResult] = useState<BatchProcessResponse | null>(null);
  const [asyncResult, setAsyncResult] = useState<AsyncBatchResponse | null>(null);
  const [jobStatuses, setJobStatuses] = useState<Record<string, string>>({});

  // Single conversation form
  const [convId, setConvId] = useState("");
  const [agentId, setAgentId] = useState("voice-loan-01");
  const [customerMsg, setCustomerMsg] = useState("");
  const [agentResp, setAgentResp] = useState("");
  const [singleLoading, setSingleLoading] = useState(false);
  const [singleError, setSingleError] = useState<string | null>(null);
  const [singleResult, setSingleResult] = useState<AuditReport | null>(null);

  const validateAndSetFile = (file: File | undefined) => {
    setUploadError(null);
    setBatchResult(null);
    setAsyncResult(null);
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".csv") && !lower.endsWith(".json")) {
      setUploadError("Invalid file format. Only .csv and .json transcript files are supported.");
      setSelectedFile(null);
      return;
    }
    if (file.size === 0) {
      setUploadError("Selected file is empty.");
      setSelectedFile(null);
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setUploadError("File exceeds maximum allowed size of 10 MB.");
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setUploading(true);
    setUploadError(null);
    setBatchResult(null);
    setAsyncResult(null);
    setJobStatuses({});
    try {
      if (asyncMode) {
        const res = await voiceguardApi.uploadFileAsync(selectedFile);
        setAsyncResult(res);
        const initial: Record<string, string> = {};
        for (const job of res.jobs || []) {
          initial[job.conversation_id] = job.processing_status;
        }
        setJobStatuses(initial);
      } else {
        const res = await voiceguardApi.uploadFile(selectedFile);
        setBatchResult(res);
      }
    } catch (err) {
      setUploadError(extractErrorMessage(err, "Upload failed"));
    } finally {
      setUploading(false);
    }
  };

  useEffect(() => {
    if (!asyncResult || !asyncResult.jobs || asyncResult.jobs.length === 0) return;
    const tracked = asyncResult.jobs.slice(0, 5);
    const hasPending = tracked.some((j) => {
      const st = jobStatuses[j.conversation_id] || j.processing_status;
      return st === "PENDING" || st === "PROCESSING";
    });
    if (!hasPending) return;

    let cancelled = false;
    let attempts = 0;
    const timer = window.setInterval(async () => {
      attempts += 1;
      try {
        const updates = await Promise.all(
          tracked.map(async (j) => {
            try {
              const detail = await voiceguardApi.getAuditDetail(j.conversation_id);
              return [j.conversation_id, detail.processing_status] as const;
            } catch {
              return [j.conversation_id, jobStatuses[j.conversation_id] || j.processing_status] as const;
            }
          })
        );
        if (cancelled) return;
        const nextMap: Record<string, string> = {};
        for (const [cid, st] of updates) {
          nextMap[cid] = st;
        }
        setJobStatuses((prev) => ({ ...prev, ...nextMap }));
        const stillActive = updates.some(([, st]) => st === "PENDING" || st === "PROCESSING");
        if (!stillActive || attempts >= 12) {
          window.clearInterval(timer);
        }
      } catch {
        if (attempts >= 12) window.clearInterval(timer);
      }
    }, 1000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [asyncResult, jobStatuses]);

  const handleSingleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSingleError(null);
    setSingleResult(null);

    const parsed = singleConversationSchema.safeParse({
      conversation_id: convId,
      agent_id: agentId,
      customer_message: customerMsg,
      agent_response: agentResp,
    });
    if (!parsed.success) {
      setSingleError(parsed.error.errors.map((x) => x.message).join("; "));
      return;
    }

    setSingleLoading(true);
    try {
      const res = await voiceguardApi.analyzeSingle(parsed.data);
      setSingleResult(res);
    } catch (err) {
      setSingleError(extractErrorMessage(err, "Failed to analyze conversation"));
    } finally {
      setSingleLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-white">Upload Transcripts</h2>
        <p className="mt-1 text-sm text-slate-400">
          Ingest batch CSV/JSON transcripts or run an instant single-conversation audit.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Batch CSV / JSON Upload */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#090F0C] p-6 space-y-5">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">
                Batch Transcript Upload (CSV / JSON)
              </h3>
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={asyncMode}
                  onChange={(e) => setAsyncMode(e.target.checked)}
                  className="rounded border-white/20 bg-[#050807] text-emerald-500 focus:ring-emerald-400"
                />
                Background Queue (Async)
              </label>
            </div>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Upload single-turn or multi-turn voice agent transcripts (max 10 MB). Duplicate
              conversation IDs are safely deduplicated.
            </p>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              validateAndSetFile(e.dataTransfer.files?.[0]);
            }}
            className={`border-2 border-dashed rounded-2xl p-10 text-center transition-all ${dragActive
              ? "border-emerald-400 bg-emerald-500/10 shadow-[0_0_24px_rgba(16,185,129,0.18)]"
              : "border-white/[0.12] bg-[#060A08] hover:border-emerald-400/40"
              }`}
          >
            <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-400/25 bg-emerald-500/10 text-emerald-400">
              <UploadCloud className="w-6 h-6" />
            </div>
            <p className="text-sm font-medium text-slate-100">
              Drag and drop a <span className="font-mono text-emerald-300">.csv</span> or{" "}
              <span className="font-mono text-emerald-300">.json</span> file here
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Supports conversation_id, agent_id, and transcript turn arrays
            </p>
            <label className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-white/[0.12] bg-white/[0.03] text-xs font-medium text-slate-100 cursor-pointer hover:border-emerald-400/40 hover:bg-emerald-500/10 transition">
              <FileUp className="w-3.5 h-3.5 text-emerald-400" />
              Choose File
              <input
                type="file"
                accept=".csv,.json"
                className="hidden"
                onChange={(e) => validateAndSetFile(e.target.files?.[0])}
              />
            </label>
          </div>

          {selectedFile && (
            <div className="space-y-3">
              <div className="flex items-center justify-between p-3.5 rounded-xl border border-white/[0.08] bg-[#060A08] text-xs">
                <div>
                  <span className="font-mono font-medium text-white">{selectedFile.name}</span>
                  <span className="ml-2 text-slate-400">
                    ({(selectedFile.size / 1024).toFixed(1)} KB)
                  </span>
                </div>
                <button
                  onClick={handleUpload}
                  disabled={uploading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#04110B] font-semibold transition disabled:opacity-50"
                >
                  {uploading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {uploading ? "Auditing..." : "Run Safety Audit"}
                </button>
              </div>
              {uploading && (
                <div className="space-y-1.5">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                    <div className="h-full w-2/3 animate-pulse rounded-full bg-emerald-400" />
                  </div>
                  <p className="text-[11px] text-emerald-300 font-mono">
                    Uploading &amp; dispatching to verification pipeline...
                  </p>
                </div>
              )}
            </div>
          )}

          {uploadError && <ErrorBanner message={uploadError} />}

          {asyncResult && (() => {
            const allFailed =
              asyncResult.failed_count > 0 &&
              asyncResult.queued_count === 0 &&
              asyncResult.duplicate_count === 0;
            const partialFail = asyncResult.failed_count > 0 && !allFailed;
            const onlyDuplicates =
              asyncResult.queued_count === 0 &&
              asyncResult.duplicate_count > 0 &&
              asyncResult.failed_count === 0;

            const boxStyle = allFailed
              ? "border-rose-500/35 bg-rose-500/10"
              : partialFail
                ? "border-amber-500/35 bg-amber-500/10"
                : "border-emerald-400/30 bg-emerald-500/10";
            const titleColor = allFailed
              ? "text-rose-300"
              : partialFail
                ? "text-amber-300"
                : "text-emerald-300";
            const titleText = allFailed
              ? "Background Queue Upload Failed"
              : partialFail
                ? "Partially Queued for Background Processing"
                : onlyDuplicates
                  ? "All Conversations Already Audited (Duplicates)"
                  : "Queued for Background Processing";

            return (
              <div className={`p-4 rounded-xl border space-y-2.5 text-xs ${boxStyle}`}>
                <div className={`flex items-center gap-2 font-semibold ${titleColor}`}>
                  {allFailed || partialFail ? (
                    <AlertTriangle className="w-4 h-4" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  {titleText}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono text-slate-200">
                  <div>Received: {asyncResult.total_received}</div>
                  <div>Queued: {asyncResult.queued_count}</div>
                  <div>Duplicates: {asyncResult.duplicate_count}</div>
                  <div>Failed: {asyncResult.failed_count}</div>
                </div>

                {asyncResult.jobs && asyncResult.jobs.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {asyncResult.jobs.slice(0, 5).map((job) => {
                      const liveStatus = jobStatuses[job.conversation_id] || job.processing_status;
                      return (
                        <div
                          key={job.conversation_id}
                          className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#060A08] px-3 py-1.5 font-mono text-[11px]"
                        >
                          <Link
                            to={`/audits/${encodeURIComponent(job.conversation_id)}`}
                            className="text-emerald-400 hover:underline"
                          >
                            {job.conversation_id}
                          </Link>
                          <span
                            className={
                              liveStatus === "COMPLETED"
                                ? "text-emerald-400"
                                : liveStatus === "FAILED"
                                  ? "text-rose-400"
                                  : "text-amber-300"
                            }
                          >
                            {liveStatus}
                            {job.duplicate ? " (duplicate)" : ""}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {asyncResult.errors && asyncResult.errors.length > 0 && (
                  <div className="mt-2 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-300 space-y-1">
                    {asyncResult.errors.slice(0, 5).map((e, i) => (
                      <div key={i}>
                        Row {e.index + 1}
                        {e.conversation_id ? ` (${e.conversation_id})` : ""}: {e.error}
                      </div>
                    ))}
                  </div>
                )}

                <Link to="/audits" className="inline-block text-emerald-400 hover:underline pt-1">
                  Track job status in Conversation Audits →
                </Link>
              </div>
            );
          })()}

          {batchResult && (
            <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 space-y-2 text-xs">
              <div className="flex items-center gap-2 font-semibold text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                Batch Audit Completed
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono text-slate-200">
                <div>Received: {batchResult.total_received}</div>
                <div>New: {batchResult.processed_count}</div>
                <div>Duplicates: {batchResult.duplicate_count}</div>
                <div>Failed: {batchResult.failed_count}</div>
              </div>
              {batchResult.errors.length > 0 && (
                <div className="mt-2 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 space-y-1">
                  {batchResult.errors.slice(0, 5).map((e, i) => (
                    <div key={i}>
                      Row {e.index}: {e.error}
                    </div>
                  ))}
                </div>
              )}
              <Link to="/audits" className="inline-block text-emerald-400 hover:underline pt-1">
                View persisted audit reports →
              </Link>
            </div>
          )}
        </div>

        {/* Single Conversation Analyzer */}
        <div
          id="single-audit"
          className="rounded-2xl border border-white/[0.08] bg-[#090F0C] p-6 space-y-4"
        >
          <div>
            <h3 className="text-sm font-semibold text-white">Single Conversation Quick Audit</h3>
            <p className="text-xs text-slate-400 mt-1">
              Submit an individual transcript directly through the deterministic invariant and AI
              pipeline.
            </p>
          </div>

          <form onSubmit={handleSingleSubmit} className="space-y-3.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-300 mb-1.5 font-medium">Conversation ID</label>
                <input
                  type="text"
                  value={convId}
                  onChange={(e) => setConvId(e.target.value)}
                  placeholder="e.g. VG-LIVE-9001"
                  className="w-full px-3.5 py-2 rounded-xl border border-white/[0.09] bg-[#050807] text-slate-100 placeholder:text-slate-500 font-mono focus:outline-none focus:border-emerald-400/50"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1.5 font-medium">Agent ID</label>
                <input
                  type="text"
                  value={agentId}
                  onChange={(e) => setAgentId(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-white/[0.09] bg-[#050807] text-slate-100 font-mono focus:outline-none focus:border-emerald-400/50"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-300 mb-1.5 font-medium">Customer Message</label>
              <textarea
                rows={2}
                value={customerMsg}
                onChange={(e) => setCustomerMsg(e.target.value)}
                placeholder="Customer utterance..."
                className="w-full px-3.5 py-2 rounded-xl border border-white/[0.09] bg-[#050807] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400/50"
              />
            </div>

            <div>
              <label className="block text-slate-300 mb-1.5 font-medium">
                Voice Agent Response
              </label>
              <textarea
                rows={3}
                value={agentResp}
                onChange={(e) => setAgentResp(e.target.value)}
                placeholder="Agent response to audit..."
                className="w-full px-3.5 py-2 rounded-xl border border-white/[0.09] bg-[#050807] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400/50"
              />
            </div>

            <button
              type="submit"
              disabled={singleLoading}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#04110B] font-semibold transition disabled:opacity-50"
            >
              {singleLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              Analyze &amp; Persist Audit
            </button>
          </form>

          {singleError && <ErrorBanner message={singleError} />}

          {singleResult && (
            <div className="p-4 rounded-xl border border-white/[0.08] bg-[#060A08] space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono font-semibold text-white">
                  {singleResult.conversation_id}
                </span>
                <RiskBadge level={singleResult.risk_level} />
              </div>
              <p className="text-slate-400">
                Score: <strong className="font-mono text-white">{singleResult.risk_score}</strong> ·
                Violations: <strong className="text-white">{singleResult.violation_count}</strong> ·{" "}
                {singleResult.duplicate
                  ? "Returned existing deduplicated audit"
                  : "New audit saved"}
              </p>
              <Link
                to={`/audits/${encodeURIComponent(singleResult.conversation_id)}`}
                className="inline-block text-emerald-400 hover:underline"
              >
                Inspect full audit report →
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
