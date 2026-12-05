import type { LucideIcon } from "lucide-react";

interface StatCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  icon: LucideIcon;
  accent?: "teal" | "rose" | "amber" | "emerald" | "neutral";
}

const ACCENT_MAP = {
  teal: "text-emerald-300 bg-emerald-500/10 border-emerald-400/25",
  rose: "text-rose-400 bg-rose-500/10 border-rose-400/25",
  amber: "text-amber-400 bg-amber-500/10 border-amber-400/25",
  emerald: "text-emerald-400 bg-emerald-500/10 border-emerald-400/25",
  neutral: "text-slate-300 bg-white/[0.04] border-white/10",
};

export function StatCard({ label, value, sublabel, icon: Icon, accent = "emerald" }: StatCardProps) {
  return (
    <div className="group rounded-2xl border border-white/[0.08] bg-[#090F0C] p-5 flex items-start justify-between transition-all duration-200 hover:border-emerald-400/30 hover:bg-[#0B130F]">
      <div className="min-w-0">
        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-slate-400">
          {label}
        </p>
        <p className="mt-2.5 text-2xl font-semibold tracking-tight text-white tabular-nums">
          {value}
        </p>
        {sublabel && (
          <p className="mt-1.5 text-xs text-slate-400 truncate">{sublabel}</p>
        )}
      </div>
      <div className={`p-2.5 rounded-xl border shrink-0 transition-transform group-hover:scale-105 ${ACCENT_MAP[accent]}`}>
        <Icon className="w-5 h-5" />
      </div>
    </div>
  );
}
