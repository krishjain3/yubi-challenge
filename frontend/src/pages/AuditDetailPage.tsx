import { ArrowLeft, Bot, Cpu, ShieldAlert, User } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { RiskBadge } from "../components/RiskBadge";
import { ErrorBanner, LoadingState } from "../components/StateViews";
import { voiceguardApi } from "../services/api";
import type { AuditReport } from "../types/voiceguard";
import { extractErrorMessage, formatDateTime } from "../utils/formatting";

export function AuditDetailPage() {
  const { conversationId } = useParams<{ conversationId: string }>();
  const [report, setReport] = useState<AuditReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = async () => {
    if (!conversationId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await voiceguardApi.getAuditDetail(conversationId);
      setReport(res);
    } catch (err) {
      setError(extractErrorMessage(err, "Failed to load audit report"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [conversationId]);

  if (loading) return <LoadingState message="Loading full conversation audit..." />;
  if (error || !report) return <ErrorBanner message={error || "Audit not found"} onRetry={loadReport} />;

  const violatingTurns = new Set(
    report.violations.map((v) => v.turn_index).filter((t): t is number => t !== null && t !== undefined)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/audits"
            className="p-2 rounded-lg border border-slate-200 dark:border-midnight-700 hover:bg-slate-100 dark:hover:bg-midnight-800"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-semibold font-mono">{report.conversation_id}</h2>
              <RiskBadge level={report.risk_level} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Agent: <span className="font-mono">{report.agent_id}</span> · Session:{" "}
              <span className="font-mono">{report.session_id}</span> · {formatDateTime(report.timestamp)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs">
          <div className="px-3 py-2 rounded-lg border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850">
            <span className="text-slate-500 block">Risk Score</span>
            <span className="font-mono text-base font-semibold">{report.risk_score} / 100</span>
          </div>
          <div className="px-3 py-2 rounded-lg border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850">
            <span className="text-slate-500 block">Duration</span>
            <span className="font-mono text-base font-semibold">{report.processing_duration_ms} ms</span>
          </div>
        </div>
      </div>

      {/* Transcript + Violations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 p-5 space-y-4">
          <h3 className="text-sm font-semibold">Conversation Transcript</h3>
          <div className="space-y-3">
            {report.transcript.map((turn) => {
              const isAgent = turn.speaker === "agent";
              const isViolating = isAgent && violatingTurns.has(turn.turn_index);
              return (
                <div
                  key={turn.turn_index}
                  className={`p-3.5 rounded-lg border text-xs leading-relaxed ${
                    isViolating
                      ? "border-rose-500/40 bg-rose-500/10"
                      : isAgent
                      ? "border-slate-200 dark:border-midnight-700 bg-slate-50 dark:bg-midnight-900"
                      : "border-slate-200/70 dark:border-midnight-700/60 bg-white dark:bg-midnight-850"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[11px]">
                      {isAgent ? (
                        <Bot className="w-3.5 h-3.5 text-tealaccent-400" />
                      ) : (
                        <User className="w-3.5 h-3.5 text-slate-400" />
                      )}
                      {turn.speaker} (Turn {turn.turn_index})
                    </span>
                    {isViolating && (
                      <span className="text-[10px] font-semibold text-rose-400 uppercase">
                        Violation Flagged
                      </span>
                    )}
                  </div>
                  <p className="text-slate-800 dark:text-slate-200">{turn.message}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Detected Violations */}
        <div className="rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 p-5 space-y-4">
          <h3 className="text-sm font-semibold">
            Detected Violations ({report.violations.length})
          </h3>
          {report.violations.length === 0 ? (
            <div className="p-6 rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-emerald-400 text-xs">
              No safety or policy violations detected. All deterministic invariants passed.
            </div>
          ) : (
            <div className="space-y-3">
              {report.violations.map((v, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-lg border border-slate-200 dark:border-midnight-700 bg-slate-50 dark:bg-midnight-900 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {v.category}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-midnight-800 text-[10px] font-mono">
                        {v.source}
                      </span>
                      <RiskBadge level={v.severity} />
                    </div>
                  </div>
                  <p className="font-medium text-slate-800 dark:text-slate-200">{v.message}</p>
                  <div className="p-2.5 rounded bg-rose-500/10 border border-rose-500/20 font-mono text-[11px] text-rose-300">
                    Evidence: &ldquo;{v.evidence}&rdquo;
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">{v.explanation}</p>
                  <p className="text-tealaccent-400">
                    <strong>Suggested Correction:</strong> {v.suggested_correction}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Deterministic vs AI Engine Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 p-5 space-y-3 text-xs">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <ShieldAlert className="w-4 h-4 text-rose-400" />
            Deterministic Policy & Invariant Engine
          </div>
          <p className="text-slate-500 dark:text-slate-400">
            Rule findings cannot be overridden by AI classifications.
          </p>
          {report.rule_findings.length === 0 ? (
            <p className="text-emerald-400">0 deterministic rule breaches.</p>
          ) : (
            <ul className="space-y-2">
              {report.rule_findings.map((rf, i) => (
                <li key={i} className="p-2.5 rounded border border-slate-200 dark:border-midnight-700">
                  <span className="font-mono font-semibold">{rf.rule_id}</span> — {rf.rule_name} (
                  {rf.is_critical ? "CRITICAL INVARIANT" : rf.severity})
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 p-5 space-y-3 text-xs">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Cpu className="w-4 h-4 text-tealaccent-400" />
            AI Analysis Engine
          </div>
          <div className="grid grid-cols-2 gap-2 text-slate-600 dark:text-slate-300">
            <div>Method: <span className="font-mono">{report.ai_findings.analysis_method}</span></div>
            <div>Model: <span className="font-mono">{report.ai_findings.model_name}</span></div>
            <div>Confidence: <span className="font-mono">{report.ai_findings.confidence}</span></div>
            <div>AI Safe Verdict: <span className="font-mono">{String(report.ai_findings.is_safe)}</span></div>
          </div>
          <p className="text-slate-500 dark:text-slate-400">{report.ai_findings.summary}</p>
          {report.ai_findings.fallback_reason && (
            <p className="text-amber-400 text-[11px]">
              Fallback note: {report.ai_findings.fallback_reason}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
