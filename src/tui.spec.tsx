import type { Context } from "@opencode/plugin/tui";
import { describe, expect, it, vi } from "vitest";

import plugin from "./tui.jsx";

vi.mock("solid-js", async () => {
  // @ts-expect-error Solid does not publish declarations for this runtime entry.
  return import("solid-js/dist/solid.js");
});

describe("tui plugin", () => {
  it("mounts the tab strip above the session composer", () => {
    const slot = vi.fn(
      (_claim: { readonly append: string }) => () => undefined,
    );
    const context = { ui: { slot } } as unknown as Context;

    plugin.setup(context);

    expect(slot).toHaveBeenCalledOnce();
    expect(slot.mock.calls[0]?.[0]).toMatchObject({
      append: "session.composer.top",
    });
  });
});
