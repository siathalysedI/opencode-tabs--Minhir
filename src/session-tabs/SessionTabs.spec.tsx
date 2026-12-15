import type { Context } from "@opencode/plugin/tui";
import { MouseButtons } from "@opentui/core/testing";
import { testRender } from "@opentui/solid";
import { createRoot, onCleanup } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { TabItem } from "../components/TabItem.jsx";
import {
  persistedTabs,
  tabStorageKey,
  terminalInstanceID,
} from "../persistence.js";
import { tabColors } from "../tabColors.js";
import type { Tab } from "../tabs.js";
import { createStorage, fakeTheme } from "../test/fakePlugin.js";
import { SessionTabs } from "./SessionTabs.jsx";
import { createSessionTabsController } from "./sessionTabsController.js";

vi.mock("solid-js", async () => {
  // @ts-expect-error Solid does not publish declarations for this runtime entry.
  return import("solid-js/dist/solid.js");
});

function createApi({
  tabs = [],
  options = {},
  projectList = () => [{ id: "project-one", canonical: "/work/project" }],
  projectSync = vi.fn(async () => undefined),
  layer = vi.fn(),
  session = {},
}: {
  tabs?: Tab[];
  options?: Record<string, unknown>;
  projectList?: () => Array<{ id: string; canonical: string }>;
  projectSync?: ReturnType<typeof vi.fn>;
  layer?: ReturnType<typeof vi.fn>;
  session?: {
    status?: Context["data"]["session"]["status"];
    permission?: Context["data"]["session"]["permission"];
    form?: Context["data"]["session"]["form"];
  };
} = {}) {
  const key = tabStorageKey(
    { projectID: "project-one", path: "" },
    terminalInstanceID(),
  );
  const storage = createStorage({ [key]: persistedTabs(tabs) });
  const sessions = new Map(
    tabs.map((tab) => [tab.sessionID, { id: tab.sessionID, title: tab.title }]),
  );
  const api = {
    options,
    location: { directory: "/work/project" },
    theme: fakeTheme,
    data: {
      on: () => () => undefined,
      session: {
        list: () => [...sessions.values()],
        get: (sessionID: string) => sessions.get(sessionID),
        sync: async () => undefined,
        status: () => "idle" as const,
        permission: { list: () => [] },
        form: { list: () => [] },
        ...session,
      },
      project: {
        list: projectList,
        sync: projectSync,
      },
      location: { default: () => ({ directory: "/work/project" }) },
    },
    storage: { store: storage.store },
    keymap: { layer },
    ui: {
      router: {
        current: () => ({ type: "home" as const }),
        navigate: vi.fn(),
        register: () => () => undefined,
      },
      slot: () => () => undefined,
    },
  } as unknown as Context;

  return api;
}

const tab = (sessionID: string, title: string): Tab => ({
  sessionID,
  title,
  lastActiveTs: 1,
});

async function renderSessionTabs(
  api: Context,
  options: { width: number; height: number },
) {
  const setup = await testRender(() => {
    let disposeController = () => {};
    const controller = createRoot((dispose) => {
      disposeController = dispose;
      return createSessionTabsController(api);
    });
    onCleanup(() => disposeController());
    return <SessionTabs api={api} controller={controller} />;
  }, options);

  return setup;
}

describe("SessionTabs rendering", () => {
  it("does not register a keymap layer: the plugin setup owns it", async () => {
    const layer = vi.fn();
    const api = createApi({ layer });
    const setup = await renderSessionTabs(api, { width: 40, height: 4 });

    try {
      await setup.renderOnce();
      expect(layer).not.toHaveBeenCalled();
    } finally {
      setup.renderer.destroy();
    }
  });

  it("renders the bar and new-tab button with no tabs and no size event", async () => {
    const api = createApi();
    const setup = await renderSessionTabs(api, {
      width: 40,
      height: 4,
    });

    try {
      const frame = await setup.waitForFrame((value) => value.includes("+"));
      expect(frame).toContain("+");
      expect(setup.renderer.root.getChildrenCount()).toBe(1);
    } finally {
      setup.renderer.destroy();
    }
  });

  it("renders nothing when tabBar is hide", async () => {
    const api = createApi({ options: { tabBar: "hide" } });
    const setup = await renderSessionTabs(api, {
      width: 40,
      height: 4,
    });

    try {
      await setup.renderOnce();
      expect(setup.renderer.root.getChildrenCount()).toBe(0);
    } finally {
      setup.renderer.destroy();
    }
  });

  it("keeps the strip when session metadata APIs are missing", async () => {
    const api = createApi({
      tabs: [tab("one", "One")],
      session: { status: undefined, permission: undefined, form: undefined },
    });
    const setup = await renderSessionTabs(api, {
      width: 40,
      height: 4,
    });

    try {
      const frame = await setup.waitForFrame((value) => value.includes("One"));
      expect(frame).toContain("One");
      expect(frame).toContain("+");
    } finally {
      setup.renderer.destroy();
    }
  });

  it("keeps the strip when session metadata throws", async () => {
    const api = createApi({
      tabs: [tab("one", "One")],
      session: {
        status: () => {
          throw new Error("status unavailable");
        },
        permission: {
          list: () => {
            throw new Error("permission unavailable");
          },
        },
        form: {
          list: () => {
            throw new Error("form unavailable");
          },
        },
      },
    });
    const setup = await renderSessionTabs(api, {
      width: 40,
      height: 4,
    });

    try {
      const frame = await setup.waitForFrame((value) => value.includes("One"));
      expect(frame).toContain("One");
      expect(frame).toContain("+");
    } finally {
      setup.renderer.destroy();
    }
  });

  it("mounts a concrete root before persistence is available", async () => {
    const api = createApi({
      projectList: () => [],
      projectSync: vi.fn(() => new Promise<never>(() => undefined)),
    });
    const setup = await renderSessionTabs(api, {
      width: 40,
      height: 4,
    });

    try {
      await setup.renderOnce();
      expect(setup.renderer.root.getChildrenCount()).toBe(1);
      expect(
        setup.renderer.root.getChildren()[0]?.height,
      ).toBeGreaterThanOrEqual(1);
    } finally {
      setup.renderer.destroy();
    }
  });

  it("reflows restored tabs through the real layout after resize", async () => {
    const api = createApi({
      tabs: [tab("one", "One"), tab("two", "Two"), tab("three", "Three")],
    });
    const setup = await renderSessionTabs(api, {
      width: 66,
      height: 6,
    });

    try {
      const wideFrame = await setup.waitForFrame(
        (frame) =>
          ["One", "Two", "Three"].every((title) => frame.includes(title)) &&
          tabLines(frame).length === 1,
      );
      expect(tabLines(wideFrame)).toHaveLength(1);

      setup.resize(40, 6);
      const narrowFrame = await setup.waitForFrame((frame) => {
        const lines = tabLines(frame);
        return lines.length === 2 && lines[1]?.includes("Three") === true;
      });
      expect(tabLines(narrowFrame)[0]).toContain("One");
      expect(tabLines(narrowFrame)[0]).toContain("Two");
      expect(tabLines(narrowFrame)[1]).toContain("Three");
      expect(tabLines(narrowFrame)[1]).toContain("+");
    } finally {
      setup.renderer.destroy();
    }
  });
});

describe("TabItem interaction", () => {
  it("keeps selection and close as distinct mouse targets", async () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    const setup = await testRender(
      () => (
        <TabItem
          tab={tab("one", "One")}
          session={undefined}
          width={14}
          active={true}
          colors={tabColors(fakeTheme)}
          onSelect={onSelect}
          onClose={onClose}
        />
      ),
      { width: 20, height: 3 },
    );

    try {
      const frame = await setup.waitForFrame((value) => value.includes("×"));
      const firstLine = frame.split("\n")[0] ?? "";
      const closeX = firstLine.indexOf("×");

      expect(closeX).toBeGreaterThan(1);

      await setup.mockMouse.click(1, 0, MouseButtons.LEFT);
      expect(onSelect).toHaveBeenCalledOnce();
      expect(onClose).not.toHaveBeenCalled();

      await setup.mockMouse.click(closeX, 0, MouseButtons.LEFT);
      expect(onClose).toHaveBeenCalledOnce();
      expect(onSelect).toHaveBeenCalledOnce();

      await setup.mockMouse.click(1, 0, MouseButtons.MIDDLE);
      await setup.mockMouse.click(closeX, 0, MouseButtons.MIDDLE);
      expect(onClose).toHaveBeenCalledTimes(3);
      expect(onSelect).toHaveBeenCalledOnce();

      await setup.mockMouse.click(1, 0, MouseButtons.RIGHT);
      await setup.mockMouse.click(closeX, 0, MouseButtons.RIGHT);
      expect(onSelect).toHaveBeenCalledOnce();
      expect(onClose).toHaveBeenCalledTimes(3);
    } finally {
      setup.renderer.destroy();
    }
  });
});

function tabLines(frame: string): string[] {
  return frame
    .split("\n")
    .filter((line) =>
      ["One", "Two", "Three", "Four"].some((title) => line.includes(title)),
    );
}
