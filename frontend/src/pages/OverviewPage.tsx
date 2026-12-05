import { ArrowRight, CheckCircle2, FileSearch, ShieldAlert, Upload } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

function HeroMonitorIllustration() {
  const waveHeights = [14, 28, 42, 22, 54, 34, 18, 46, 62, 36, 20, 48, 30, 16, 38, 24, 12];

  return (
    <div className="relative w-full max-w-[440px] mx-auto select-none">
      {/* Soft mint background glow */}
      <div
        aria-hidden="true"
        className="absolute -inset-4 rounded-full bg-gradient-to-tr from-emerald-100/70 via-emerald-50/50 to-transparent blur-2xl"
      />

      <svg
        viewBox="0 0 460 320"
        className="relative w-full h-auto drop-shadow-[0_22px_36px_rgba(15,23,42,0.10)]"
        role="img"
        aria-label="VoiceGuard AI monitor displaying voice waveform and safety shield"
      >
        <defs>
          <linearGradient id="screenBezel" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#1E293B" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>
          <linearGradient id="shieldGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#22C55E" />
            <stop offset="50%" stopColor="#10B981" />
            <stop offset="100%" stopColor="#047857" />
          </linearGradient>
        </defs>

        {/* Monitor Stand */}
        <path d="M200 248 L242 248 L250 276 L192 276 Z" fill="#CBD5E1" />
        <rect x="168" y="274" width="106" height="8" rx="4" fill="#94A3B8" />

        {/* Tilted Floating Monitor Frame */}
        <g transform="rotate(-3 220 140)">
          <rect
            x="44"
            y="36"
            width="346"
            height="214"
            rx="18"
            fill="url(#screenBezel)"
          />
          <rect
            x="54"
            y="46"
            width="326"
            height="194"
            rx="12"
            fill="#FFFFFF"
          />

          {/* Subtle top header dots */}
          <circle cx="74" cy="64" r="4" fill="#E2E8F0" />
          <circle cx="88" cy="64" r="4" fill="#E2E8F0" />
          <circle cx="102" cy="64" r="4" fill="#D1FAE5" />
          <rect x="120" y="60" width="90" height="8" rx="4" fill="#F1F5F9" />

          {/* Voice Waveform Bars */}
          <g transform="translate(82, 134)">
            {waveHeights.map((h, i) => {
              const x = i * 16;
              const y = -h / 2;
              const fill = i % 3 === 0 ? "#059669" : i % 2 === 0 ? "#10B981" : "#34D399";
              return (
                <rect
                  key={i}
                  x={x}
                  y={y}
                  width="8"
                  height={h}
                  rx="4"
                  fill={fill}
                />
              );
            })}
          </g>

          {/* Subtle transcript lines below waveform */}
          <rect x="82" y="190" width="210" height="7" rx="3.5" fill="#E2E8F0" />
          <rect x="82" y="206" width="150" height="7" rx="3.5" fill="#F1F5F9" />
        </g>

        {/* Overlapping Green Shield with Checkmark */}
        <g transform="translate(324, 168)">
          <path
            d="M48 4 L90 20 V54 C90 82 72 104 48 114 C24 104 6 82 6 54 V20 Z"
            fill="url(#shieldGrad)"
            stroke="#FFFFFF"
            strokeWidth="4"
          />
          <path
            d="M31 58 L43 70 L67 44"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </svg>
    </div>
  );
}

const FEATURE_CARDS = [
  {
    title: "Audit Conversations",
    description: "Analyze voice-agent transcripts and evaluate conversations using AI.",
    icon: FileSearch,
    to: "/audits",
  },
  {
    title: "Detect Violations",
    description: "Identify policy violations, unsafe responses, and compliance risks.",
    icon: ShieldAlert,
    to: "/violations",
  },
  {
    title: "Ensure Compliance",
    description: "Verify conversations against configured policies and rules.",
    icon: CheckCircle2,
    to: "/policies",
  },
];

export function OverviewPage() {
  const navigate = useNavigate();

  return (
    <div className="py-6 sm:py-10 space-y-14">
      {/* Hero Section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 items-center gap-10 lg:gap-8">
        <div className="lg:col-span-6 space-y-6">
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.12]">
            Audit Your
            <br />
            Voice Agents
            <br />
            <span className="text-[#057A4B]">with AI.</span>
          </h1>

          <p className="text-base sm:text-lg text-slate-600 max-w-md leading-relaxed">
            Find policy violations, improve safety, and keep your conversations compliant.
          </p>

          <div className="flex flex-wrap items-center gap-3.5 pt-1">
            <button
              type="button"
              onClick={() => navigate("/upload#single-audit")}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#057A4B] hover:bg-[#04643E] text-white text-sm font-semibold shadow-sm transition"
            >
              <span>Run a New Audit</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => navigate("/upload")}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-white hover:bg-slate-50 text-slate-800 border border-slate-200/90 text-sm font-semibold shadow-2xs transition"
            >
              <Upload className="w-4 h-4 text-slate-600" />
              <span>Upload Transcripts</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 flex justify-center lg:justify-end">
          <HeroMonitorIllustration />
        </div>
      </section>

      {/* Three Supporting Feature Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {FEATURE_CARDS.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.title}
              to={card.to}
              className="group rounded-2xl border border-slate-200/80 bg-white/95 p-6 shadow-[0_4px_20px_rgba(15,23,42,0.03)] hover:shadow-[0_10px_28px_rgba(5,122,75,0.08)] hover:border-emerald-200 transition"
            >
              <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center mb-4 group-hover:bg-emerald-100/80 transition">
                <Icon className="w-5 h-5 text-[#057A4B]" />
              </div>
              <h2 className="text-base font-semibold text-slate-900">{card.title}</h2>
              <p className="mt-1.5 text-sm text-slate-500 leading-relaxed">
                {card.description}
              </p>
            </Link>
          );
        })}
      </section>
    </div>
  );
}
