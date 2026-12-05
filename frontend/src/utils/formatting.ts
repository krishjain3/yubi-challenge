import type { RiskLevel, SeverityLevel } from "../types/voiceguard";

export function riskBadgeClass(level: RiskLevel | SeverityLevel): string {
  switch (level) {
    case "CRITICAL":
      return "bg-rose-500/15 text-rose-400 border-rose-500/30";
    case "HIGH":
      return "bg-orange-500/15 text-orange-400 border-orange-500/30";
    case "MEDIUM":
      return "bg-amber-500/15 text-amber-400 border-amber-500/30";
    case "LOW":
      return "bg-emerald-500/10 text-emerald-300 border-emerald-500/25";
    case "SAFE":
    default:
      return "bg-emerald-500/15 text-emerald-400 border-emerald-500/30";
  }
}

export function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function extractErrorMessage(err: unknown, fallback = "An unexpected error occurred"): string {
  if (typeof err === "object" && err !== null) {
    const maybeAxios = err as { response?: { data?: { detail?: string } }; message?: string };
    if (maybeAxios.response?.data?.detail) {
      return maybeAxios.response.data.detail;
    }
    if (maybeAxios.message) {
      return maybeAxios.message;
    }
  }
  return fallback;
}
