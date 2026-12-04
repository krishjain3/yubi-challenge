import axios from "axios";
import type {
  AgentStats,
  AsyncBatchResponse,
  AuditReport,
  BatchProcessResponse,
  HealthStatus,
  OverviewAnalytics,
  PaginatedAuditsResponse,
  PerformanceMetrics,
  PolicyRule,
  QueueStatusSummary,
} from "../types/voiceguard";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "";

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
});

export const voiceguardApi = {
  getHealth: async (): Promise<HealthStatus> => {
    const { data } = await apiClient.get<HealthStatus>("/api/health");
    return data;
  },

  getOverview: async (): Promise<OverviewAnalytics> => {
    const { data } = await apiClient.get<OverviewAnalytics>("/api/analytics/overview");
    return data;
  },

  getAudits: async (params: {
    page?: number;
    page_size?: number;
    search?: string;
    risk_level?: string;
    status?: string;
    processing_status?: string;
    category?: string;
  }): Promise<PaginatedAuditsResponse> => {
    const { data } = await apiClient.get<PaginatedAuditsResponse>("/api/audits", { params });
    return data;
  },

  getQueueStatus: async (): Promise<QueueStatusSummary> => {
    const { data } = await apiClient.get<QueueStatusSummary>("/api/jobs/status");
    return data;
  },

  retryAudit: async (conversationId: string): Promise<void> => {
    await apiClient.post(`/api/audits/${encodeURIComponent(conversationId)}/retry`);
  },

  getAuditDetail: async (conversationId: string): Promise<AuditReport> => {
    const { data } = await apiClient.get<AuditReport>(`/api/audits/${encodeURIComponent(conversationId)}`);
    return data;
  },

  analyzeSingle: async (payload: Record<string, unknown>): Promise<AuditReport> => {
    const { data } = await apiClient.post<AuditReport>("/api/conversations/analyze", payload);
    return data;
  },

  uploadFile: async (file: File): Promise<BatchProcessResponse> => {
    const formData = new FormData();
    formData.append("file", file);
    const { data } = await apiClient.post<BatchProcessResponse>("/api/conversations/upload", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data;
  },

  uploadFileAsync: async (file: File): Promise<AsyncBatchResponse> => {
    const formData = new FormData();
    formData.append("file", file);
    const { data } = await apiClient.post<AsyncBatchResponse>("/api/conversations/upload-async", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data;
  },

  loadSampleDataset: async (): Promise<BatchProcessResponse> => {
    const { data } = await apiClient.post<BatchProcessResponse>("/api/conversations/load-sample");
    return data;
  },

  getViolations: async (params: {
    severity?: string;
    category?: string;
    search?: string;
  }) => {
    const { data } = await apiClient.get<{
      items: Array<Record<string, unknown>>;
      total: number;
    }>("/api/violations", { params });
    return data;
  },

  getAgents: async (): Promise<{ items: AgentStats[]; total: number }> => {
    const { data } = await apiClient.get<{ items: AgentStats[]; total: number }>("/api/agents");
    return data;
  },

  getPolicies: async (): Promise<PolicyRule[]> => {
    const { data } = await apiClient.get<PolicyRule[]>("/api/policies");
    return data;
  },

  updatePolicy: async (
    ruleId: string,
    payload: { enabled?: boolean; description?: string; suggested_correction?: string }
  ): Promise<PolicyRule> => {
    const { data } = await apiClient.patch<PolicyRule>(`/api/policies/${encodeURIComponent(ruleId)}`, payload);
    return data;
  },

  getPerformance: async (): Promise<PerformanceMetrics> => {
    const { data } = await apiClient.get<PerformanceMetrics>("/api/analytics/performance");
    return data;
  },

  getExportUrl: (format: "csv" | "json", filters?: { risk_level?: string; category?: string; search?: string }) => {
    const params = new URLSearchParams({ format });
    if (filters?.risk_level) params.set("risk_level", filters.risk_level);
    if (filters?.category) params.set("category", filters.category);
    if (filters?.search) params.set("search", filters.search);
    return `${API_BASE_URL}/api/audits/export?${params.toString()}`;
  },
};
