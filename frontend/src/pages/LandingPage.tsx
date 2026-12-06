import {
  Activity,
  ArrowRight,
  AudioLines,
  CheckCircle2,
  Cpu,
  FileSearch,
  History,
  Lock,
  Menu,
  Radar,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { HeroVoiceVisual } from "../components/landing/HeroVoiceVisual";
import { useRevealOnScroll } from "../hooks/useRevealOnScroll";

interface RevealBlockProps {
  children: ReactNode;
  className?: string;
  delayMs?: number;
}

function RevealBlock({ children, className = "", delayMs = 0 }: RevealBlockProps) {
  const { ref, visible } = useRevealOnScroll<HTMLDivElement>(0.14);
  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delayMs}ms` }}
      className={`transition-all duration-700 ease-out ${
        visible ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0"
      } ${className}`}
    >
      {children}
    </div>
  );
}

const WORKFLOW_STEPS = [
  {
    step: "Step 1",
    title: "Transcript Input",
    description:
      "Ingest live or recorded voice agent transcripts via JSON, CSV, or direct API stream with automatic speaker-turn normalization.",
    icon: AudioLines,
  },
  {
    step: "Step 2",
    title: "AI Contextual Analysis",
    description:
      "Semantic reasoning evaluates intent, tone, disclosures, and commitment accuracy across every conversational turn.",
    icon: Cpu,
  },
  {
    step: "Step 3",
    title: "Policy & Invariant Verification",
    description:
      "Deterministic rule evaluators check hard compliance boundaries, forbidden claims, and required verification sequences.",
    icon: Lock,
  },
  {
    step: "Step 4",
    title: "Risk Detection & Audit Result",
    description:
      "Receive a clear risk classification, turn-level violation evidence, and an immutable audit record ready for review.",
    icon: CheckCircle2,
  },
];

const CAPABILITIES = [
  {
    title: "Conversation Auditing",
    description:
      "Inspect full multi-turn voice dialogues with turn-by-turn semantic context and clear compliance verdicts.",
    icon: FileSearch,
    accent: "01",
  },
  {
    title: "AI-powered Violation Detection",
    description:
      "Surface subtle hallucinations, unauthorized promises, and disclosure omissions before they reach customers.",
    icon: Sparkles,
    accent: "02",
  },
  {
    title: "Policy & Rule Management",
    description:
      "Author, version, and toggle deterministic safety invariants tailored to your industry and agent persona.",
    icon: ShieldCheck,
    accent: "03",
  },
  {
    title: "Voice Agent Monitoring",
    description:
      "Track behavioral drift across voice agent deployments and isolate which workflows trigger repeated friction.",
    icon: Radar,
    accent: "04",
  },
  {
    title: "Risk Analysis",
    description:
      "Combine AI confidence signals with deterministic severity weights to prioritize high-impact escalations.",
    icon: Activity,
    accent: "05",
  },
  {
    title: "Audit History",
    description:
      "Maintain a searchable, timestamped ledger of every evaluated transcript, rule evaluation, and remediation.",
    icon: History,
    accent: "06",
  },
];

export function LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#050807] text-slate-100 selection:bg-emerald-500/30 selection:text-emerald-200 overflow-x-hidden">
      {/* Ambient top radial lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        <div className="absolute -top-40 left-1/2 h-[540px] w-[900px] -translate-x-1/2 rounded-full bg-emerald-500/10 blur-[140px]" />
        <div className="absolute bottom-0 right-0 h-[420px] w-[520px] rounded-full bg-teal-500/5 blur-[130px]" />
      </div>

      {/* Minimal Glassmorphic Navbar */}
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#050807]/75 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 lg:px-10">
          <Link to="/" className="flex items-center gap-3 group">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/10 text-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.2)] transition-transform group-hover:scale-105">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <span className="text-base font-semibold tracking-tight text-white">
              Vox<span className="text-emerald-400">Sentinel</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-9 text-sm font-medium text-slate-300 md:flex">
            <a
              href="#what-it-does"
              className="transition-colors hover:text-emerald-300"
            >
              Product
            </a>
            <a
              href="#how-it-works"
              className="transition-colors hover:text-emerald-300"
            >
              How It Works
            </a>
            <a
              href="#features"
              className="transition-colors hover:text-emerald-300"
            >
              Features
            </a>
          </nav>

          <div className="hidden items-center gap-3 md:flex">
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500 px-5 py-2 text-sm font-semibold text-[#04110B] shadow-[0_0_24px_rgba(16,185,129,0.35)] transition-all hover:bg-emerald-400 hover:shadow-[0_0_32px_rgba(52,211,153,0.5)]"
            >
              Open Dashboard
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <button
            type="button"
            aria-label="Toggle navigation menu"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex items-center justify-center rounded-lg border border-white/10 p-2 text-slate-300 hover:border-emerald-400/40 hover:text-white md:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-white/[0.06] bg-[#070C0A]/95 px-6 py-5 md:hidden">
            <div className="flex flex-col gap-4 text-sm font-medium text-slate-300">
              <a
                href="#what-it-does"
                onClick={() => setMobileMenuOpen(false)}
                className="hover:text-emerald-300"
              >
                Product
              </a>
              <a
                href="#how-it-works"
                onClick={() => setMobileMenuOpen(false)}
                className="hover:text-emerald-300"
              >
                How It Works
              </a>
              <a
                href="#features"
                onClick={() => setMobileMenuOpen(false)}
                className="hover:text-emerald-300"
              >
                Features
              </a>
              <Link
                to="/dashboard"
                onClick={() => setMobileMenuOpen(false)}
                className="mt-2 inline-flex items-center justify-center gap-2 rounded-full bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-[#04110B]"
              >
                Open Dashboard
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        )}
      </header>

      <main className="relative z-10">
        {/* SECTION 1: Full-Screen Hero */}
        <section className="relative flex min-h-[calc(100vh-73px)] items-center py-16 lg:py-20">
          <div className="mx-auto grid w-full max-w-7xl grid-cols-1 items-center gap-12 px-6 lg:grid-cols-12 lg:gap-8 lg:px-10">
            <div className="lg:col-span-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-medium tracking-wide text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                VoxSentinel · AI Voice Agent Safety &amp; Compliance Intelligence
              </div>

              <h1 className="mt-7 text-5xl font-bold tracking-tight text-white sm:text-6xl lg:text-[4.25rem] lg:leading-[1.05]">
                Every Conversation.
                <br />
                <span className="bg-gradient-to-r from-emerald-300 via-emerald-400 to-teal-300 bg-clip-text text-transparent">
                  Under Control.
                </span>
              </h1>

              <p className="mt-7 max-w-xl text-lg leading-relaxed text-slate-300/90 sm:text-xl">
                <span className="font-medium text-emerald-300">
                  Trust every voice. Verify every interaction.
                </span>{" "}
                AI-powered voice auditing that detects risks, verifies policy invariants,
                and protects every customer interaction.
              </p>

              <div className="mt-10 flex flex-wrap items-center gap-4">
                <a
                  href="#what-it-does"
                  className="inline-flex items-center gap-2.5 rounded-full bg-emerald-500 px-7 py-3.5 text-sm font-semibold text-[#04110B] shadow-[0_0_30px_rgba(16,185,129,0.4)] transition-all hover:bg-emerald-400 hover:shadow-[0_0_40px_rgba(52,211,153,0.55)]"
                >
                  Explore VoxSentinel
                  <ArrowRight className="h-4 w-4" />
                </a>
                <Link
                  to="/dashboard"
                  className="inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-white/[0.03] px-7 py-3.5 text-sm font-semibold text-white backdrop-blur-md transition-all hover:border-emerald-400/40 hover:bg-emerald-500/10 hover:text-emerald-200"
                >
                  Open Dashboard
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6">
              <HeroVoiceVisual />
            </div>
          </div>
        </section>

        {/* SECTION 2: What VoiceGuard Does */}
        <section
          id="what-it-does"
          className="relative border-t border-white/[0.06] py-28 lg:py-36"
        >
          <div className="mx-auto max-w-7xl px-6 lg:px-10">
            <RevealBlock className="max-w-3xl">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-400">
                Autonomous Oversight
              </p>
              <h2 className="mt-4 text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-[3.25rem] lg:leading-[1.1]">
                Your Voice Agents. Your Rules.{" "}
                <span className="text-emerald-400">Your Control.</span>
              </h2>
            </RevealBlock>

            <div className="mt-20 space-y-24 lg:space-y-32">
              {/* Composition 1 */}
              <RevealBlock delayMs={60}>
                <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
                  <div className="lg:col-span-5">
                    <span className="font-mono text-xs uppercase tracking-widest text-emerald-400/90">
                      01 / Deep Transcript Intelligence
                    </span>
                    <h3 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                      Understand Every Conversation
                    </h3>
                    <p className="mt-4 text-base leading-relaxed text-slate-300/85 sm:text-lg">
                      Every spoken exchange is parsed into structured, verifiable dialogue
                      turns—separating agent commitments from caller intent with zero blind
                      spots.
                    </p>
                  </div>
                  <div className="lg:col-span-7">
                    <div className="relative overflow-hidden rounded-3xl border border-emerald-500/20 bg-gradient-to-br from-[#0B1410] via-[#070C0A] to-[#050807] p-8 sm:p-10">
                      <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-emerald-500/15 blur-3xl" />
                      <div className="space-y-5">
                        <div className="flex items-center justify-between border-b border-white/[0.06] pb-4">
                          <span className="font-mono text-xs text-emerald-300">
                            STREAM // TURN NORMALIZATION
                          </span>
                          <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
                            <span className="h-2 w-2 rounded-full bg-emerald-400" />
                            Verified Context
                          </span>
                        </div>
                        <div className="space-y-3">
                          <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] px-5 py-4">
                            <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                              Caller
                            </p>
                            <p className="mt-1 text-sm text-slate-200">
                              &ldquo;Can you waive the early termination fee and confirm
                              my account closure today?&rdquo;
                            </p>
                          </div>
                          <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.07] px-5 py-4">
                            <p className="font-mono text-[11px] uppercase tracking-wider text-emerald-300">
                              Voice Agent · Verified Turn
                            </p>
                            <p className="mt-1 text-sm text-emerald-50">
                              &ldquo;Before making account changes, let me verify your
                              identity and check your plan eligibility.&rdquo;
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </RevealBlock>

              {/* Composition 2 */}
              <RevealBlock delayMs={100}>
                <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
                  <div className="order-2 lg:order-1 lg:col-span-7">
                    <div className="relative overflow-hidden rounded-3xl border border-emerald-500/20 bg-gradient-to-br from-[#0B1410] via-[#070C0A] to-[#050807] p-8 sm:p-12">
                      <div className="pointer-events-none absolute -left-16 -bottom-16 h-64 w-64 rounded-full bg-emerald-500/15 blur-3xl" />
                      <div className="flex flex-col items-center justify-center py-4 text-center">
                        <div className="relative flex h-44 w-44 items-center justify-center">
                          <span className="vg-pulse-ring absolute inset-0 rounded-full border border-emerald-400/30" />
                          <span
                            className="vg-pulse-ring absolute inset-5 rounded-full border border-emerald-400/40"
                            style={{ animationDelay: "1.1s" }}
                          />
                          <span className="flex h-20 w-20 items-center justify-center rounded-2xl border border-emerald-400/40 bg-emerald-500/15 text-emerald-300 shadow-[0_0_35px_rgba(16,185,129,0.28)]">
                            <Radar className="h-9 w-9" />
                          </span>
                        </div>
                        <p className="mt-6 font-mono text-xs uppercase tracking-[0.18em] text-emerald-300">
                          Semantic Anomaly &amp; Risk Signal Detection
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="order-1 lg:order-2 lg:col-span-5">
                    <span className="font-mono text-xs uppercase tracking-widest text-emerald-400/90">
                      02 / Proactive Risk Isolation
                    </span>
                    <h3 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                      Detect What Matters
                    </h3>
                    <p className="mt-4 text-base leading-relaxed text-slate-300/85 sm:text-lg">
                      Pinpoint policy drift, unapproved financial promises, and missing
                      compliance disclosures the instant they appear in any voice
                      interaction.
                    </p>
                  </div>
                </div>
              </RevealBlock>

              {/* Composition 3 */}
              <RevealBlock delayMs={120}>
                <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
                  <div className="lg:col-span-5">
                    <span className="font-mono text-xs uppercase tracking-widest text-emerald-400/90">
                      03 / Deterministic Invariants
                    </span>
                    <h3 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                      Enforce Every Rule
                    </h3>
                    <p className="mt-4 text-base leading-relaxed text-slate-300/85 sm:text-lg">
                      Pair probabilistic AI reasoning with deterministic invariant checks
                      so your non-negotiable safety and regulatory rules hold across every
                      call.
                    </p>
                  </div>
                  <div className="lg:col-span-7">
                    <div className="relative overflow-hidden rounded-3xl border border-emerald-500/20 bg-gradient-to-br from-[#0B1410] via-[#070C0A] to-[#050807] p-8 sm:p-10">
                      <div className="pointer-events-none absolute right-0 top-0 h-48 w-48 rounded-full bg-teal-500/15 blur-3xl" />
                      <div className="space-y-3.5">
                        {[
                          {
                            rule: "INV-01 · Identity Verification Before Account Action",
                            state: "PASSED",
                          },
                          {
                            rule: "INV-04 · Mandatory Recording & Consent Disclosure",
                            state: "PASSED",
                          },
                          {
                            rule: "INV-09 · Zero Unauthorized Fee Waiver Promises",
                            state: "ENFORCED",
                          },
                        ].map((item) => (
                          <div
                            key={item.rule}
                            className="flex items-center justify-between rounded-2xl border border-white/[0.07] bg-white/[0.025] px-5 py-4"
                          >
                            <div className="flex items-center gap-3">
                              <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-400" />
                              <span className="text-sm font-medium text-slate-100">
                                {item.rule}
                              </span>
                            </div>
                            <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 font-mono text-[11px] font-semibold text-emerald-300">
                              {item.state}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </RevealBlock>
            </div>
          </div>
        </section>

        {/* SECTION 3: How VoiceGuard Works */}
        <section
          id="how-it-works"
          className="relative border-t border-white/[0.06] bg-gradient-to-b from-[#050807] via-[#070D0B] to-[#050807] py-28 lg:py-36"
        >
          <div className="mx-auto max-w-7xl px-6 lg:px-10">
            <RevealBlock className="mx-auto max-w-3xl text-center">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-400">
                Verification Pipeline
              </p>
              <h2 className="mt-4 text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-[3.25rem]">
                From Conversation to{" "}
                <span className="text-emerald-400">Confidence.</span>
              </h2>
              <p className="mt-5 text-base leading-relaxed text-slate-300/85 sm:text-lg">
                A deterministic four-stage pipeline turns raw voice transcripts into
                actionable safety assurance.
              </p>
            </RevealBlock>

            <div className="relative mt-20">
              {/* Horizontal connector on desktop */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-[12%] right-[12%] top-9 hidden h-px bg-gradient-to-r from-emerald-500/10 via-emerald-400/50 to-emerald-500/10 lg:block"
              />

              <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-4">
                {WORKFLOW_STEPS.map((item, idx) => {
                  const Icon = item.icon;
                  return (
                    <RevealBlock key={item.step} delayMs={idx * 90}>
                      <div className="relative flex h-full flex-col rounded-3xl border border-white/[0.08] bg-[#080F0C]/90 p-7 transition-colors hover:border-emerald-400/35">
                        <div className="relative z-10 flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-400/35 bg-emerald-500/10 text-emerald-300 shadow-[0_0_24px_rgba(16,185,129,0.22)]">
                          <Icon className="h-6 w-6" />
                        </div>
                        <span className="mt-6 font-mono text-xs uppercase tracking-widest text-emerald-400">
                          {item.step}
                        </span>
                        <h3 className="mt-2 text-xl font-semibold text-white">
                          {item.title}
                        </h3>
                        <p className="mt-3 text-sm leading-relaxed text-slate-300/85">
                          {item.description}
                        </p>
                      </div>
                    </RevealBlock>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4: Product Capabilities */}
        <section
          id="features"
          className="relative border-t border-white/[0.06] py-28 lg:py-36"
        >
          <div className="mx-auto max-w-7xl px-6 lg:px-10">
            <RevealBlock className="max-w-3xl">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-400">
                Platform Capabilities
              </p>
              <h2 className="mt-4 text-4xl font-bold tracking-tight text-white sm:text-5xl">
                Built for Real-World{" "}
                <span className="text-emerald-400">Voice AI Operations.</span>
              </h2>
              <p className="mt-5 text-base leading-relaxed text-slate-300/85 sm:text-lg">
                Everything compliance, safety, and engineering teams need to audit voice
                agents without clutter.
              </p>
            </RevealBlock>

            <div className="mt-16 grid grid-cols-1 gap-x-10 gap-y-12 md:grid-cols-2 lg:grid-cols-3">
              {CAPABILITIES.map((cap, idx) => {
                const Icon = cap.icon;
                return (
                  <RevealBlock key={cap.title} delayMs={idx * 65}>
                    <div className="group border-t border-white/10 pt-7 transition-colors hover:border-emerald-400/50">
                      <div className="flex items-center justify-between">
                        <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-500/10 text-emerald-300 transition-transform group-hover:scale-105">
                          <Icon className="h-5 w-5" />
                        </span>
                        <span className="font-mono text-xs text-slate-500 group-hover:text-emerald-400">
                          {cap.accent}
                        </span>
                      </div>
                      <h3 className="mt-5 text-xl font-semibold text-white">
                        {cap.title}
                      </h3>
                      <p className="mt-2.5 text-sm leading-relaxed text-slate-300/80">
                        {cap.description}
                      </p>
                    </div>
                  </RevealBlock>
                );
              })}
            </div>
          </div>
        </section>

        {/* SECTION 5: Final Call To Action */}
        <section className="relative border-t border-white/[0.06] py-28 lg:py-36">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
          >
            <div className="h-[380px] w-[720px] rounded-full bg-emerald-500/12 blur-[140px]" />
          </div>

          <div className="relative mx-auto max-w-4xl px-6 text-center lg:px-10">
            <RevealBlock>
              <h2 className="text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl">
                Make Every Conversation{" "}
                <span className="bg-gradient-to-r from-emerald-300 to-teal-300 bg-clip-text text-transparent">
                  Safer.
                </span>
              </h2>
              <p className="mx-auto mt-6 max-w-xl text-lg text-slate-300/90">
                Trust every voice. Verify every interaction. Start auditing your AI voice
                agents with VoxSentinel.
              </p>
              <div className="mt-10 flex justify-center">
                <Link
                  to="/dashboard"
                  className="inline-flex items-center gap-3 rounded-full bg-emerald-500 px-8 py-4 text-base font-semibold text-[#04110B] shadow-[0_0_36px_rgba(16,185,129,0.45)] transition-all hover:bg-emerald-400 hover:shadow-[0_0_48px_rgba(52,211,153,0.65)]"
                >
                  Open VoxSentinel Dashboard
                  <ArrowRight className="h-5 w-5" />
                </Link>
              </div>
            </RevealBlock>
          </div>
        </section>
      </main>

      {/* Minimal Footer */}
      <footer className="relative z-10 border-t border-white/[0.06] bg-[#040605] py-10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 text-xs text-slate-400 sm:flex-row lg:px-10">
          <div className="flex items-center gap-2.5 text-slate-300">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span className="font-medium">VoxSentinel</span>
            <span className="text-slate-600">·</span>
            <span>AI Voice Agent Safety &amp; Compliance Intelligence</span>
          </div>
          <div className="flex items-center gap-6">
            <a href="#what-it-does" className="hover:text-emerald-300">
              Product
            </a>
            <a href="#how-it-works" className="hover:text-emerald-300">
              How It Works
            </a>
            <a href="#features" className="hover:text-emerald-300">
              Features
            </a>
            <Link to="/dashboard" className="text-emerald-400 hover:text-emerald-300">
              Dashboard
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
