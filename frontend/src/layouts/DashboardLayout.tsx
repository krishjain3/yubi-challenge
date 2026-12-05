import {
  Activity,
  AlertOctagon,
  Bell,
  Bot,
  FileText,
  Gauge,
  LayoutGrid,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  UploadCloud,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { voiceguardApi } from "../services/api";
import type { HealthStatus, QueueStatusSummary } from "../types/voiceguard";

const NAV_ITEMS = [
  { to: "/", label: "Overview", icon: LayoutGrid },
  { to: "/audits", label: "Conversation Audits", icon: FileText },
  { to: "/upload", label: "Upload Transcripts", icon: UploadCloud },
  { to: "/violations", label: "Violations", icon: AlertOctagon },
  { to: "/agents", label: "Voice Agents", icon: Bot },
  { to: "/policies", label: "Policies & Rules", icon: SlidersHorizontal },
  { to: "/performance", label: "Performance", icon: Gauge },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function DashboardLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [queueSummary, setQueueSummary] = useState<QueueStatusSummary | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    document.documentElement.classList.remove("dark");
    voiceguardApi.getHealth().then(setHealth).catch(() => setHealth(null));
    voiceguardApi.getQueueStatus().then(setQueueSummary).catch(() => setQueueSummary(null));
  }, [location.pathname]);

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (trimmed) {
      navigate(`/audits?search=${encodeURIComponent(trimmed)}`);
      setSearchQuery("");
    }
  };

  const pendingOrProcessing = (queueSummary?.pending || 0) + (queueSummary?.processing || 0);

  return (
    <div className="min-h-screen flex bg-[#FAFBF9] text-slate-900">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/30 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Fixed Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-slate-200/80 flex flex-col transition-transform lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-100">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
            </div>
            <div>
              <span className="font-bold text-sm tracking-tight text-slate-900 block leading-tight">
                VoiceGuard AI
              </span>
              <span className="text-[11px] text-slate-500 block leading-tight">
                Invariant Verification
              </span>
            </div>
          </Link>
          <button
            className="lg:hidden text-slate-400 hover:text-slate-700"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13.5px] transition ${
                    isActive
                      ? "bg-[#D7F4E3] text-[#065F46] font-semibold"
                      : "text-slate-600 font-medium hover:bg-slate-100/80 hover:text-slate-900"
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 text-[11px] text-slate-500 space-y-1">
          <div className="flex items-center gap-2">
            <Activity
              className={`w-3.5 h-3.5 ${
                health?.status === "healthy" ? "text-emerald-600" : "text-amber-500"
              }`}
            />
            <span>
              Engine:{" "}
              <strong className="text-slate-700">
                {health
                  ? health.ai_provider === "external_llm"
                    ? "Hybrid LLM"
                    : "Rules + Local AI"
                  : "Connecting"}
              </strong>
            </span>
          </div>
          <p className="text-[10.5px] text-slate-400">
            Enterprise voice-agent compliance monitor.
          </p>
        </div>
      </aside>

      {/* Main Content Area (offset for fixed sidebar on desktop) */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0 relative overflow-x-hidden">
        {/* Subtle mint decorative background shapes */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed bottom-0 right-0 w-[560px] h-[360px] -z-0 opacity-70"
        >
          <svg viewBox="0 0 600 400" className="w-full h-full" fill="none">
            <path
              d="M120 400 C 200 280, 320 270, 420 220 C 500 180, 560 110, 600 60 L 600 400 Z"
              fill="url(#mintWave)"
            />
            <defs>
              <linearGradient id="mintWave" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#E7F8EE" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#CBEFDB" stopOpacity="0.75" />
              </linearGradient>
            </defs>
          </svg>
        </div>

        {/* Minimal Top Header */}
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-8 border-b border-slate-200/70 bg-[#FAFBF9]/90 backdrop-blur-sm flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              className="lg:hidden p-2 rounded-lg border border-slate-200 bg-white text-slate-600"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-3 sm:gap-4 ml-auto">
            <form onSubmit={handleGlobalSearch} className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search conversations..."
                className="w-44 sm:w-64 pl-9 pr-4 py-1.5 text-xs rounded-full border border-slate-200 bg-white text-slate-800 placeholder:text-slate-400 shadow-2xs focus:outline-none focus:border-emerald-600 transition"
              />
            </form>

            <div className="relative">
              <button
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label="Queue notifications"
                className="relative p-2 rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition"
              >
                <Bell className="w-4 h-4" />
                {pendingOrProcessing > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-600 ring-2 ring-white" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-xl border border-slate-200 bg-white shadow-lg p-3.5 text-xs z-30 space-y-2">
                  <div className="font-semibold text-slate-800 flex items-center justify-between">
                    <span>System Queue Status</span>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full ${
                        health?.status === "healthy"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-amber-50 text-amber-700"
                      }`}
                    >
                      {health?.status || "offline"}
                    </span>
                  </div>
                  {queueSummary ? (
                    <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono text-slate-600 pt-1">
                      <div>Pending: {queueSummary.pending}</div>
                      <div>Active: {queueSummary.processing}</div>
                      <div>Completed: {queueSummary.completed}</div>
                      <div className="text-rose-600">Failed: {queueSummary.failed}</div>
                    </div>
                  ) : (
                    <p className="text-slate-400 text-[11px]">Connect backend to view live queue.</p>
                  )}
                  <Link
                    to="/audits"
                    onClick={() => setNotifOpen(false)}
                    className="block text-emerald-700 font-medium hover:underline pt-1"
                  >
                    View Conversation Audits →
                  </Link>
                </div>
              )}
            </div>

            <Link
              to="/settings"
              title="Safety Auditor Settings"
              className="w-8 h-8 rounded-full bg-[#065F46] text-white flex items-center justify-center text-xs font-semibold shadow-xs hover:bg-emerald-800 transition"
            >
              SA
            </Link>
          </div>
        </header>

        <main className="relative z-10 flex-1 px-4 sm:px-8 py-6 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
