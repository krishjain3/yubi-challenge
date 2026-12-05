import {
  Activity,
  AlertOctagon,
  Bell,
  Bot,
  FileText,
  Gauge,
  LayoutDashboard,
  Menu,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { voiceguardApi } from "../services/api";
import type { HealthStatus } from "../types/voiceguard";

const NAV_ITEMS = [
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/audits", label: "Conversation Audits", icon: FileText },
  { to: "/upload", label: "Upload Transcripts", icon: UploadCloud },
  { to: "/violations", label: "Violations", icon: AlertOctagon },
  { to: "/agents", label: "Voice Agents", icon: Bot },
  { to: "/policies", label: "Policies & Rules", icon: ShieldAlert },
  { to: "/performance", label: "Performance", icon: Gauge },
  { to: "/settings", label: "Settings", icon: Settings },
];

const PAGE_TITLES: Record<string, string> = {
  "/dashboard": "Safety & Compliance Overview",
  "/audits": "Conversation Audits",
  "/upload": "Upload Transcripts",
  "/violations": "Violations",
  "/agents": "Voice Agents",
  "/policies": "Policies & Rules",
  "/performance": "Performance",
  "/settings": "Settings",
};

export function DashboardLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    document.documentElement.classList.add("dark");
    voiceguardApi
      .getHealth()
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (trimmed) {
      navigate(`/audits?search=${encodeURIComponent(trimmed)}`);
      setSearchQuery("");
    }
  };

  const currentTitle =
    PAGE_TITLES[location.pathname] ||
    (location.pathname.startsWith("/audits/") ? "Audit Inspection" : "VoiceGuard AI");

  return (
    <div className="min-h-screen flex bg-[#050807] text-slate-100 selection:bg-emerald-500/30 selection:text-emerald-200">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/75 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 border-r border-white/[0.07] bg-[#070C0A] flex flex-col transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Logo matching Landing Page */}
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/[0.07]">
          <Link to="/" className="flex items-center gap-3 group">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/10 text-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.18)] transition-transform group-hover:scale-105">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <span className="font-semibold text-sm tracking-tight text-white block">
                VoiceGuard <span className="text-emerald-400">AI</span>
              </span>
              <span className="text-[10px] text-slate-400 block">
                Invariant Verification
              </span>
            </div>
          </Link>
          <button
            className="lg:hidden rounded-lg p-1.5 text-slate-400 hover:bg-white/[0.05] hover:text-white"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/dashboard"}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 ${
                    isActive
                      ? "bg-emerald-500/12 text-emerald-300 border border-emerald-400/30 shadow-[0_0_16px_rgba(16,185,129,0.12)]"
                      : "border border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        {/* Engine Footer */}
        <div className="p-4 border-t border-white/[0.07] bg-[#060A08]">
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 space-y-1.5 text-xs">
            <div className="flex items-center gap-2">
              <Activity
                className={`w-3.5 h-3.5 shrink-0 ${
                  health?.status === "healthy" ? "text-emerald-400" : "text-amber-400"
                }`}
              />
              <span className="text-slate-400">
                Engine:{" "}
                <strong className="text-slate-100 font-medium">
                  {health
                    ? health.ai_provider === "external_llm"
                      ? "Hybrid LLM"
                      : "Rules + Local AI"
                    : "Connecting"}
                </strong>
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-500">
              Transcript audit prototype — not a certified legal compliance system.
            </p>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 relative">
        {/* Subtle ambient top glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed top-0 right-0 left-64 h-64 bg-emerald-500/[0.04] blur-[120px] z-0 hidden lg:block"
        />

        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-6 lg:px-8 border-b border-white/[0.07] bg-[#050807]/85 backdrop-blur-xl flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              className="lg:hidden p-2 rounded-xl border border-white/10 text-slate-300 hover:border-emerald-400/40 hover:text-white transition"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="text-base sm:text-lg font-semibold tracking-tight text-white truncate">
              {currentTitle}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <form onSubmit={handleGlobalSearch} className="hidden md:flex items-center relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search conversation ID..."
                className="w-56 lg:w-72 pl-10 pr-3.5 py-2 text-xs rounded-xl border border-white/[0.09] bg-[#090F0C] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400/50 focus:ring-1 focus:ring-emerald-400/30 transition"
              />
            </form>

            <Link
              to="/violations"
              aria-label="View violations notifications"
              className="relative p-2 rounded-xl border border-white/[0.09] bg-[#090F0C] text-slate-300 hover:border-emerald-400/40 hover:text-emerald-300 transition"
            >
              <Bell className="w-4 h-4" />
              <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-emerald-400" />
            </Link>

            <div className="hidden sm:flex items-center gap-2.5 pl-3 border-l border-white/[0.08]">
              <div className="w-8 h-8 rounded-full border border-emerald-400/35 bg-emerald-500/15 text-emerald-300 flex items-center justify-center text-xs font-semibold">
                SA
              </div>
              <div className="leading-tight">
                <span className="text-xs font-medium text-slate-100 block">
                  Safety Auditor
                </span>
                <span className="text-[10px] text-slate-400 block">Workspace</span>
              </div>
            </div>
          </div>
        </header>

        <main className="relative z-10 flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
