import type { Theme } from "@opencode/plugin/tui";
import type { RGBA } from "@opentui/core";

export type TabColors = {
  background: RGBA;
  backgroundElement: RGBA;
  primary: RGBA;
  textMuted: RGBA;
  borderSubtle: RGBA;
  warning: RGBA;
  accent: RGBA;
};

// Maps the nested v2 theme tokens onto the flat colors the tab strip uses.
export function tabColors(theme: Theme): TabColors {
  return {
    background: theme.background.base,
    backgroundElement: theme.background.raised.base,
    primary: theme.text.base,
    textMuted: theme.text.muted,
    borderSubtle: theme.border.base,
    warning: theme.text.feedback.warning.base,
    accent: theme.hue.accent[500] ?? theme.text.base,
  };
}
