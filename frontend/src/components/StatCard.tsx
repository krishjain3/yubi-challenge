import type { LucideIcon } from "lucide-react";

interface StatCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  icon: LucideIcon;
  accent?: "teal" | "rose" | "amber" | "emerald" | "neutral";
}

const ACCENT_MAP = {
  teal: "text-tealaccent-400 bg-tealaccent-500/10 border-tealaccent-500/20",
  rose: "text-rose-400 bg-rose-500/10 border-rose-500/20",
  amber: "text-amber-400 bg-amber-500/10 border-amber-500/20",
  emerald: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
  neutral: "text-slate-400 bg-slate-500/10 border-slate-500/20",
};

export function StatCard({ label, value, sublabel, icon: Icon, accent = "neutral" }: StatCardProps) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-850 p-5 flex items-start justify-between">
      <div>
        <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {label}
        </p>
        <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          {value}
        </p>
        {sublabel && (
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{sublabel}</p>
        )}
      </div>
      <div className={`p-2.5 rounded-lg border ${ACCENT_MAP[accent]}`}>
        <Icon className="w-5 h-5" />
      </div>
    </div>
  );
}
