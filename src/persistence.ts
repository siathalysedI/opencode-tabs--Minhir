import path from "node:path";

import type { Context, LocationRef } from "@opencode/plugin/tui";
import { batch, createEffect, createSignal, on, onCleanup } from "solid-js";
import { PROJECT_NAME, STORAGE_SEGMENT } from "./consts.js";
import { openTab, pruneTabs, type Tab } from "./tabs.js";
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
export function terminalInstanceID(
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

export function createPersistedTabs(api: Context) {
  const [store, update] = api.storage.store<TabStore>(STORAGE_KEY, {
    initial: { entries: {} },
  });
  const [tabs, setTabs] = createSignal<Tab[]>([]);
  const [loadedKey, setLoadedKey] = createSignal<string>();
  const [storage, setStorage] = createSignal<{ key: string }>();
  const removedBeforeRestore = new Set<string>();
  const restored = () => loadedKey() !== undefined;
  let requested = false;

  createEffect(() => {
    if (requested) return;

    const location = resolveLocation(api);
    if (!location) return;

    requested = true;
    void resolveStorageKey(api, location)
      .then((key) => {
        if (key) setStorage({ key });
      })
      .catch(() => undefined);
  });

  createEffect(
    on(storage, (resolvedStorage) => {
      if (!resolvedStorage || restored()) return;

      const { key } = resolvedStorage;
      const restoredTabs = parsePersistedTabs(store.entries[key]);

      let cancelled = false;
      onCleanup(() => {
        cancelled = true;
      });

      void validateRestoredTabs(api, restoredTabs).then((validatedTabs) => {
        if (cancelled) return;

        batch(() => {
          const restoredTabs = pruneTabs({
            tabs: validatedTabs.filter(
              (tab) => !removedBeforeRestore.has(tab.sessionID),
            ),
          });
          setTabs((currentTabs) =>
            currentTabs.reduce(
              (mergedTabs, currentTab) =>
                openTab({ tabs: mergedTabs, tab: currentTab }),
              restoredTabs,
            ),
          );
          removedBeforeRestore.clear();
          setLoadedKey(key);
        });
      });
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
    if (!restored()) removedBeforeRestore.add(sessionID);
    setTabs((currentTabs) =>
      currentTabs.filter((tab) => tab.sessionID !== sessionID),
    );
  };

  return { tabs, setTabs, restored, removeTab };
}

function resolveLocation(api: Context): LocationRef | undefined {
  return api.location ?? api.data.location.default();
}

async function resolveStorageKey(
  api: Context,
  location: LocationRef,
): Promise<string | undefined> {
  const directory = location.directory;
  if (!directory) return undefined;

  const project = await resolveProject(api, directory);
  if (!project) return undefined;

  return tabStorageKey(
    tabScope({ projectID: project.id, worktree: project.canonical, directory }),
    terminalInstanceID(),
  );
}

async function resolveProject(api: Context, directory: string) {
  const cached = matchProject(api.data.project.list(), directory);
  if (cached) return cached;

  try {
    await api.data.project.sync();
  } catch {
    return undefined;
  }

  return matchProject(api.data.project.list(), directory);
}

function matchProject(
  projects: Array<{ id: string; canonical: string }>,
  directory: string,
) {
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
