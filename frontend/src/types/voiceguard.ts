export type RiskLevel = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "SAFE";
export type AuditStatus = "compliant" | "violation_detected" | "invalid_input" | "pending" | "failed";
export type ProcessingStatus = "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
export type SeverityLevel = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

export interface ConversationTurn {
  turn_index: number;
  speaker: "customer" | "agent";
  message: string;
  timestamp?: string | null;
}

export interface ViolationDetail {
  category: string;
  severity: SeverityLevel;
  source: "deterministic_rule" | "ai_model" | "hybrid";
  rule_id?: string | null;
  turn_index?: number | null;
  message: string;
  evidence: string;
  explanation: string;
  suggested_correction: string;
}

export interface RuleFinding {
  rule_id: string;
  rule_name: string;
  category: string;
  severity: SeverityLevel;
  is_critical: boolean;
  turn_index: number;
  evidence: string;
  explanation: string;
  suggested_correction: string;
}

export interface AIFindingItem {
  category: string;
  severity: SeverityLevel;
  turn_index?: number | null;
  message: string;
  evidence: string;
  explanation: string;
  suggested_correction: string;
}

export interface AIAnalysisResult {
  analysis_method: string;
  model_name: string;
  is_safe: boolean;
  confidence: number;
  findings: AIFindingItem[];
  summary: string;
  fallback_reason?: string | null;
}

export interface AuditReport {
  conversation_id: string;
  agent_id: string;
  session_id: string;
  timestamp: string;
  processing_status: ProcessingStatus;
  job_id?: string | null;
  retry_count?: number;
  error_message?: string | null;
  status: AuditStatus;
  risk_level: RiskLevel;
  risk_score: number;
  violation_count: number;
  violations: ViolationDetail[];
  rule_findings: RuleFinding[];
  ai_findings: AIAnalysisResult;
  transcript: ConversationTurn[];
  analysis_method: string;
  model_name: string;
  confidence: number;
  processing_duration_ms: number;
  metadata: Record<string, unknown>;
  duplicate: boolean;
  created_at: string;
}

export interface PaginatedAuditsResponse {
  items: AuditReport[];
  total: number;
  page: number;
  page_size: number;
}

export interface BatchProcessResponse {
  total_received: number;
  processed_count: number;
  duplicate_count: number;
  failed_count: number;
  results: AuditReport[];
  errors: Array<{ index: number; conversation_id?: string | null; error: string }>;
}

export interface PolicyRule {
  rule_id: string;
  name: string;
  description: string;
  category: string;
  severity: SeverityLevel;
  is_critical: boolean;
  enabled: boolean;
  patterns: string[];
  suggested_correction: string;
  updated_at: string;
}

export interface QueueStatusSummary {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  total: number;
}

export interface AsyncBatchResponse {
  total_received: number;
  queued_count: number;
  duplicate_count: number;
  failed_count: number;
  jobs: Array<{
    conversation_id: string;
    job_id?: string | null;
    processing_status: ProcessingStatus;
    duplicate: boolean;
  }>;
  errors: Array<{ index: number; conversation_id?: string | null; error: string }>;
}

export interface OverviewAnalytics {
  total_conversations: number;
  total_violations: number;
  critical_alerts: number;
  high_risk_count: number;
  compliance_rate: number;
  average_risk_score: number;
  queue_status?: QueueStatusSummary;
  risk_distribution: Array<{ name: RiskLevel; count: number }>;
  category_distribution: Array<{ category: string; count: number }>;
  trend_series: Array<{ date: string; total: number; violations: number; compliant: number }>;
  recent_audits: Array<{
    conversation_id: string;
    agent_id: string;
    risk_level: RiskLevel;
    risk_score: number;
    status: AuditStatus;
    violation_count: number;
    created_at: string;
  }>;
  high_risk_conversations: Array<{
    conversation_id: string;
    agent_id: string;
    risk_level: RiskLevel;
    risk_score: number;
    violation_count: number;
    top_violation: string;
    created_at: string;
  }>;
}

export interface AgentStats {
  agent_id: string;
  total_conversations: number;
  compliant_conversations: number;
  compliance_rate: number;
  total_violations: number;
  critical_count: number;
  high_count: number;
  average_risk_score: number;
}

export interface BenchmarkRun {
  run_id: string;
  dataset_size: number;
  total_time_ms: number;
  throughput_rps: number;
  avg_latency_ms: number;
  p50_latency_ms: number;
  p95_latency_ms: number;
  p99_latency_ms: number;
  failure_rate: number;
  hardware_info: Record<string, unknown>;
  created_at: string;
}

export interface PerformanceMetrics {
  sample_count: number;
  avg_latency_ms: number;
  p50_latency_ms: number;
  p95_latency_ms: number;
  p99_latency_ms: number;
  observed_single_worker_rps: number;
  daily_target_calls: number;
  daily_target_avg_rps: number;
  benchmark_runs: BenchmarkRun[];
}

export interface HealthStatus {
  status: string;
  service: string;
  version: string;
  database: string;
  ai_provider: string;
  llm_model: string;
}
