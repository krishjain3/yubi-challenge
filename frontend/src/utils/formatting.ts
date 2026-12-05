import type { RiskLevel, SeverityLevel } from "../types/voiceguard";

export function riskBadgeClass(level: RiskLevel | SeverityLevel): string {
  switch (level) {
    case "CRITICAL":
      return "bg-rose-50 text-rose-700 border-rose-200";
    case "HIGH":
      return "bg-orange-50 text-orange-700 border-orange-200";
    case "MEDIUM":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "LOW":
      return "bg-sky-50 text-sky-700 border-sky-200";
    case "SAFE":
    default:
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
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
