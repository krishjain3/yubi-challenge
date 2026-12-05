import { AlertTriangle, Database, Loader2 } from "lucide-react";
import type { ReactNode } from "react";

export function LoadingState({ message = "Loading audit data..." }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-slate-500 dark:text-slate-400">
      <Loader2 className="w-7 h-7 animate-spin text-tealaccent-500 mb-3" />
      <p className="text-sm">{message}</p>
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
    <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 text-rose-400">
        <AlertTriangle className="w-5 h-5 shrink-0" />
        <p className="text-sm font-medium">{message}</p>
      </div>
      {onRetry && (
        <button
          onClick={onRetry}
          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-rose-500/30 text-rose-300 hover:bg-rose-500/20 transition"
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
    <div className="rounded-xl border border-dashed border-slate-300 dark:border-midnight-700 bg-white/50 dark:bg-midnight-850/50 p-10 text-center">
      <Database className="w-9 h-9 text-slate-400 mx-auto mb-3" />
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
        {description}
      </p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}
