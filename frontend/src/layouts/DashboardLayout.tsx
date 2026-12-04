import {
  Activity,
  AlertOctagon,
  Bot,
  FileText,
  Gauge,
  LayoutDashboard,
  Menu,
  Moon,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sun,
  UploadCloud,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { voiceguardApi } from "../services/api";
import type { HealthStatus } from "../types/voiceguard";

const NAV_ITEMS = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/audits", label: "Conversation Audits", icon: FileText },
  { to: "/upload", label: "Upload Conversations", icon: UploadCloud },
  { to: "/violations", label: "Violations", icon: AlertOctagon },
  { to: "/agents", label: "Voice Agents", icon: Bot },
  { to: "/policies", label: "Policies & Rules", icon: ShieldAlert },
  { to: "/performance", label: "Performance", icon: Gauge },
  { to: "/settings", label: "Settings", icon: Settings },
];

const PAGE_TITLES: Record<string, string> = {
  "/": "Safety & Compliance Overview",
  "/audits": "Conversation Audits",
  "/upload": "Ingest & Upload Transcripts",
  "/violations": "Detected Violations",
  "/agents": "Voice Agent Risk Profiles",
  "/policies": "Policies & Invariant Rules",
  "/performance": "Latency & Benchmark Performance",
  "/settings": "Platform Settings",
};

export function DashboardLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  useEffect(() => {
    voiceguardApi
      .getHealth()
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  const currentTitle = location.pathname.startsWith("/audits/")
    ? "Conversation Audit Report"
    : PAGE_TITLES[location.pathname] || "VoiceGuard AI";

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (trimmed) {
      navigate(`/audits?search=${encodeURIComponent(trimmed)}`);
      setSearchQuery("");
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-midnight-950 text-slate-900 dark:text-slate-100">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 border-r border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-900 flex flex-col transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-midnight-700">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-tealaccent-500/15 border border-tealaccent-500/30 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4 text-tealaccent-400" />
            </div>
            <div>
              <span className="font-semibold text-sm tracking-tight block">VoiceGuard AI</span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                Invariant Verification
              </span>
            </div>
          </div>
          <button
            className="lg:hidden text-slate-400 hover:text-slate-200"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                    isActive
                      ? "bg-tealaccent-500/10 text-tealaccent-500 dark:text-tealaccent-400 border border-tealaccent-500/20"
                      : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-midnight-800 hover:text-slate-900 dark:hover:text-slate-100"
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-midnight-700 text-xs text-slate-500 dark:text-slate-400 space-y-1">
          <div className="flex items-center gap-2">
            <Activity
              className={`w-3.5 h-3.5 ${
                health?.status === "healthy" ? "text-emerald-400" : "text-amber-400"
              }`}
            />
            <span>
              Engine:{" "}
              <strong className="text-slate-700 dark:text-slate-200">
                {health ? (health.ai_provider === "external_llm" ? "Hybrid LLM" : "Rules + Local AI") : "Connecting"}
              </strong>
            </span>
          </div>
          <p className="text-[11px] opacity-80">
            Transcript audit prototype — not a certified legal compliance system.
          </p>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-4 sm:px-6 border-b border-slate-200 dark:border-midnight-700 bg-white dark:bg-midnight-900 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-midnight-700 text-slate-500"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="text-base sm:text-lg font-semibold tracking-tight truncate">
              {currentTitle}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <form onSubmit={handleGlobalSearch} className="hidden md:flex items-center relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search conversation ID..."
                className="w-56 lg:w-64 pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-midnight-700 bg-slate-50 dark:bg-midnight-850 focus:outline-none focus:border-tealaccent-500"
              />
            </form>

            <button
              onClick={() => setDarkMode(!darkMode)}
              aria-label="Toggle theme"
              className="p-2 rounded-lg border border-slate-200 dark:border-midnight-700 text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-midnight-800 transition"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-200 dark:border-midnight-700">
              <div className="w-7 h-7 rounded-full bg-tealaccent-500/20 text-tealaccent-400 flex items-center justify-center text-xs font-semibold">
                QA
              </div>
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Safety Auditor
              </span>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
