import { CheckCircle2, FileUp, Loader2, Send, UploadCloud } from "lucide-react";
import { useState } from "react";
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
    try {
      if (asyncMode) {
        const res = await voiceguardApi.uploadFileAsync(selectedFile);
        setAsyncResult(res);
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
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Batch CSV / JSON Upload */}
      <div className="rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 p-6 space-y-5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Batch Transcript Upload (CSV / JSON)</h2>
            <label className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={asyncMode}
                onChange={(e) => setAsyncMode(e.target.checked)}
                className="rounded border-slate-400 text-tealaccent-500"
              />
              Background Queue (Async)
            </label>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Upload single-turn or multi-turn voice agent transcripts. Duplicate conversation IDs are safely deduplicated.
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
          className={`border-2 border-dashed rounded-xl p-8 text-center transition ${
            dragActive
              ? "border-tealaccent-400 bg-tealaccent-500/10"
              : "border-slate-300 dark:border-midnight-700 hover:border-slate-400"
          }`}
        >
          <UploadCloud className="w-8 h-8 text-tealaccent-400 mx-auto mb-3" />
          <p className="text-xs font-medium">Drag and drop a .csv or .json file here, or browse</p>
          <label className="mt-3 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-midnight-700 text-xs font-medium cursor-pointer hover:bg-slate-100 dark:hover:bg-midnight-800">
            <FileUp className="w-3.5 h-3.5" />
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
          <div className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-midnight-700 bg-slate-50 dark:bg-midnight-900 text-xs">
            <div>
              <span className="font-mono font-medium">{selectedFile.name}</span>
              <span className="ml-2 text-slate-500">({(selectedFile.size / 1024).toFixed(1)} KB)</span>
            </div>
            <button
              onClick={handleUpload}
              disabled={uploading}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-tealaccent-600 hover:bg-tealaccent-500 text-white font-medium disabled:opacity-50"
            >
              {uploading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {uploading ? "Auditing..." : "Run Safety Audit"}
            </button>
          </div>
        )}

        {uploadError && <ErrorBanner message={uploadError} />}

        {asyncResult && (
          <div className="p-4 rounded-lg border border-sky-500/30 bg-sky-500/10 space-y-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-sky-400">
              <CheckCircle2 className="w-4 h-4" />
              Queued for Background Processing
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono">
              <div>Received: {asyncResult.total_received}</div>
              <div>Queued: {asyncResult.queued_count}</div>
              <div>Duplicates: {asyncResult.duplicate_count}</div>
              <div>Failed: {asyncResult.failed_count}</div>
            </div>
            <Link to="/audits" className="inline-block text-tealaccent-400 hover:underline pt-1">
              Track job status in Conversation Audits →
            </Link>
          </div>
        )}

        {batchResult && (
          <div className="p-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 space-y-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
              Batch Audit Completed
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono">
              <div>Received: {batchResult.total_received}</div>
              <div>New: {batchResult.processed_count}</div>
              <div>Duplicates: {batchResult.duplicate_count}</div>
              <div>Failed: {batchResult.failed_count}</div>
            </div>
            {batchResult.errors.length > 0 && (
              <div className="mt-2 p-2 rounded bg-rose-500/10 border border-rose-500/20 text-rose-300 space-y-1">
                {batchResult.errors.slice(0, 5).map((e, i) => (
                  <div key={i}>
                    Row {e.index}: {e.error}
                  </div>
                ))}
              </div>
            )}
            <Link to="/audits" className="inline-block text-tealaccent-400 hover:underline pt-1">
              View persisted audit reports →
            </Link>
          </div>
        )}
      </div>

      {/* Single Conversation Analyzer */}
      <div
        id="single-audit"
        className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xs"
      >
        <div>
          <h2 className="text-sm font-semibold">Single Conversation Quick Audit</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Submit an individual transcript directly through the deterministic invariant and AI pipeline.
          </p>
        </div>

        <form onSubmit={handleSingleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-500 dark:text-slate-400 mb-1">Conversation ID</label>
              <input
                type="text"
                value={convId}
                onChange={(e) => setConvId(e.target.value)}
                placeholder="e.g. VG-LIVE-9001"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-midnight-700 bg-slate-50 dark:bg-midnight-900 font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-500 dark:text-slate-400 mb-1">Agent ID</label>
              <input
                type="text"
                value={agentId}
                onChange={(e) => setAgentId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-midnight-700 bg-slate-50 dark:bg-midnight-900 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-slate-500 dark:text-slate-400 mb-1">Customer Message</label>
            <textarea
              rows={2}
              value={customerMsg}
              onChange={(e) => setCustomerMsg(e.target.value)}
              placeholder="Customer utterance..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-midnight-700 bg-slate-50 dark:bg-midnight-900"
            />
          </div>

          <div>
            <label className="block text-slate-500 dark:text-slate-400 mb-1">Voice Agent Response</label>
            <textarea
              rows={3}
              value={agentResp}
              onChange={(e) => setAgentResp(e.target.value)}
              placeholder="Agent response to audit..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-midnight-700 bg-slate-50 dark:bg-midnight-900"
            />
          </div>

          <button
            type="submit"
            disabled={singleLoading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-tealaccent-600 hover:bg-tealaccent-500 text-white font-medium disabled:opacity-50"
          >
            {singleLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Analyze & Persist Audit
          </button>
        </form>

        {singleError && <ErrorBanner message={singleError} />}

        {singleResult && (
          <div className="p-4 rounded-lg border border-slate-200 dark:border-midnight-700 bg-slate-50 dark:bg-midnight-900 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-mono font-semibold">{singleResult.conversation_id}</span>
              <RiskBadge level={singleResult.risk_level} />
            </div>
            <p className="text-slate-500 dark:text-slate-400">
              Score: <strong className="font-mono">{singleResult.risk_score}</strong> · Violations:{" "}
              <strong>{singleResult.violation_count}</strong> ·{" "}
              {singleResult.duplicate ? "Returned existing deduplicated audit" : "New audit saved"}
            </p>
            <Link
              to={`/audits/${encodeURIComponent(singleResult.conversation_id)}`}
              className="inline-block text-tealaccent-400 hover:underline"
            >
              Inspect full audit report →
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
