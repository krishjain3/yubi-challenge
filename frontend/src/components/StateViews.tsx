import { AlertTriangle, Loader2, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";

export function LoadingState({ message = "Loading audit data..." }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-slate-400">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-400/25 bg-emerald-500/10 mb-3">
        <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
      </div>
      <p className="text-sm text-slate-300">{message}</p>
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 text-rose-300">
        <AlertTriangle className="w-5 h-5 shrink-0 text-rose-400" />
        <p className="text-sm font-medium">{message}</p>
      </div>
      {onRetry && (
        <button
          onClick={onRetry}
          className="px-3.5 py-1.5 text-xs font-medium rounded-xl border border-rose-500/30 text-rose-200 hover:bg-rose-500/20 transition"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-gradient-to-b from-[#0A130F] to-[#070C0A] p-12 text-center">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-0 h-40 w-72 -translate-x-1/2 rounded-full bg-emerald-500/10 blur-3xl"
      />
      <div className="relative mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-400/30 bg-emerald-500/10 text-emerald-400 shadow-[0_0_24px_rgba(16,185,129,0.2)]">
        <ShieldCheck className="w-7 h-7" />
      </div>
      <h3 className="relative text-lg font-semibold tracking-tight text-white">{title}</h3>
      <p className="relative mt-2 text-sm text-slate-400 max-w-md mx-auto leading-relaxed">
        {description}
      </p>
      {action && <div className="relative mt-6 flex flex-wrap justify-center gap-3">{action}</div>}
    </div>
  );
}
