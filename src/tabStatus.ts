export type TabStatus = "permission" | "question" | "busy";
export type TabStatusColor = "warning" | "accent" | "textMuted";

type SessionStatus = "idle" | "running";

export const BUSY_SPINNER_FRAMES = [
  "⠋",
  "⠙",
  "⠹",
  "⠸",
  "⠼",
  "⠴",
  "⠦",
  "⠧",
  "⠇",
  "⠏",
] as const;

const STATUS_COLORS = {
  permission: "warning",
  question: "accent",
  busy: "textMuted",
} as const;

export function resolveTabStatus({
  status,
  permissionCount,
  questionCount,
}: {
  status: SessionStatus;
  permissionCount: number;
  questionCount: number;
}): TabStatus | undefined {
  if (permissionCount > 0) return "permission";
  if (questionCount > 0) return "question";
  if (status === "running") return "busy";
}

export function tabStatusGlyph(status: TabStatus, frame = 0): string {
  if (status === "permission") return "!";
  if (status === "question") return "?";

  return (
    BUSY_SPINNER_FRAMES[frame % BUSY_SPINNER_FRAMES.length] ??
    BUSY_SPINNER_FRAMES[0]
  );
}

export function tabStatusColor(status: TabStatus): TabStatusColor {
  return STATUS_COLORS[status];
}
