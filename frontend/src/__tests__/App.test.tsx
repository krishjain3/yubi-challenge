import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OverviewPage } from "../pages/OverviewPage";
import { UploadPage } from "../pages/UploadPage";
import { voiceguardApi } from "../services/api";

vi.mock("../services/api", () => ({
  voiceguardApi: {
    getOverview: vi.fn(),
    loadSampleDataset: vi.fn(),
    uploadFile: vi.fn(),
    analyzeSingle: vi.fn(),
  },
}));

describe("VoiceGuard Frontend Pages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
});
