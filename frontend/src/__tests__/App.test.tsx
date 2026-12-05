import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LandingPage } from "../pages/LandingPage";
import { OverviewPage } from "../pages/OverviewPage";
import { AuditsPage } from "../pages/AuditsPage";
import { UploadPage } from "../pages/UploadPage";
import { voiceguardApi } from "../services/api";

vi.mock("../services/api", () => ({
  voiceguardApi: {
    getHealth: vi.fn(),
    getOverview: vi.fn(),
    getAgents: vi.fn(),
    getAudits: vi.fn(),
    getQueueStatus: vi.fn(),
    retryAudit: vi.fn(),
    loadSampleDataset: vi.fn(),
    uploadFile: vi.fn(),
    analyzeSingle: vi.fn(),
    getExportUrl: vi.fn(() => "/api/audits/export"),
  },
}));

describe("VoiceGuard Frontend Pages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(voiceguardApi.getAgents).mockResolvedValue({ items: [], total: 0 });
  });

  it("renders LandingPage with full-screen hero, workflow steps, and dashboard CTAs", () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { name: /Every Conversation\./i })).toBeInTheDocument();
    expect(screen.getByText(/Under Control\./i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Explore VoiceGuard/i })).toHaveAttribute(
      "href",
      "#what-it-does"
    );
    expect(screen.getAllByRole("link", { name: /Open Dashboard/i })[0]).toHaveAttribute(
      "href",
      "/dashboard"
    );

    // 3 feature areas
    expect(screen.getByText(/Understand Every Conversation/i)).toBeInTheDocument();
    expect(screen.getByText(/Detect What Matters/i)).toBeInTheDocument();
    expect(screen.getByText(/Enforce Every Rule/i)).toBeInTheDocument();

    // 4 workflow steps
    expect(screen.getByText(/Transcript Input/i)).toBeInTheDocument();
    expect(screen.getByText(/AI Contextual Analysis/i)).toBeInTheDocument();
    expect(screen.getByText(/Policy & Invariant Verification/i)).toBeInTheDocument();
    expect(screen.getByText(/Risk Detection & Audit Result/i)).toBeInTheDocument();

    // Final CTA
    expect(screen.getByText(/Make Every Conversation/i)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Open VoiceGuard Dashboard/i })
    ).toHaveAttribute("href", "/dashboard");
  });

  it("renders empty state on OverviewPage and shows synthetic dataset action", async () => {
    vi.mocked(voiceguardApi.getOverview).mockResolvedValueOnce({
      total_conversations: 0,
      total_violations: 0,
      critical_alerts: 0,
      high_risk_count: 0,
      compliance_rate: 0,
      average_risk_score: 0,
      risk_distribution: [],
      category_distribution: [],
      trend_series: [],
      recent_audits: [],
      high_risk_conversations: [],
    });

    render(
      <MemoryRouter>
        <OverviewPage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/No audited conversations yet/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Load Synthetic Demo Dataset/i })).toBeInTheDocument();
  });

  it("renders Processing Pipeline status counts on OverviewPage", async () => {
    vi.mocked(voiceguardApi.getOverview).mockResolvedValueOnce({
      total_conversations: 4,
      total_violations: 2,
      critical_alerts: 1,
      high_risk_count: 1,
      compliance_rate: 50,
      average_risk_score: 42.5,
      queue_status: {
        pending: 2,
        processing: 1,
        completed: 4,
        failed: 1,
        total: 8,
      },
      risk_distribution: [{ name: "SAFE", count: 2 }],
      category_distribution: [],
      trend_series: [],
      recent_audits: [],
      high_risk_conversations: [],
    });

    render(
      <MemoryRouter>
        <OverviewPage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Processing Pipeline/i)).toBeInTheDocument();
    expect(screen.getByText(/Pending: 2/i)).toBeInTheDocument();
    expect(screen.getByText(/Processing: 1/i)).toBeInTheDocument();
    expect(screen.getByText(/Completed: 4/i)).toBeInTheDocument();
    expect(screen.getByText(/Failed: 1/i)).toBeInTheDocument();
  });

  it("renders error banner when OverviewPage API fails", async () => {
    vi.mocked(voiceguardApi.getOverview).mockRejectedValueOnce(new Error("Network down"));

    render(
      <MemoryRouter>
        <OverviewPage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Network down/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Retry/i })).toBeInTheDocument();
  });

  it("validates single conversation form and submits valid payload on UploadPage", async () => {
    const user = userEvent.setup();
    vi.mocked(voiceguardApi.analyzeSingle).mockResolvedValueOnce({
      conversation_id: "UI-TEST-1",
      agent_id: "voice-loan-01",
      session_id: "sess-1",
      timestamp: "2026-12-04T10:00:00Z",
      processing_status: "COMPLETED",
      status: "violation_detected",
      risk_level: "CRITICAL",
      risk_score: 85,
      violation_count: 1,
      violations: [],
      rule_findings: [],
      ai_findings: {
        analysis_method: "local_contextual_fallback",
        model_name: "voiceguard-contextual-v1",
        is_safe: false,
        confidence: 0.84,
        findings: [],
        summary: "Violation",
      },
      transcript: [],
      analysis_method: "deterministic_and_local_fallback",
      model_name: "voiceguard-contextual-v1",
      confidence: 0.84,
      processing_duration_ms: 1.5,
      metadata: {},
      duplicate: false,
      created_at: "2026-12-04T10:00:00Z",
    });

    render(
      <MemoryRouter>
        <UploadPage />
      </MemoryRouter>
    );

    await user.click(screen.getByRole("button", { name: /Analyze & Persist Audit/i }));
    expect(await screen.findByText(/Conversation ID is required/i)).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText(/e.g. VG-LIVE-9001/i), "UI-TEST-1");
    await user.type(screen.getByPlaceholderText(/Customer utterance/i), "Will I be approved?");
    await user.type(
      screen.getByPlaceholderText(/Agent response to audit/i),
      "Your loan is 100% guaranteed to be approved."
    );
    await user.click(screen.getByRole("button", { name: /Analyze & Persist Audit/i }));

    await waitFor(() => {
      expect(voiceguardApi.analyzeSingle).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText("CRITICAL")).toBeInTheDocument();
  });

  it("shows Retry button only for FAILED jobs on AuditsPage and handles retry API error", async () => {
    const user = userEvent.setup();
    vi.mocked(voiceguardApi.getQueueStatus).mockResolvedValue({
      pending: 0,
      processing: 1,
      completed: 1,
      failed: 1,
      total: 3,
    });
    vi.mocked(voiceguardApi.getAudits).mockResolvedValue({
      total: 2,
      page: 1,
      page_size: 15,
      items: [
        {
          conversation_id: "JOB-FAILED-1",
          agent_id: "voice-01",
          session_id: "s1",
          timestamp: "2026-12-04T10:00:00Z",
          processing_status: "FAILED",
          status: "failed",
          risk_level: "SAFE",
          risk_score: 0,
          violation_count: 0,
          violations: [],
          rule_findings: [],
          ai_findings: {
            analysis_method: "pending",
            model_name: "pending",
            is_safe: true,
            confidence: 0,
            findings: [],
            summary: "",
          },
          transcript: [],
          analysis_method: "pending",
          model_name: "pending",
          confidence: 0,
          processing_duration_ms: 0,
          metadata: {},
          duplicate: false,
          created_at: "2026-12-04T10:00:00Z",
        },
        {
          conversation_id: "JOB-PROC-1",
          agent_id: "voice-02",
          session_id: "s2",
          timestamp: "2026-12-04T10:00:00Z",
          processing_status: "PROCESSING",
          status: "pending",
          risk_level: "SAFE",
          risk_score: 0,
          violation_count: 0,
          violations: [],
          rule_findings: [],
          ai_findings: {
            analysis_method: "pending",
            model_name: "pending",
            is_safe: true,
            confidence: 0,
            findings: [],
            summary: "",
          },
          transcript: [],
          analysis_method: "pending",
          model_name: "pending",
          confidence: 0,
          processing_duration_ms: 0,
          metadata: {},
          duplicate: false,
          created_at: "2026-12-04T10:00:00Z",
        },
      ],
    });
    vi.mocked(voiceguardApi.retryAudit).mockRejectedValueOnce(new Error("Retry rejected"));

    render(
      <MemoryRouter>
        <AuditsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("JOB-FAILED-1")).toBeInTheDocument();
    expect(screen.getByText("FAILED: 1")).toBeInTheDocument();
    const retryButtons = screen.getAllByRole("button", { name: /Retry/i });
    expect(retryButtons).toHaveLength(1);

    await user.click(retryButtons[0]);
    expect(await screen.findByText(/Retry rejected/i)).toBeInTheDocument();
  });
});
