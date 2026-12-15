import type { Context, Route } from "@opencode/plugin/tui";
import { createRoot, createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";

import {
  MAX_RESTORED_TABS,
  parsePersistedTabs,
  persistedTabs,
  tabStorageKey,
  terminalInstanceID,
} from "../persistence.js";
import { MAX_TABS } from "../tabs.js";
import { createStorage } from "../test/fakePlugin.js";
import { createSessionTabsController } from "./sessionTabsController.js";

vi.mock("solid-js", async () => {
  // @ts-expect-error Solid does not publish declarations for this runtime entry.
  return import("solid-js/dist/solid.js");
});

type LocalSession = { id: string; title: string; parentID?: string };

function createApi({
  routeSessionID,
  localSessions = {},
  storage = createStorage(),
  projectList = () => [{ id: "project-one", canonical: "/work/project" }],
  projectSync = vi.fn(async () => undefined),
  sessionSync = vi.fn(async () => undefined),
  invalidate,
  root,
  family,
  local,
  permission,
}: {
  routeSessionID?: string;
  localSessions?: Record<string, LocalSession>;
  storage?: ReturnType<typeof createStorage>;
  projectList?: () => Array<{ id: string; canonical: string }>;
  projectSync?: ReturnType<typeof vi.fn>;
  sessionSync?: (sessionID: string) => unknown;
  invalidate?: (sessionID: string) => void;
  root?: (sessionID: string) => string;
  family?: (sessionID: string) => string[];
  local?: Context["local"];
  permission?: Context["data"]["session"]["permission"];
}) {
  const navigate = vi.fn();
  const listeners = new Map<
    string,
    Set<(event: { data: { sessionID: string } }) => void>
  >();
  const unsubscribeFromSessionDeleted = vi.fn();
  const on = (
    type: string,
    listener: (event: { data: { sessionID: string } }) => void,
  ) => {
    let eventListeners = listeners.get(type);
    if (!eventListeners) {
      eventListeners = new Set();
      listeners.set(type, eventListeners);
    }
    eventListeners.add(listener);
    const removeListener = () => {
      listeners.get(type)?.delete(listener);
    };
    if (type === "session.deleted") {
      unsubscribeFromSessionDeleted.mockImplementation(removeListener);
      return unsubscribeFromSessionDeleted;
    }
    return vi.fn(removeListener);
  };
  const emit = (type: string, sessionID: string) => {
    for (const listener of listeners.get(type) ?? []) {
      listener({ data: { sessionID } });
    }
  };
  const initialRoute: Route = routeSessionID
    ? { type: "session", sessionID: routeSessionID }
    : { type: "home" };
  const [route, setRoute] = createSignal<Route>(initialRoute);
  const api = {
    options: {},
    local,
    location: { directory: "/work/project" },
    theme: {},
    data: {
      on,
      session: {
        list: () => Object.values(localSessions),
        get: (sessionID: string) => localSessions[sessionID],
        sync: async (sessionID: string) => {
          const session = await sessionSync(sessionID);
          if (session) localSessions[sessionID] = session as LocalSession;
        },
        invalidate,
        root,
        family,
        status: () => "idle" as const,
        permission: permission ?? { list: () => [] },
        form: { list: () => [] },
      },
      project: { list: projectList, sync: projectSync },
      location: { default: () => ({ directory: "/work/project" }) },
    },
    storage: { store: storage.store },
    keymap: { layer: () => undefined },
    ui: {
      router: {
        current: () => route(),
        navigate,
        register: () => () => undefined,
      },
      slot: () => () => undefined,
    },
  } as unknown as Context;

  return {
    api,
    navigate,
    unsubscribeFromSessionDeleted,
    hasListener: (type: string) => (listeners.get(type)?.size ?? 0) > 0,
    emitUpdate: (type: string, sessionID: string) => emit(type, sessionID),
    emitDeleted: (sessionID: string) => emit("session.deleted", sessionID),
    setRouteSessionID: (sessionID?: string) =>
      setRoute(sessionID ? { type: "session", sessionID } : { type: "home" }),
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

describe("session tabs controller", () => {
  it("selects an edge tab when no tab is active", async () => {
    const key = tabStorageKey(
      { projectID: "project-one", path: "" },
      terminalInstanceID(),
    );
    const storage = createStorage({
      [key]: persistedTabs([
        { sessionID: "one", title: "One", lastActiveTs: 1 },
        { sessionID: "two", title: "Two", lastActiveTs: 2 },
        { sessionID: "three", title: "Three", lastActiveTs: 3 },
      ]),
    });
    const { api, navigate } = createApi({
      localSessions: {
        one: { id: "one", title: "One" },
        two: { id: "two", title: "Two" },
        three: { id: "three", title: "Three" },
      },
      storage,
    });
    let controller!: ReturnType<typeof createSessionTabsController>;
    const dispose = createRoot((dispose) => {
      controller = createSessionTabsController(api);
      return dispose;
    });

    try {
      await vi.waitFor(() => {
        expect(controller.activeRootID()).toBeUndefined();
        expect(controller.tabs().map((item) => item.sessionID)).toEqual([
          "one",
          "two",
          "three",
        ]);
      });

      expect(controller.next()).toBe(true);
      expect(navigate).toHaveBeenLastCalledWith({
        type: "session",
        sessionID: "one",
      });

      expect(controller.previous()).toBe(true);
      expect(navigate).toHaveBeenLastCalledWith({
        type: "session",
        sessionID: "three",
      });
    } finally {
      dispose();
    }
  });

  it("wraps next navigation from the last tab to the first", async () => {
    const key = tabStorageKey(
      { projectID: "project-one", path: "" },
      terminalInstanceID(),
    );
    const storage = createStorage({
      [key]: persistedTabs([
        { sessionID: "one", title: "One", lastActiveTs: 1 },
        { sessionID: "two", title: "Two", lastActiveTs: 2 },
        { sessionID: "three", title: "Three", lastActiveTs: 3 },
      ]),
    });
    const { api, navigate } = createApi({
      routeSessionID: "three",
      localSessions: {
        one: { id: "one", title: "One" },
        two: { id: "two", title: "Two" },
        three: { id: "three", title: "Three" },
      },
      storage,
    });
    let controller!: ReturnType<typeof createSessionTabsController>;
    const dispose = createRoot((dispose) => {
      controller = createSessionTabsController(api);
      return dispose;
    });

    try {
      await vi.waitFor(() => {
        expect(controller.activeRootID()).toBe("three");
        expect(controller.tabs().map((item) => item.sessionID)).toEqual([
          "one",
          "two",
          "three",
        ]);
      });

      expect(controller.next()).toBe(true);
      expect(navigate).toHaveBeenCalledWith({
        type: "session",
        sessionID: "one",
      });
    } finally {
      dispose();
    }
  });

  it("wraps previous navigation from the first tab to the last", async () => {
    const key = tabStorageKey(
      { projectID: "project-one", path: "" },
      terminalInstanceID(),
    );
    const storage = createStorage({
      [key]: persistedTabs([
        { sessionID: "one", title: "One", lastActiveTs: 1 },
        { sessionID: "two", title: "Two", lastActiveTs: 2 },
        { sessionID: "three", title: "Three", lastActiveTs: 3 },
      ]),
    });
    const { api, navigate } = createApi({
      routeSessionID: "one",
      localSessions: {
        one: { id: "one", title: "One" },
        two: { id: "two", title: "Two" },
        three: { id: "three", title: "Three" },
      },
      storage,
    });
    let controller!: ReturnType<typeof createSessionTabsController>;
    const dispose = createRoot((dispose) => {
      controller = createSessionTabsController(api);
      return dispose;
    });

    try {
      await vi.waitFor(() => {
        expect(controller.activeRootID()).toBe("one");
        expect(controller.tabs().map((item) => item.sessionID)).toEqual([
          "one",
          "two",
          "three",
        ]);
      });

      expect(controller.previous()).toBe(true);
      expect(navigate).toHaveBeenCalledWith({
        type: "session",
        sessionID: "three",
      });
    } finally {
      dispose();
    }
  });

  it("rejects navigation with one tab and closes the active visual tab", async () => {
    const key = tabStorageKey(
      { projectID: "project-one", path: "" },
      terminalInstanceID(),
    );
    const storage = createStorage({
      [key]: persistedTabs([
        { sessionID: "one", title: "One", lastActiveTs: 1 },
      ]),
    });
    const { api, navigate } = createApi({
      routeSessionID: "one",
      localSessions: { one: { id: "one", title: "One" } },
      storage,
    });
    let controller!: ReturnType<typeof createSessionTabsController>;
    const dispose = createRoot((dispose) => {
      controller = createSessionTabsController(api);
      return dispose;
    });

    try {
      await vi.waitFor(() => {
        expect(controller.activeRootID()).toBe("one");
        expect(controller.tabs()).toHaveLength(1);
      });

      expect(controller.next()).toBe(false);
      expect(controller.previous()).toBe(false);
      expect(navigate).not.toHaveBeenCalled();

      expect(controller.closeActive()).toBe(true);
      expect(controller.tabs()).toEqual([]);
      expect(navigate).toHaveBeenCalledWith({ type: "home" });
    } finally {
      dispose();
    }
  });

  it("maps a child route to one active root tab", async () => {
    const sessionSync = vi.fn();
    const { api } = createApi({
      routeSessionID: "child",
      localSessions: {
        child: { id: "child", title: "Child", parentID: "root" },
        root: { id: "root", title: "Root" },
      },
      sessionSync,
    });
    let controller!: ReturnType<typeof createSessionTabsController>;
    const dispose = createRoot((dispose) => {
      controller = createSessionTabsController(api);
      return dispose;
    });

    try {
      await vi.waitFor(() => {
        expect(controller.tabs()).toEqual([
          expect.objectContaining({ sessionID: "root", title: "Root" }),
        ]);
        expect(controller.activeRootID()).toBe("root");
      });
      expect(sessionSync).toHaveBeenCalledWith("child");
      expect(sessionSync).toHaveBeenCalledWith("root");
    } finally {
      dispose();
    }
  });

  it("ignores a root resolved for a previous route", async () => {
    const childALookup = deferred<LocalSession | undefined>();
    const childBLookup = deferred<LocalSession | undefined>();
    const sessionSync = vi.fn((sessionID: string) => {
      if (sessionID === "child-a") return childALookup.promise;
      if (sessionID === "child-b") return childBLookup.promise;
      return undefined;
    });
    const { api, setRouteSessionID } = createApi({
      routeSessionID: "child-a",
      localSessions: {
        "root-a": { id: "root-a", title: "Root A" },
        "root-b": { id: "root-b", title: "Root B" },
      },
      sessionSync,
    });
    let controller!: ReturnType<typeof createSessionTabsController>;
    const dispose = createRoot((dispose) => {
      controller = createSessionTabsController(api);
      return dispose;
    });

    try {
      await vi.waitFor(() =>
        expect(sessionSync).toHaveBeenCalledWith("child-a"),
      );
      setRouteSessionID("child-b");
      await vi.waitFor(() =>
        expect(sessionSync).toHaveBeenCalledWith("child-b"),
      );

      childBLookup.resolve({
        id: "child-b",
        title: "Child B",
        parentID: "root-b",
      });
      await vi.waitFor(() => expect(controller.activeRootID()).toBe("root-b"));

      childALookup.resolve({
        id: "child-a",
        title: "Child A",
        parentID: "root-a",
      });
      await childALookup.promise;
      await Promise.resolve();

      expect(controller.tabs().map((tab) => tab.sessionID)).toEqual(["root-b"]);
      expect(controller.activeRootID()).toBe("root-b");
    } finally {
      dispose();
    }
  });

  it("unsubscribes and ignores root resolution after disposal", async () => {
    const childLookup = deferred<LocalSession | undefined>();
    const sessionSync = vi.fn(() => childLookup.promise);
    const { api, unsubscribeFromSessionDeleted } = createApi({
      routeSessionID: "child",
      localSessions: { root: { id: "root", title: "Root" } },
      sessionSync,
    });
    let controller!: ReturnType<typeof createSessionTabsController>;
    const dispose = createRoot((dispose) => {
      controller = createSessionTabsController(api);
      return dispose;
    });
    let disposed = false;

    try {
      await vi.waitFor(() => expect(sessionSync).toHaveBeenCalledOnce());
      dispose();
      disposed = true;
      expect(unsubscribeFromSessionDeleted).toHaveBeenCalledOnce();

      childLookup.resolve({
        id: "child",
        title: "Child",
        parentID: "root",
      });
      await childLookup.promise;
      await Promise.resolve();

      expect(controller.tabs()).toEqual([]);
      expect(controller.activeRootID()).toBeUndefined();
    } finally {
      if (!disposed) dispose();
    }
  });

  it("tracks the current route when persistence initialization fails", async () => {
    const { api } = createApi({
      routeSessionID: "root",
      localSessions: { root: { id: "root", title: "Root" } },
      projectList: () => [],
      projectSync: vi.fn(async () => {
        throw new Error("offline");
      }),
    });
    let controller!: ReturnType<typeof createSessionTabsController>;
    const dispose = createRoot((dispose) => {
      controller = createSessionTabsController(api);
      return dispose;
    });

    try {
      await vi.waitFor(() => {
        expect(controller.tabs()).toEqual([
          expect.objectContaining({ sessionID: "root", title: "Root" }),
        ]);
        expect(controller.activeRootID()).toBe("root");
      });
    } finally {
      dispose();
    }
  });

  it("resolves the root with the host root API for a child session", async () => {
    const invalidate = vi.fn();
    const sessionSync = vi.fn(async () => undefined);
    const root = vi.fn((sessionID: string) =>
      sessionID === "child" ? "root" : sessionID,
    );
    const { api } = createApi({
      routeSessionID: "child",
      localSessions: {
        child: { id: "child", title: "Child" },
        root: { id: "root", title: "Root" },
      },
      invalidate,
      root,
      sessionSync,
    });
    let controller!: ReturnType<typeof createSessionTabsController>;
    const dispose = createRoot((dispose) => {
      controller = createSessionTabsController(api);
      return dispose;
    });

    try {
      await vi.waitFor(() => {
        expect(controller.tabs()).toEqual([
          expect.objectContaining({ sessionID: "root", title: "Root" }),
        ]);
        expect(controller.activeRootID()).toBe("root");
      });
      expect(controller.tabs().some((tab) => tab.sessionID === "child")).toBe(
        false,
      );
      expect(invalidate).toHaveBeenCalledWith("child");
      expect(invalidate).toHaveBeenCalledWith("root");
      expect(sessionSync).toHaveBeenCalledWith("child");
      expect(sessionSync).toHaveBeenCalledWith("root");
    } finally {
      dispose();
    }
  });

  it("syncs cached root sessions even after persistence restores", async () => {
    const key = tabStorageKey(
      { projectID: "project-one", path: "" },
      terminalInstanceID(),
    );
    const storage = createStorage();
    const sessionSync = vi.fn(async (sessionID: string) =>
      sessionID === "child"
        ? { id: "child", title: "Child", parentID: "root" }
        : undefined,
    );
    const { api } = createApi({
      routeSessionID: "child",
      localSessions: { root: { id: "root", title: "Root" } },
      storage,
      sessionSync,
    });
    let controller!: ReturnType<typeof createSessionTabsController>;
    const dispose = createRoot((dispose) => {
      controller = createSessionTabsController(api);
      return dispose;
    });

    try {
      await vi.waitFor(() => expect(controller.activeRootID()).toBe("root"));
      expect(sessionSync).toHaveBeenCalledWith("child");
      expect(sessionSync).toHaveBeenCalledWith("root");

      await vi.waitFor(() =>
        expect(
          parsePersistedTabs(storage.value.entries[key]).map(
            (tab) => tab.sessionID,
          ),
        ).toEqual(["root"]),
      );

      expect(controller.activeRootID()).toBe("root");
    } finally {
      dispose();
    }
  });

  it("does not reopen a tab closed while its root is resolving", async () => {
    const key = tabStorageKey(
      { projectID: "project-one", path: "" },
      terminalInstanceID(),
    );
    const storage = createStorage({
      [key]: persistedTabs([
        { sessionID: "root", title: "Root", lastActiveTs: 1 },
        { sessionID: "other", title: "Other", lastActiveTs: 2 },
      ]),
    });
    const childLookup = deferred<LocalSession | undefined>();
    const sessionSync = vi.fn((sessionID: string) =>
      sessionID === "child" ? childLookup.promise : undefined,
    );
    const { api, navigate } = createApi({
      routeSessionID: "child",
      localSessions: {
        root: { id: "root", title: "Root" },
        other: { id: "other", title: "Other" },
      },
      storage,
      sessionSync,
    });
    let controller!: ReturnType<typeof createSessionTabsController>;
    const dispose = createRoot((dispose) => {
      controller = createSessionTabsController(api);
      return dispose;
    });

    try {
      await vi.waitFor(() =>
        expect(controller.tabs().map((tab) => tab.sessionID)).toEqual([
          "root",
          "other",
        ]),
      );
      controller.close("root");
      controller.close("other");
      childLookup.resolve({
        id: "child",
        title: "Child",
        parentID: "root",
      });

      await vi.waitFor(() =>
        expect(navigate).toHaveBeenCalledWith({ type: "home" }),
      );
      expect(controller.tabs()).toEqual([]);
      expect(navigate).not.toHaveBeenCalledWith({
        type: "session",
        sessionID: "other",
      });
      expect(sessionSync).toHaveBeenCalledWith("child");
    } finally {
      dispose();
    }
  });

  it("does not open a root deleted while route resolution is pending", async () => {
    const childLookup = deferred<LocalSession | undefined>();
    const rootRead = vi.fn();
    const sessionSync = vi.fn((sessionID: string) =>
      sessionID === "child" ? childLookup.promise : undefined,
    );
    const { api, emitDeleted } = createApi({
      routeSessionID: "child",
      localSessions: {
        root: {
          id: "root",
          get title() {
            rootRead();
            return "Root";
          },
        },
      },
      sessionSync,
    });
    let controller!: ReturnType<typeof createSessionTabsController>;
    const dispose = createRoot((dispose) => {
      controller = createSessionTabsController(api);
      return dispose;
    });

    try {
      await vi.waitFor(() => expect(sessionSync).toHaveBeenCalledOnce());
      emitDeleted("root");
      childLookup.resolve({
        id: "child",
        title: "Child",
        parentID: "root",
      });

      await vi.waitFor(() => expect(rootRead).toHaveBeenCalledOnce());
      await Promise.resolve();
      expect(controller.tabs()).toEqual([]);
      expect(controller.activeRootID()).toBeUndefined();
    } finally {
      dispose();
    }
  });

  it("does not restore a tab deleted while validation is pending", async () => {
    const key = tabStorageKey(
      { projectID: "project-one", path: "" },
      terminalInstanceID(),
    );
    const storage = createStorage({
      [key]: persistedTabs([
        { sessionID: "deleted", title: "Deleted", lastActiveTs: 1 },
      ]),
    });
    const validation = deferred<LocalSession | undefined>();
    const sessionSync = vi.fn(() => validation.promise);
    const { api, emitDeleted } = createApi({ storage, sessionSync });
    let controller!: ReturnType<typeof createSessionTabsController>;
    const dispose = createRoot((dispose) => {
      controller = createSessionTabsController(api);
      return dispose;
    });

    try {
      await vi.waitFor(() => expect(sessionSync).toHaveBeenCalledOnce());
      emitDeleted("deleted");
      validation.resolve({
        id: "deleted",
        title: "Deleted",
      });

      await vi.waitFor(() =>
        expect(parsePersistedTabs(storage.value.entries[key])).toEqual([]),
      );
      expect(controller.tabs()).toEqual([]);
    } finally {
      dispose();
    }
  });

  it("syncs a cached session when opening its route", async () => {
    const invalidate = vi.fn();
    const sessionSync = vi.fn(async () => undefined);
    const { api } = createApi({
      routeSessionID: "root",
      localSessions: { root: { id: "root", title: "Root" } },
      invalidate,
      sessionSync,
    });
    let controller!: ReturnType<typeof createSessionTabsController>;
    const dispose = createRoot((dispose) => {
      controller = createSessionTabsController(api);
      return dispose;
    });

    try {
      await vi.waitFor(() => expect(controller.activeRootID()).toBe("root"));
      expect(invalidate).toHaveBeenCalledWith("root");
      expect(sessionSync).toHaveBeenCalledWith("root");
    } finally {
      dispose();
    }
  });

  it("refreshes tracked tabs on update events and unsubscribes on cleanup", async () => {
    const invalidate = vi.fn();
    const sessionSync = vi.fn(
      async (_sessionID: string): Promise<LocalSession | undefined> =>
        undefined,
    );
    const { api, hasListener, emitUpdate, unsubscribeFromSessionDeleted } =
      createApi({
        routeSessionID: "root",
        localSessions: { root: { id: "root", title: "Root" } },
        invalidate,
        sessionSync,
      });
    let controller!: ReturnType<typeof createSessionTabsController>;
    const dispose = createRoot((dispose) => {
      controller = createSessionTabsController(api);
      return dispose;
    });
    let disposed = false;

    try {
      await vi.waitFor(() => expect(controller.activeRootID()).toBe("root"));
      expect(hasListener("session.updated")).toBe(true);
      expect(hasListener("session.renamed")).toBe(true);
      expect(hasListener("message.updated")).toBe(true);

      invalidate.mockClear();
      sessionSync.mockClear();
      sessionSync.mockResolvedValueOnce({ id: "root", title: "Renamed" });
      emitUpdate("session.updated", "root");

      await vi.waitFor(() =>
        expect(controller.tabs()).toEqual([
          expect.objectContaining({ sessionID: "root", title: "Renamed" }),
        ]),
      );
      expect(invalidate).toHaveBeenCalledWith("root");
      expect(sessionSync).toHaveBeenCalledWith("root");

      dispose();
      disposed = true;
      expect(hasListener("session.updated")).toBe(false);
      expect(hasListener("session.renamed")).toBe(false);
      expect(hasListener("message.updated")).toBe(false);
      expect(unsubscribeFromSessionDeleted).toHaveBeenCalledOnce();

      sessionSync.mockClear();
      emitUpdate("session.updated", "root");
      await Promise.resolve();
      expect(sessionSync).not.toHaveBeenCalled();
    } finally {
      if (!disposed) dispose();
    }
  });

  it("restores only the most recent tabs plus the opened one", async () => {
    const key = tabStorageKey(
      { projectID: "project-one", path: "" },
      terminalInstanceID(),
    );
    const restored = Array.from({ length: MAX_TABS }, (_, index) => {
      const id = `old-${index + 1}`;
      return { sessionID: id, title: id, lastActiveTs: index + 1 };
    });
    const storage = createStorage({ [key]: persistedTabs(restored) });
    const localSessions = Object.fromEntries([
      ...restored.map((item) => [
        item.sessionID,
        { id: item.sessionID, title: item.title },
      ]),
      ["new-session", { id: "new-session", title: "New" }],
    ]);
    const { api } = createApi({
      routeSessionID: "new-session",
      localSessions,
      storage,
    });
    let controller!: ReturnType<typeof createSessionTabsController>;
    const dispose = createRoot((dispose) => {
      controller = createSessionTabsController(api);
      return dispose;
    });

    try {
      await vi.waitFor(() => {
        expect(controller.tabs()).toHaveLength(MAX_RESTORED_TABS + 1);
        expect(controller.tabs().map((tab) => tab.sessionID)).toContain(
          "new-session",
        );
        expect(controller.tabs().map((tab) => tab.sessionID)).not.toContain(
          "old-1",
        );
      });
      expect(controller.activeRootID()).toBe("new-session");
      expect(controller.tabs().map((tab) => tab.sessionID)).toContain(
        `old-${MAX_TABS}`,
      );
    } finally {
      dispose();
    }
  });

  it("opens only the routed session when a new session opens", async () => {
    const { api, setRouteSessionID } = createApi({
      routeSessionID: "root-a",
      localSessions: {
        "root-a": { id: "root-a", title: "Root A" },
        "root-b": { id: "root-b", title: "Root B" },
        "root-c": { id: "root-c", title: "Root C" },
      },
    });
    let controller!: ReturnType<typeof createSessionTabsController>;
    const dispose = createRoot((dispose) => {
      controller = createSessionTabsController(api);
      return dispose;
    });

    try {
      await vi.waitFor(() => expect(controller.activeRootID()).toBe("root-a"));

      setRouteSessionID("root-b");
      await vi.waitFor(() => expect(controller.activeRootID()).toBe("root-b"));

      expect(controller.tabs().map((tab) => tab.sessionID)).toEqual([
        "root-a",
        "root-b",
      ]);
    } finally {
      dispose();
    }
  });

  it("does not open other sessions when switching tabs", async () => {
    const key = tabStorageKey(
      { projectID: "project-one", path: "" },
      terminalInstanceID(),
    );
    const storage = createStorage({
      [key]: persistedTabs([
        { sessionID: "one", title: "One", lastActiveTs: 1 },
        { sessionID: "two", title: "Two", lastActiveTs: 2 },
        { sessionID: "three", title: "Three", lastActiveTs: 3 },
      ]),
    });
    const { api, setRouteSessionID } = createApi({
      routeSessionID: "one",
      localSessions: {
        one: { id: "one", title: "One" },
        two: { id: "two", title: "Two" },
        three: { id: "three", title: "Three" },
      },
      storage,
    });
    let controller!: ReturnType<typeof createSessionTabsController>;
    const dispose = createRoot((dispose) => {
      controller = createSessionTabsController(api);
      return dispose;
    });

    try {
      await vi.waitFor(() => expect(controller.activeRootID()).toBe("one"));
      await vi.waitFor(() => expect(controller.tabs()).toHaveLength(3));

      setRouteSessionID("two");
      await vi.waitFor(() => expect(controller.activeRootID()).toBe("two"));
      setRouteSessionID("three");
      await vi.waitFor(() => expect(controller.activeRootID()).toBe("three"));

      expect(controller.tabs().map((tab) => tab.sessionID)).toEqual([
        "one",
        "two",
        "three",
      ]);
    } finally {
      dispose();
    }
  });

  it("does not restore closed tabs when a subagent view mounts again", async () => {
    const key = tabStorageKey(
      { projectID: "project-one", path: "" },
      terminalInstanceID(),
    );
    const storage = createStorage({
      [key]: persistedTabs([
        { sessionID: "root", title: "Root", lastActiveTs: 1 },
        { sessionID: "other", title: "Other", lastActiveTs: 2 },
      ]),
    });
    const { api } = createApi({
      routeSessionID: "child",
      localSessions: {
        child: { id: "child", title: "Child", parentID: "root" },
        root: { id: "root", title: "Root" },
        other: { id: "other", title: "Other" },
      },
      storage,
    });
    let first!: ReturnType<typeof createSessionTabsController>;
    const disposeFirst = createRoot((dispose) => {
      first = createSessionTabsController(api);
      return dispose;
    });

    await vi.waitFor(() =>
      expect(first.tabs().map((tab) => tab.sessionID)).toEqual([
        "root",
        "other",
      ]),
    );
    first.close("other");
    await Promise.resolve();
    disposeFirst();

    let second!: ReturnType<typeof createSessionTabsController>;
    const disposeSecond = createRoot((dispose) => {
      second = createSessionTabsController(api);
      return dispose;
    });

    try {
      await vi.waitFor(() => expect(second.activeRootID()).toBe("root"));
      await Promise.resolve();
      expect(second.tabs().map((tab) => tab.sessionID)).toEqual(["root"]);
    } finally {
      disposeSecond();
    }
  });

  it("auto-approves pending permissions of background tabs in autoaccept mode", async () => {
    const key = tabStorageKey(
      { projectID: "project-one", path: "" },
      terminalInstanceID(),
    );
    const storage = createStorage({
      [key]: persistedTabs([
        { sessionID: "background", title: "Background", lastActiveTs: 1 },
        { sessionID: "active", title: "Active", lastActiveTs: 2 },
      ]),
    });
    const reply = vi.fn(async () => undefined);
    const permissions: Record<
      string,
      Array<{ id: string; metadata?: { required?: boolean } }>
    > = {
      background: [
        { id: "req-background" },
        { id: "req-required", metadata: { required: true } },
      ],
      "background-child": [{ id: "req-child" }],
      active: [{ id: "req-active" }],
    };
    const { api } = createApi({
      routeSessionID: "active",
      localSessions: {
        background: { id: "background", title: "Background" },
        "background-child": {
          id: "background-child",
          title: "Background Child",
          parentID: "background",
        },
        active: { id: "active", title: "Active" },
        "active-child": {
          id: "active-child",
          title: "Active Child",
          parentID: "active",
        },
      },
      storage,
      family: (sessionID) =>
        sessionID === "background"
          ? ["background-child"]
          : sessionID === "active"
            ? ["active-child"]
            : [],
      local: { permission: { mode: "autoaccept" } },
      permission: {
        list: (sessionID) => permissions[sessionID] ?? [],
        reply,
      },
    });
    const dispose = createRoot((dispose) => {
      createSessionTabsController(api);
      return dispose;
    });

    try {
      await vi.waitFor(() => {
        expect(reply).toHaveBeenCalledTimes(2);
      });
      expect(reply).toHaveBeenCalledWith({
        sessionID: "background",
        requestID: "req-background",
        decision: "once",
      });
      expect(reply).toHaveBeenCalledWith({
        sessionID: "background-child",
        requestID: "req-child",
        decision: "once",
      });
      expect(reply).not.toHaveBeenCalledWith(
        expect.objectContaining({ requestID: "req-required" }),
      );
      expect(reply).not.toHaveBeenCalledWith(
        expect.objectContaining({ requestID: "req-active" }),
      );
    } finally {
      dispose();
    }
  });

  it("auto-approves a background permission that arrives after leaving", async () => {
    const key = tabStorageKey(
      { projectID: "project-one", path: "" },
      terminalInstanceID(),
    );
    const storage = createStorage({
      [key]: persistedTabs([
        { sessionID: "background", title: "Background", lastActiveTs: 1 },
        { sessionID: "active", title: "Active", lastActiveTs: 2 },
      ]),
    });
    const [permissions, setPermissions] = createSignal<
      Record<string, Array<{ id: string }>>
    >({});
    const reply = vi.fn(async () => undefined);
    const { api } = createApi({
      routeSessionID: "active",
      localSessions: {
        background: { id: "background", title: "Background" },
        active: { id: "active", title: "Active" },
      },
      storage,
      local: { permission: { mode: "autoaccept" } },
      permission: {
        list: (sessionID) => permissions()[sessionID] ?? [],
        reply,
      },
    });
    let controller!: ReturnType<typeof createSessionTabsController>;
    const dispose = createRoot((dispose) => {
      controller = createSessionTabsController(api);
      return dispose;
    });

    try {
      await vi.waitFor(() => expect(controller.tabs()).toHaveLength(2));
      await Promise.resolve();
      expect(reply).not.toHaveBeenCalled();

      setPermissions({ background: [{ id: "req-late" }] });

      await vi.waitFor(() => expect(reply).toHaveBeenCalledOnce());
      expect(reply).toHaveBeenCalledWith({
        sessionID: "background",
        requestID: "req-late",
        decision: "once",
      });
    } finally {
      dispose();
    }
  });

  it("leaves permissions untouched when host mode is not autoaccept", async () => {
    const key = tabStorageKey(
      { projectID: "project-one", path: "" },
      terminalInstanceID(),
    );
    const storage = createStorage({
      [key]: persistedTabs([
        { sessionID: "background", title: "Background", lastActiveTs: 1 },
        { sessionID: "active", title: "Active", lastActiveTs: 2 },
      ]),
    });
    const reply = vi.fn(async () => undefined);
    const { api } = createApi({
      routeSessionID: "active",
      localSessions: {
        background: { id: "background", title: "Background" },
        active: { id: "active", title: "Active" },
      },
      storage,
      local: { permission: { mode: "prompt" } },
      permission: {
        list: (sessionID) =>
          sessionID === "background" ? [{ id: "req-background" }] : [],
        reply,
      },
    });
    const dispose = createRoot((dispose) => {
      createSessionTabsController(api);
      return dispose;
    });

    try {
      await Promise.resolve();
      await Promise.resolve();
      expect(reply).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });
});
