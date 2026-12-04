import type { RiskLevel, SeverityLevel } from "../types/voiceguard";
import { riskBadgeClass } from "../utils/formatting";

interface RiskBadgeProps {
  level: RiskLevel | SeverityLevel;
}

export function RiskBadge({ level }: RiskBadgeProps) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border tracking-wide ${riskBadgeClass(
        level
      )}`}
    >
      {level}
    </span>
  );
}
