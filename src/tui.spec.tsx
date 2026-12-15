import type { Context } from "@opencode/plugin/tui";
import { describe, expect, it, vi } from "vitest";

import { createStorage } from "./test/fakePlugin.js";
import plugin from "./tui.jsx";

vi.mock("solid-js", async () => {
  // @ts-expect-error Solid does not publish declarations for this runtime entry.
  return import("solid-js/dist/solid.js");
});

const { renderedStrips } = vi.hoisted(() => ({
  renderedStrips: [] as Array<{ controller: unknown }>,
}));

vi.mock("./session-tabs/SessionTabs.jsx", () => ({
  SessionTabs: (props: { controller: unknown }) => {
    renderedStrips.push(props);
    return null;
  },
}));

function createContext() {
  const storage = createStorage();
  const store = vi.spyOn(storage, "store");
  const layer = vi.fn();
  const disposeSlot = vi.fn();
  let renderStrip: (() => unknown) | undefined;
  const slot = vi.fn((claim: { append: string; render: () => unknown }) => {
    renderStrip = claim.render;
    return disposeSlot;
  });
  const context = {
    options: {},
    location: { directory: "/work/project" },
    theme: {},
    data: {
      on: () => () => undefined,
      session: {
        list: () => [],
        get: () => undefined,
        sync: async () => undefined,
        status: () => "idle" as const,
        permission: { list: () => [] },
        form: { list: () => [] },
      },
      project: {
        list: () => [{ id: "project-one", canonical: "/work/project" }],
        sync: async () => undefined,
      },
      location: { default: () => ({ directory: "/work/project" }) },
    },
    storage: { store: storage.store },
    keymap: { layer },
    ui: {
      router: {
        current: () => ({ type: "home" as const }),
        navigate: () => undefined,
        register: () => () => undefined,
      },
      slot,
    },
  } as unknown as Context;

  return {
    context,
    layer,
    slot,
    disposeSlot,
    store,
    render: () => renderStrip?.(),
  };
}

describe("tui plugin", () => {
  it("mounts the tab strip above the session composer", () => {
    const { context, slot } = createContext();

    plugin.setup(context);

    expect(slot).toHaveBeenCalledOnce();
    expect(slot.mock.calls[0]?.[0]).toMatchObject({
      append: "session.composer.top",
    });
  });

  it("creates one controller and keymap per plugin across slot remounts", () => {
    renderedStrips.length = 0;
    const { context, layer, store, render, disposeSlot } = createContext();

    const cleanup = plugin.setup(context);

    expect(layer).toHaveBeenCalledOnce();
    expect(store).toHaveBeenCalledOnce();

    render();
    render();

    expect(renderedStrips).toHaveLength(2);
    expect(renderedStrips[0]?.controller).toBe(renderedStrips[1]?.controller);
    expect(layer).toHaveBeenCalledOnce();
    expect(store).toHaveBeenCalledOnce();

    if (typeof cleanup === "function") cleanup();
    expect(disposeSlot).toHaveBeenCalledOnce();
  });
});
