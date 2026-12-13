import type { Context, Theme } from "@opencode/plugin/tui";
import { RGBA } from "@opentui/core";

const color = RGBA.fromInts(0, 0, 0, 255);

export const fakeTheme: Theme = {
  background: { base: color, raised: { base: color } },
  text: {
    base: color,
    muted: color,
    feedback: { warning: { base: color } },
  },
  border: { base: color },
  hue: { accent: {} },
};

export function createStorage(entries: Record<string, unknown> = {}) {
  const value = { entries: { ...entries } };
  const store = (() => [
    value,
    async (mutation: (draft: typeof value) => void) => {
      mutation(value);
    },
  ]) as unknown as Context["storage"]["store"];

  return { value, store };
}
