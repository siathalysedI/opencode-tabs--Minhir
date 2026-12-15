import path from "node:path";

import type { Context, LocationRef, Project } from "@opencode/plugin/tui";
import {
  type Accessor,
  batch,
  createEffect,
  createSignal,
  on,
  type Setter,
} from "solid-js";
import { PROJECT_NAME, STORAGE_SEGMENT } from "./consts.js";
import { openTab, type Tab } from "./tabs.js";
import { isRecord, isTimestamp } from "./utils.js";

const PERSISTENCE_VERSION = 1;
const STORAGE_KEY = STORAGE_SEGMENT;

export type TabScope = {
  projectID: string;
  path: string;
};

type PersistedTabs = {
  version: typeof PERSISTENCE_VERSION;
  tabs: Tab[];
};

type TabStore = {
  entries: Record<string, unknown>;
};

export function tabScope({
  projectID,
  worktree,
  directory,
}: {
  projectID: string;
  worktree: string;
  directory: string;
}): TabScope {
  return {
    projectID,
    path: path
      .relative(path.resolve(worktree), directory)
      .replaceAll("\\", "/"),
  };
}

export function tabStorageKey(scope: TabScope, instance: string): string {
  return [
    `${PROJECT_NAME}:tabs:v${PERSISTENCE_VERSION}`,
    encodeURIComponent(scope.projectID),
    encodeURIComponent(scope.path),
    encodeURIComponent(instance),
  ].join(":");
}

// One TUI per terminal: instances sharing a project must not share tabs.
// A tmux pane is the real instance: TERM_SESSION_ID is inherited by every pane
// of one tmux client, so panes would otherwise share a single tab store.
export function terminalInstanceID(
  env: NodeJS.ProcessEnv = process.env,
  pid: number = process.pid,
): string {
  return (
    env.TMUX_PANE ||
    env.DMUX_PANE_ID ||
    env.TERM_SESSION_ID ||
    env.ITERM_SESSION_ID ||
    env.KITTY_WINDOW_ID ||
    env.WEZTERM_PANE ||
    `pid-${pid}`
  );
}

// Instance priority before pane IDs won. Read its key once so switching does
// not lose the tabs already stored under the shared tmux key.
function legacyTerminalInstanceID(
  env: NodeJS.ProcessEnv = process.env,
  pid: number = process.pid,
): string {
  return (
    env.TERM_SESSION_ID ||
    env.ITERM_SESSION_ID ||
    env.KITTY_WINDOW_ID ||
    env.WEZTERM_PANE ||
    env.TMUX_PANE ||
    env.DMUX_PANE_ID ||
    `pid-${pid}`
  );
}

export function parsePersistedTabs(value: unknown): Tab[] {
  if (
    !isRecord(value) ||
    value.version !== PERSISTENCE_VERSION ||
    !Array.isArray(value.tabs)
  ) {
    return [];
  }

  const seen = new Set<string>();
  const tabs: Tab[] = [];

  for (const candidate of value.tabs) {
    if (isTab(candidate) && !seen.has(candidate.sessionID)) {
      seen.add(candidate.sessionID);
      tabs.push(candidate);
    }
  }

  return tabs;
}

export function persistedTabs(tabs: Tab[]): PersistedTabs {
  return {
    version: PERSISTENCE_VERSION,
    tabs,
  };
}

type SharedTabsState = {
  tabs: Accessor<Tab[]>;
  setTabs: Setter<Tab[]>;
  restored: boolean;
  restoring?: Promise<void>;
  removedBeforeRestore: Set<string>;
};

// One tab list per TUI process. The strip remounts on every route change (tab
// switch, subagent details) and a per-mount list would restore the whole
// persisted history again and let stale views overwrite each other.
const sharedTabsStates = new WeakMap<object, SharedTabsState>();

function sharedTabsState(api: Context): SharedTabsState {
  const existing = sharedTabsStates.get(api);
  if (existing) return existing;

  const [tabs, setTabs] = createSignal<Tab[]>([]);
  const state: SharedTabsState = {
    tabs,
    setTabs,
    restored: false,
    removedBeforeRestore: new Set(),
  };
  sharedTabsStates.set(api, state);
  return state;
}

export function createPersistedTabs(api: Context) {
  const [store, update] = api.storage.store<TabStore>(STORAGE_KEY, {
    initial: { entries: {} },
  });
  const shared = sharedTabsState(api);
  const { tabs, setTabs } = shared;
  const [loadedKey, setLoadedKey] = createSignal<string>();
  const [storage, setStorage] = createSignal<{
    key: string;
    legacyKey?: string;
  }>();
  const restored = () => shared.restored;
  let projectSyncRequested = false;

  // The plugin sets up before the data layer necessarily knows the project of
  // the launch directory, so the key is resolved again on every data change
  // until it is found. Resolving it once left the strip empty for the process.
  createEffect(() => {
    if (storage()) return;

    const projects = listProjects(api);
    const location = resolveLocation(api);
    const resolved = location
      ? resolveStorageKey(projects, location)
      : undefined;

    if (resolved) {
      setStorage(resolved);
      return;
    }

    if (projectSyncRequested) return;
    projectSyncRequested = true;
    try {
      void api.data.project.sync().catch(() => undefined);
    } catch {
      // A host without a project API must not break the strip.
    }
  });

  createEffect(
    on(storage, (resolvedStorage) => {
      if (!resolvedStorage) return;

      const { key, legacyKey } = resolvedStorage;

      if (shared.restored) {
        setLoadedKey(key);
        return;
      }

      if (!shared.restoring) {
        const persisted =
          store.entries[key] ??
          (legacyKey ? store.entries[legacyKey] : undefined);
        shared.restoring = validateRestoredTabs(
          api,
          parsePersistedTabs(persisted).filter(
            (tab) => !shared.removedBeforeRestore.has(tab.sessionID),
          ),
        )
          .then((validatedTabs) => {
            batch(() => {
              setTabs((currentTabs) =>
                currentTabs.reduce(
                  (mergedTabs, currentTab) =>
                    openTab({ tabs: mergedTabs, tab: currentTab }),
                  validatedTabs.filter(
                    (tab) => !shared.removedBeforeRestore.has(tab.sessionID),
                  ),
                ),
              );
              shared.removedBeforeRestore.clear();
              shared.restored = true;
            });
          })
          .catch(() => undefined);
      }

      const restoring = shared.restoring;
      void restoring.then(() => setLoadedKey(key));
    }),
  );

  createEffect(() => {
    const key = loadedKey();

    if (key) {
      void update((draft) => {
        draft.entries[key] = persistedTabs(tabs());
      });
    }
  });

  const removeTab = (sessionID: string) => {
    if (!restored()) shared.removedBeforeRestore.add(sessionID);
    setTabs((currentTabs) =>
      currentTabs.filter((tab) => tab.sessionID !== sessionID),
    );
  };

  return { tabs, setTabs, restored, removeTab };
}

function resolveLocation(api: Context): LocationRef | undefined {
  try {
    return api.location ?? api.data.location.default();
  } catch {
    return undefined;
  }
}

function listProjects(api: Context): readonly Project[] {
  try {
    return api.data.project.list();
  } catch {
    return [];
  }
}

function resolveStorageKey(
  projects: readonly Project[],
  location: LocationRef,
): { key: string; legacyKey?: string } | undefined {
  const directory = location.directory;
  if (!directory) return undefined;

  const project = matchProject(projects, directory);
  if (!project) return undefined;

  const scope = tabScope({
    projectID: project.id,
    worktree: project.canonical,
    directory,
  });
  const instance = terminalInstanceID();
  const legacyInstance = legacyTerminalInstanceID();

  return {
    key: tabStorageKey(scope, instance),
    legacyKey:
      legacyInstance === instance
        ? undefined
        : tabStorageKey(scope, legacyInstance),
  };
}

function matchProject(projects: readonly Project[], directory: string) {
  const normalized = directory.replaceAll("\\", "/");

  return projects
    .filter((project) => {
      const root = project.canonical.replaceAll("\\", "/").replace(/\/+$/, "");
      return normalized === root || normalized.startsWith(`${root}/`);
    })
    .sort((a, b) => b.canonical.length - a.canonical.length)[0];
}

async function validateRestoredTabs(api: Context, tabs: Tab[]): Promise<Tab[]> {
  const validated = await Promise.all(
    tabs.map(async (tab) => {
      try {
        api.data.session.invalidate?.(tab.sessionID);
        await api.data.session.sync(tab.sessionID);
        return api.data.session.get(tab.sessionID) ? tab : undefined;
      } catch {
        return tab;
      }
    }),
  );

  return validated.filter((tab): tab is Tab => tab !== undefined);
}

function isTab(value: unknown): value is Tab {
  return (
    isRecord(value) &&
    typeof value.sessionID === "string" &&
    value.sessionID.length > 0 &&
    typeof value.title === "string" &&
    isTimestamp(value.lastActiveTs)
  );
}
