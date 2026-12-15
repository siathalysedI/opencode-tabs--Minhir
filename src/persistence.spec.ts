import type { Context } from "@opencode/plugin/tui";
import { createRoot, createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";

import { STORAGE_SEGMENT } from "./consts.js";
import {
  createPersistedTabs,
  parsePersistedTabs,
  persistedTabs,
  tabScope,
  tabStorageKey,
  terminalInstanceID,
} from "./persistence.js";
import { openTab, type Tab } from "./tabs.js";
import { createStorage } from "./test/fakePlugin.js";

vi.mock("solid-js", async () => {
  // @ts-expect-error Solid does not publish declarations for this runtime entry.
  return import("solid-js/dist/solid.js");
});

const tab = (sessionID: string, title = sessionID, lastActiveTs = 0): Tab => ({
  sessionID,
  title,
  lastActiveTs,
});

describe("persistence format", () => {
  it("ignores malformed and unknown-version values", () => {
    expect(parsePersistedTabs(undefined)).toEqual([]);
    expect(parsePersistedTabs({ version: 2, tabs: [tab("one")] })).toEqual([]);
    expect(parsePersistedTabs({ version: 1, tabs: "wrong" })).toEqual([]);
  });

  it("filters malformed entries and deduplicates first-seen IDs", () => {
    expect(
      parsePersistedTabs({
        version: 1,
        tabs: [
          tab("one", "First"),
          { sessionID: "", title: "Empty ID" },
          { sessionID: "two" },
          { sessionID: "invalid", title: "Invalid", lastActiveTs: "23" },
          tab("invalid-2", "Invalid", NaN),
          null,
          tab("one", "Duplicate"),
          tab("three", "Third"),
        ],
      }),
    ).toEqual([tab("one", "First"), tab("three", "Third")]);
  });

  it("uses the project, relative path and terminal instance as the storage scope", () => {
    expect(
      tabStorageKey(
        { projectID: "project:one", path: "packages/api" },
        "term-a",
      ),
    ).toBe("opencode-tabs:tabs:v1:project%3Aone:packages%2Fapi:term-a");
  });

  it("isolates the same project across terminal instances", () => {
    const scope = { projectID: "project-one", path: "" };
    expect(tabStorageKey(scope, "term-a")).not.toBe(
      tabStorageKey(scope, "term-b"),
    );
  });

  it("derives the instance from the terminal, falling back to the pid", () => {
    expect(terminalInstanceID({ TERM_SESSION_ID: "term-1" }, 1)).toBe("term-1");
    expect(terminalInstanceID({ TMUX_PANE: "%2" }, 1)).toBe("%2");
    expect(terminalInstanceID({ DMUX_PANE_ID: "pane-3" }, 1)).toBe("pane-3");
    expect(
      terminalInstanceID({ TERM_SESSION_ID: "term-1", TMUX_PANE: "%2" }, 1),
    ).toBe("%2");
    expect(
      terminalInstanceID(
        { TERM_SESSION_ID: "term-1", DMUX_PANE_ID: "pane-3" },
        1,
      ),
    ).toBe("pane-3");
    expect(terminalInstanceID({}, 42)).toBe("pid-42");
  });

  it("matches OpenCode's project-relative session path", () => {
    expect(
      tabScope({
        projectID: "project-one",
        worktree: "/work/project",
        directory: "/work/project",
      }),
    ).toEqual({ projectID: "project-one", path: "" });

    expect(
      tabScope({
        projectID: "project-one",
        worktree: "/work/project",
        directory: "/work/project/packages/api",
      }),
    ).toEqual({ projectID: "project-one", path: "packages/api" });
  });

  it("uses a single storage segment the runtime can namespace", () => {
    expect(STORAGE_SEGMENT).toMatch(/^[a-z0-9-]+$/);
    expect(STORAGE_SEGMENT).not.toContain(":");
  });
});

function createApi({
  storage,
  directory = "/work/project",
  projectList = () => [{ id: "project-one", canonical: "/work/project" }],
  projectSync = vi.fn(async () => undefined),
  localSessions = {},
  sessionSync = vi.fn(async () => undefined),
  invalidate,
}: {
  storage: ReturnType<typeof createStorage>;
  directory?: string;
  projectList?: () => Array<{ id: string; canonical: string }>;
  projectSync?: ReturnType<typeof vi.fn>;
  localSessions?: Record<string, { id: string; title?: string }>;
  sessionSync?: (sessionID: string) => unknown;
  invalidate?: (sessionID: string) => void;
}) {
  return {
    options: {},
    location: { directory },
    theme: {},
    data: {
      on: () => () => undefined,
      session: {
        list: () => Object.values(localSessions),
        get: (sessionID: string) => localSessions[sessionID],
        sync: async (sessionID: string) => {
          const session = await sessionSync(sessionID);
          if (session) {
            localSessions[sessionID] = session as {
              id: string;
              title?: string;
            };
          }
        },
        invalidate,
        status: () => "idle" as const,
        permission: { list: () => [] },
        form: { list: () => [] },
      },
      project: { list: projectList, sync: projectSync },
      location: { default: () => ({ directory }) },
    },
    storage: { store: storage.store },
    keymap: { layer: () => undefined },
    ui: {
      router: {
        current: () => ({ type: "home" as const }),
        navigate: () => undefined,
        register: () => () => undefined,
      },
      slot: () => () => undefined,
    },
  } as unknown as Context;
}

function mountPersistence(api: Context) {
  let persisted!: ReturnType<typeof createPersistedTabs>;
  const dispose = createRoot((dispose) => {
    persisted = createPersistedTabs(api);
    return dispose;
  });
  return { persisted, dispose };
}

describe("tab persistence", () => {
  const instance = terminalInstanceID();

  it("restores and persists under the launch scope", async () => {
    const projectID = "project-one";
    const keyA = tabStorageKey({ projectID, path: "packages/a" }, instance);
    const keyB = tabStorageKey({ projectID, path: "packages/b" }, instance);
    const storage = createStorage({
      [keyA]: persistedTabs([tab("a-one")]),
      [keyB]: persistedTabs([tab("b-one")]),
    });
    const localSessions = { "a-one": { id: "a-one", title: "a-one" } };
    const api = createApi({
      storage,
      directory: "/work/project/packages/a",
      localSessions,
    });
    const { persisted, dispose } = mountPersistence(api);

    try {
      await vi.waitFor(() => expect(persisted.restored()).toBe(true));
      expect(persisted.tabs()).toEqual([tab("a-one")]);

      persisted.setTabs((tabs) => openTab({ tabs, tab: tab("a-two") }));
      await vi.waitFor(() =>
        expect(parsePersistedTabs(storage.value.entries[keyA])).toEqual([
          tab("a-one"),
          tab("a-two"),
        ]),
      );
      expect(parsePersistedTabs(storage.value.entries[keyB])).toEqual([
        tab("b-one"),
      ]);
    } finally {
      dispose();
    }
  });

  it("keeps restored tabs the server has not loaded yet", async () => {
    const key = tabStorageKey({ projectID: "project-one", path: "" }, instance);
    const storage = createStorage({
      [key]: persistedTabs([
        tab("synced", "synced", 1),
        tab("missing", "missing", 2),
        tab("server-error", "server-error", 3),
      ]),
    });
    const localSessions = { synced: { id: "synced", title: "synced" } };
    const sessionSync = vi.fn(async (sessionID: string) => {
      if (sessionID === "missing") return undefined;
      throw new Error(sessionID);
    });
    const api = createApi({ storage, localSessions, sessionSync });
    const { persisted, dispose } = mountPersistence(api);

    try {
      await vi.waitFor(() => expect(persisted.restored()).toBe(true));
      expect(persisted.tabs()).toEqual([
        tab("synced", "synced", 1),
        tab("missing", "missing", 2),
        tab("server-error", "server-error", 3),
      ]);
      expect(sessionSync).toHaveBeenCalledWith("synced");
      expect(sessionSync).toHaveBeenCalledWith("missing");
      await vi.waitFor(() =>
        expect(parsePersistedTabs(storage.value.entries[key])).toEqual(
          persisted.tabs(),
        ),
      );
    } finally {
      dispose();
    }
  });

  it("merges visits and closes made while restored tabs validate", async () => {
    const key = tabStorageKey({ projectID: "project-one", path: "" }, instance);
    const storage = createStorage({
      [key]: persistedTabs([tab("current"), tab("restored")]),
    });
    const localSessions = { current: { id: "current", title: "current" } };
    let finishValidation!: () => void;
    const sessionSync = vi.fn((sessionID: string) => {
      if (sessionID !== "restored") return undefined;
      return new Promise<{ id: string; title: string } | undefined>(
        (resolve) => {
          finishValidation = () =>
            resolve({ id: "restored", title: "restored" });
        },
      );
    });
    const api = createApi({ storage, localSessions, sessionSync });
    const { persisted, dispose } = mountPersistence(api);

    try {
      await vi.waitFor(() =>
        expect(sessionSync).toHaveBeenCalledWith("restored"),
      );
      persisted.setTabs((tabs) => openTab({ tabs, tab: tab("current") }));
      persisted.setTabs((tabs) => openTab({ tabs, tab: tab("visited") }));
      persisted.removeTab("current");
      finishValidation();

      await vi.waitFor(() => expect(persisted.restored()).toBe(true));
      expect(persisted.tabs()).toEqual([tab("restored"), tab("visited")]);
      expect(parsePersistedTabs(storage.value.entries[key])).toEqual(
        persisted.tabs(),
      );
    } finally {
      dispose();
    }
  });

  it("syncs and invalidates cached sessions when restoring tabs", async () => {
    const key = tabStorageKey({ projectID: "project-one", path: "" }, instance);
    const storage = createStorage({
      [key]: persistedTabs([tab("cached", "Cached", 1)]),
    });
    const localSessions = { cached: { id: "cached", title: "Cached" } };
    const invalidate = vi.fn();
    const sessionSync = vi.fn(async () => undefined);
    const api = createApi({
      storage,
      localSessions,
      sessionSync,
      invalidate,
    });
    const { persisted, dispose } = mountPersistence(api);

    try {
      await vi.waitFor(() => expect(persisted.restored()).toBe(true));
      expect(invalidate).toHaveBeenCalledWith("cached");
      expect(sessionSync).toHaveBeenCalledWith("cached");
      expect(persisted.tabs()).toEqual([tab("cached", "Cached", 1)]);
    } finally {
      dispose();
    }
  });

  it("restores every persisted tab after a restart", async () => {
    const key = tabStorageKey({ projectID: "project-one", path: "" }, instance);
    const persistedTabsBefore = Array.from({ length: 6 }, (_, index) => {
      return tab(`tab-${index + 1}`, `Tab ${index + 1}`, index + 1);
    });
    const storage = createStorage({
      [key]: persistedTabs(persistedTabsBefore),
    });
    const localSessions = Object.fromEntries(
      persistedTabsBefore.map((item) => [
        item.sessionID,
        { id: item.sessionID },
      ]),
    );
    const api = createApi({ storage, localSessions });
    const { persisted, dispose } = mountPersistence(api);

    try {
      await vi.waitFor(() => expect(persisted.restored()).toBe(true));
      expect(persisted.tabs()).toEqual(persistedTabsBefore);
      expect(parsePersistedTabs(storage.value.entries[key])).toEqual(
        persistedTabsBefore,
      );
    } finally {
      dispose();
    }
  });

  it("restores the stored tabs before the project list arrives", async () => {
    const key = tabStorageKey({ projectID: "project-one", path: "" }, instance);
    const storage = createStorage({
      [key]: persistedTabs([
        tab("one", "One", 1),
        tab("two", "Two", 2),
        tab("three", "Three", 3),
      ]),
    });
    const localSessions = Object.fromEntries(
      ["one", "two", "three"].map((id) => [id, { id, title: id }]),
    );
    // The TUI boots before the data layer knows the launch project: the key is
    // recovered from the launch path and this terminal's stored entries.
    const projectSync = vi.fn(async () => undefined);
    const api = createApi({
      storage,
      localSessions,
      projectList: () => [],
      projectSync,
    });
    const { persisted, dispose } = mountPersistence(api);

    try {
      await vi.waitFor(() => expect(persisted.restored()).toBe(true));
      expect(persisted.tabs().map((item) => item.sessionID)).toEqual([
        "one",
        "two",
        "three",
      ]);
      expect(projectSync).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });

  it("does not restore a stored entry from another relative path", async () => {
    const key = tabStorageKey(
      { projectID: "other-project", path: "other-project" },
      instance,
    );
    const storage = createStorage({
      [key]: persistedTabs([tab("other")]),
    });
    const projectSync = vi.fn(async () => undefined);
    const api = createApi({
      storage,
      projectList: () => [],
      projectSync,
    });
    const { persisted, dispose } = mountPersistence(api);

    try {
      await vi.waitFor(() => expect(projectSync).toHaveBeenCalledOnce());
      expect(persisted.restored()).toBe(false);
      expect(persisted.tabs()).toEqual([]);
    } finally {
      dispose();
    }
  });

  it("resolves the storage key once the project list arrives after setup", async () => {
    const key = tabStorageKey({ projectID: "project-one", path: "" }, instance);
    const storage = createStorage();
    const [projects, setProjects] = createSignal<
      Array<{ id: string; canonical: string }>
    >([]);
    const projectSync = vi.fn(async () => undefined);
    const api = createApi({
      storage,
      projectList: () => projects(),
      projectSync,
    });
    const { persisted, dispose } = mountPersistence(api);

    try {
      await vi.waitFor(() => expect(projectSync).toHaveBeenCalledOnce());
      expect(persisted.restored()).toBe(false);

      setProjects([{ id: "project-one", canonical: "/work/project" }]);

      await vi.waitFor(() => expect(persisted.restored()).toBe(true));
      persisted.setTabs((tabs) => openTab({ tabs, tab: tab("one", "One", 1) }));
      await vi.waitFor(() =>
        expect(parsePersistedTabs(storage.value.entries[key])).toEqual([
          tab("one", "One", 1),
        ]),
      );
    } finally {
      dispose();
    }
  });

  it("shares the tab list across mounts and restores only once", async () => {
    const key = tabStorageKey({ projectID: "project-one", path: "" }, instance);
    const storage = createStorage({
      [key]: persistedTabs([
        tab("one", "One", 1),
        tab("two", "Two", 2),
        tab("three", "Three", 3),
        tab("four", "Four", 4),
      ]),
    });
    const localSessions = Object.fromEntries(
      ["one", "two", "three", "four"].map((id) => [id, { id, title: id }]),
    );
    const sessionSync = vi.fn(async () => undefined);
    const api = createApi({ storage, localSessions, sessionSync });
    const first = mountPersistence(api);

    try {
      await vi.waitFor(() => expect(first.persisted.restored()).toBe(true));
      expect(first.persisted.tabs().map((item) => item.sessionID)).toEqual([
        "one",
        "two",
        "three",
        "four",
      ]);

      first.persisted.removeTab("two");
      sessionSync.mockClear();

      const second = mountPersistence(api);
      try {
        await vi.waitFor(() => expect(second.persisted.restored()).toBe(true));
        expect(second.persisted.tabs()).toEqual(first.persisted.tabs());
        expect(second.persisted.tabs().map((item) => item.sessionID)).toEqual([
          "one",
          "three",
          "four",
        ]);
        expect(sessionSync).not.toHaveBeenCalled();
      } finally {
        second.dispose();
      }
    } finally {
      first.dispose();
    }
  });

  it("does not restore a tab removed while its validation is in flight", async () => {
    const key = tabStorageKey({ projectID: "project-one", path: "" }, instance);
    const storage = createStorage({
      [key]: persistedTabs([
        tab("kept", "Kept", 1),
        tab("closing", "Closing", 2),
      ]),
    });
    const localSessions = {
      kept: { id: "kept", title: "Kept" },
      closing: { id: "closing", title: "Closing" },
    };
    let finishValidation!: () => void;
    const sessionSync = vi.fn((sessionID: string) => {
      if (sessionID !== "closing") return undefined;
      return new Promise<void>((resolve) => {
        finishValidation = resolve;
      });
    });
    const api = createApi({ storage, localSessions, sessionSync });
    const { persisted, dispose } = mountPersistence(api);

    try {
      await vi.waitFor(() =>
        expect(sessionSync).toHaveBeenCalledWith("closing"),
      );
      persisted.removeTab("closing");
      finishValidation();

      await vi.waitFor(() => expect(persisted.restored()).toBe(true));
      expect(persisted.tabs().map((item) => item.sessionID)).toEqual(["kept"]);
    } finally {
      dispose();
    }
  });

  it("migrates tabs from the legacy shared tmux key to the pane key", async () => {
    vi.stubEnv("TMUX_PANE", "%9");
    vi.stubEnv("TERM_SESSION_ID", "term-a");
    vi.stubEnv("DMUX_PANE_ID", "");
    vi.stubEnv("ITERM_SESSION_ID", "");
    vi.stubEnv("KITTY_WINDOW_ID", "");
    vi.stubEnv("WEZTERM_PANE", "");
    const scope = { projectID: "project-one", path: "" };
    const legacyKey = tabStorageKey(scope, "term-a");
    const paneKey = tabStorageKey(scope, "%9");
    const storage = createStorage({
      [legacyKey]: persistedTabs([tab("kept", "Kept", 1)]),
    });
    const localSessions = { kept: { id: "kept", title: "Kept" } };
    const { persisted, dispose } = mountPersistence(
      createApi({ storage, localSessions }),
    );

    try {
      await vi.waitFor(() => expect(persisted.restored()).toBe(true));
      expect(persisted.tabs()).toEqual([tab("kept", "Kept", 1)]);

      persisted.setTabs((tabs) => openTab({ tabs, tab: tab("new", "New", 2) }));
      await vi.waitFor(() =>
        expect(parsePersistedTabs(storage.value.entries[paneKey])).toEqual([
          tab("kept", "Kept", 1),
          tab("new", "New", 2),
        ]),
      );
      expect(parsePersistedTabs(storage.value.entries[legacyKey])).toEqual([
        tab("kept", "Kept", 1),
      ]);
    } finally {
      dispose();
      vi.unstubAllEnvs();
    }
  });

  it("keeps two terminal instances of one project independent", async () => {
    const scope = { projectID: "project-one", path: "" };
    const keyA = tabStorageKey(scope, "term-a");
    const keyB = tabStorageKey(scope, "term-b");
    const storage = createStorage({
      [keyA]: persistedTabs([tab("a-one")]),
      [keyB]: persistedTabs([tab("b-one")]),
    });
    const localSessions = {
      "a-one": { id: "a-one", title: "a-one" },
      "b-one": { id: "b-one", title: "b-one" },
    };
    vi.stubEnv("TMUX_PANE", "");
    vi.stubEnv("DMUX_PANE_ID", "");
    vi.stubEnv("TERM_SESSION_ID", "term-a");
    const first = mountPersistence(createApi({ storage, localSessions }));

    try {
      await vi.waitFor(() => expect(first.persisted.restored()).toBe(true));
      expect(first.persisted.tabs()).toEqual([tab("a-one")]);

      first.persisted.setTabs((tabs) => openTab({ tabs, tab: tab("a-two") }));
      await vi.waitFor(() =>
        expect(parsePersistedTabs(storage.value.entries[keyA])).toEqual([
          tab("a-one"),
          tab("a-two"),
        ]),
      );
      expect(parsePersistedTabs(storage.value.entries[keyB])).toEqual([
        tab("b-one"),
      ]);

      process.env.TERM_SESSION_ID = "term-b";
      const second = mountPersistence(createApi({ storage, localSessions }));
      try {
        await vi.waitFor(() => expect(second.persisted.restored()).toBe(true));
        expect(second.persisted.tabs()).toEqual([tab("b-one")]);

        second.persisted.removeTab("b-one");
        await vi.waitFor(() =>
          expect(parsePersistedTabs(storage.value.entries[keyB])).toEqual([]),
        );
        expect(parsePersistedTabs(storage.value.entries[keyA])).toEqual([
          tab("a-one"),
          tab("a-two"),
        ]);
        expect(first.persisted.tabs()).toEqual([tab("a-one"), tab("a-two")]);
      } finally {
        second.dispose();
      }
    } finally {
      first.dispose();
      vi.unstubAllEnvs();
    }
  });
});

describe("storage segment", () => {
  it("passes the bare segment to storage.store", () => {
    const storage = createStorage();
    const store = vi.spyOn(storage, "store");
    const { dispose } = mountPersistence(createApi({ storage }));
    try {
      expect(store).toHaveBeenCalledWith("tabs", expect.anything());
    } finally {
      dispose();
    }
  });
});
