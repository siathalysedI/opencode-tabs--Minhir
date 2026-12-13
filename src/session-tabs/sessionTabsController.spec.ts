import type { Context, Route } from "@opencode/plugin/tui";
import { createRoot, createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";

import {
  parsePersistedTabs,
  persistedTabs,
  tabStorageKey,
  terminalInstanceID,
} from "../persistence.js";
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
}: {
  routeSessionID?: string;
  localSessions?: Record<string, LocalSession>;
  storage?: ReturnType<typeof createStorage>;
  projectList?: () => Array<{ id: string; canonical: string }>;
  projectSync?: ReturnType<typeof vi.fn>;
  sessionSync?: (sessionID: string) => unknown;
}) {
  const navigate = vi.fn();
  const unsubscribeFromSessionDeleted = vi.fn();
  let deletedListener:
    | ((event: { data: { sessionID: string } }) => void)
    | undefined;
  const initialRoute: Route = routeSessionID
    ? { type: "session", sessionID: routeSessionID }
    : { type: "home" };
  const [route, setRoute] = createSignal<Route>(initialRoute);
  const api = {
    options: {},
    location: { directory: "/work/project" },
    theme: {},
    data: {
      on: (
        _type: string,
        listener: (event: { data: { sessionID: string } }) => void,
      ) => {
        deletedListener = listener;
        return unsubscribeFromSessionDeleted;
      },
      session: {
        list: () => Object.values(localSessions),
        get: (sessionID: string) => localSessions[sessionID],
        sync: async (sessionID: string) => {
          const session = await sessionSync(sessionID);
          if (session) localSessions[sessionID] = session as LocalSession;
        },
        status: () => "idle" as const,
        permission: { list: () => [] },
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
    emitDeleted: (sessionID: string) =>
      deletedListener?.({ data: { sessionID } }),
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
      expect(sessionSync).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });

  it("ignores a root resolved for a previous route", async () => {
    const childALookup = deferred<LocalSession | undefined>();
    const childBLookup = deferred<LocalSession | undefined>();
    const sessionSync = vi.fn((sessionID: string) =>
      sessionID === "child-a" ? childALookup.promise : childBLookup.promise,
    );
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

  it("does not resolve the current root again after persistence restores", async () => {
    const key = tabStorageKey(
      { projectID: "project-one", path: "" },
      terminalInstanceID(),
    );
    const storage = createStorage();
    const sessionSync = vi.fn(async () => ({
      id: "child",
      title: "Child",
      parentID: "root",
    }));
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
      expect(sessionSync).toHaveBeenCalledOnce();

      await vi.waitFor(() =>
        expect(
          parsePersistedTabs(storage.value.entries[key]).map(
            (tab) => tab.sessionID,
          ),
        ).toEqual(["root"]),
      );

      expect(sessionSync).toHaveBeenCalledOnce();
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
    const sessionSync = vi.fn(() => childLookup.promise);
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
    const sessionSync = vi.fn(() => childLookup.promise);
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
});
