import type { Context, Route } from "@opencode/plugin/tui";
import { createEffect, createSignal, on, onCleanup } from "solid-js";

import { createPersistedTabs } from "../persistence.js";
import { closeTab, openTab, type Tab } from "../tabs.js";

type RootTab = Pick<Tab, "sessionID" | "title">;

type RouteTask = {
  routeSessionID: string;
  rootPromise: Promise<RootTab | undefined>;
  suppressedRootIDs: Set<string>;
};

// Verified on OpenCode v2.5.1 event bus schemas and built-in plugins.
const SESSION_UPDATE_EVENTS = [
  "session.updated",
  "session.renamed",
  "session.created",
  "session.execution.started",
  "session.execution.succeeded",
  "session.execution.interrupted",
  "message.updated",
] as const;

export type SessionTabsController = ReturnType<
  typeof createSessionTabsController
>;

export function createSessionTabsController(api: Context) {
  const { tabs, setTabs, removeTab } = createPersistedTabs(api);
  const [activeRootID, setActiveRootID] = createSignal<string>();
  let currentTask: RouteTask | undefined;
  let disposed = false;

  const refreshSession = (event: {
    readonly data?: { readonly sessionID?: unknown };
  }) => {
    const sessionID = event?.data?.sessionID;
    if (typeof sessionID !== "string") return;
    if (!tabs().some((tab) => tab.sessionID === sessionID)) return;

    api.data.session.invalidate?.(sessionID);
    void api.data.session
      .sync(sessionID)
      .then(() => {
        if (disposed) return;
        const session = api.data.session.get(sessionID);
        if (!session) return;
        setTabs((currentTabs) =>
          currentTabs.map((tab) =>
            tab.sessionID === sessionID
              ? { ...tab, title: session.title ?? tab.title }
              : tab,
          ),
        );
      })
      .catch(() => undefined);
  };

  const unsubscribeFromSessionDeleted = api.data.on(
    "session.deleted",
    (event) => {
      const sessionID = event.data.sessionID;
      currentTask?.suppressedRootIDs.add(sessionID);
      removeTab(sessionID);
      if (activeRootID() === sessionID) {
        setActiveRootID(undefined);
      }
    },
  );
  const unsubscribeFromSessionUpdates = SESSION_UPDATE_EVENTS.map((type) =>
    api.data.on(type, refreshSession),
  );
  onCleanup(() => {
    disposed = true;
    currentTask = undefined;
    unsubscribeFromSessionDeleted();
    for (const unsubscribe of unsubscribeFromSessionUpdates) unsubscribe();
  });

  createEffect(
    on(
      () => routeSessionID(api.ui.router.current()),
      (currentRouteSessionID) => {
        setActiveRootID(undefined);
        if (currentRouteSessionID === undefined) {
          currentTask = undefined;
          return;
        }

        const task: RouteTask = {
          routeSessionID: currentRouteSessionID,
          rootPromise: resolveRootTab(api, currentRouteSessionID),
          suppressedRootIDs: new Set(),
        };
        currentTask = task;

        void task.rootPromise.then((root) => {
          if (
            currentTask !== task ||
            !root ||
            task.suppressedRootIDs.has(root.sessionID) ||
            routeSessionID(api.ui.router.current()) !== currentRouteSessionID
          ) {
            return;
          }

          setTabs((currentTabs) =>
            openTab({
              tabs: currentTabs,
              tab: {
                ...root,
                lastActiveTs: Date.now(),
              },
            }),
          );
          setActiveRootID(root.sessionID);
        });
      },
    ),
  );

  const repliedPermissions = new Set<string>();
  createEffect(() => {
    autoApproveBackgroundPermissions(api, tabs(), repliedPermissions);
  });

  const close = (sessionID: string) => {
    const currentTabs = tabs();
    const currentActiveRootID = activeRootID();
    const currentRouteSessionID = routeSessionID(api.ui.router.current());
    const task = currentTask;
    const closeResult = closeTab({
      tabs: currentTabs,
      tabId: sessionID,
      activeTabId: currentActiveRootID,
    });

    task?.suppressedRootIDs.add(sessionID);
    removeTab(sessionID);

    if (closeResult.target) {
      navigateToCloseTarget(api, closeResult.target);
      return;
    }

    if (
      currentActiveRootID !== undefined ||
      currentRouteSessionID === undefined
    ) {
      return;
    }

    const unresolvedActiveTab = currentTabs.find(
      (tab) => tab.sessionID === sessionID,
    );
    if (
      !unresolvedActiveTab ||
      !task ||
      task.routeSessionID !== currentRouteSessionID
    ) {
      return;
    }

    void task.rootPromise.then((root) => {
      if (
        currentTask !== task ||
        root?.sessionID !== sessionID ||
        routeSessionID(api.ui.router.current()) !== currentRouteSessionID
      ) {
        return;
      }

      const latestResult = closeTab({
        tabs: [...tabs(), unresolvedActiveTab],
        tabId: sessionID,
        activeTabId: sessionID,
      });
      if (latestResult.target) {
        navigateToCloseTarget(api, latestResult.target);
      }
    });
  };

  const navigateBy = (offset: -1 | 1) => {
    const currentTabs = tabs();
    const currentActiveRootID = activeRootID();
    let targetIndex: number;

    if (currentActiveRootID === undefined) {
      targetIndex = offset === 1 ? 0 : currentTabs.length - 1;
    } else {
      if (currentTabs.length < 2) return false;

      const currentIndex = currentTabs.findIndex(
        (tab) => tab.sessionID === currentActiveRootID,
      );
      if (currentIndex === -1) return false;

      targetIndex =
        (currentIndex + offset + currentTabs.length) % currentTabs.length;
    }

    const target = currentTabs[targetIndex];

    if (!target) return false;

    api.ui.router.navigate({ type: "session", sessionID: target.sessionID });
    return true;
  };

  const closeActive = () => {
    const sessionID = activeRootID();
    if (!sessionID || !tabs().some((tab) => tab.sessionID === sessionID)) {
      return false;
    }

    close(sessionID);
    return true;
  };

  return {
    tabs,
    activeRootID,
    close,
    next: () => navigateBy(1),
    previous: () => navigateBy(-1),
    closeActive,
  };
}

// OpenCode v2.5.1 applies autoaccept only inside the active session view, so
// permissions raised by background tabs stall their runs until tab switch.
function autoApproveBackgroundPermissions(
  api: Context,
  tabs: readonly Tab[],
  replied: Set<string>,
): void {
  if (api.local?.permission?.mode !== "autoaccept") return;
  const list = api.data.session.permission?.list;
  const reply = api.data.session.permission?.reply;
  if (!list || !reply) return;

  const activeSessionID = routeSessionID(api.ui.router.current());
  const hostHandled = new Set<string>();
  if (activeSessionID) {
    hostHandled.add(activeSessionID);
    for (const familyID of api.data.session.family?.(activeSessionID) ?? []) {
      hostHandled.add(familyID);
    }
  }

  for (const tab of tabs) {
    const sessionIDs = [
      tab.sessionID,
      ...(api.data.session.family?.(tab.sessionID) ?? []),
    ];
    for (const sessionID of sessionIDs) {
      if (hostHandled.has(sessionID)) continue;
      for (const request of list(sessionID) ?? []) {
        if (request.metadata?.required === true) continue;
        if (replied.has(request.id)) continue;
        replied.add(request.id);
        void reply({
          sessionID,
          requestID: request.id,
          decision: "once",
        }).catch(() => {
          replied.delete(request.id);
        });
      }
    }
  }
}

async function resolveRootTab(
  api: Context,
  sessionID: string,
): Promise<RootTab | undefined> {
  const seen = new Set<string>();
  let currentID = sessionID;

  try {
    while (!seen.has(currentID)) {
      seen.add(currentID);
      api.data.session.invalidate?.(currentID);
      await api.data.session.sync(currentID);
      const session = api.data.session.get(currentID);

      if (!session) return undefined;

      const hostRootID = api.data.session.root?.(currentID);
      if (hostRootID && hostRootID !== currentID && !seen.has(hostRootID)) {
        currentID = hostRootID;
        continue;
      }

      if (!session.parentID) {
        return { sessionID: session.id, title: session.title ?? session.id };
      }

      currentID = session.parentID;
    }
  } catch {
    return undefined;
  }
}

function navigateToCloseTarget(
  api: Context,
  target: { name: "session"; sessionID: string } | { name: "home" },
) {
  if (target.name === "session") {
    api.ui.router.navigate({ type: "session", sessionID: target.sessionID });
  } else {
    api.ui.router.navigate({ type: "home" });
  }
}

function routeSessionID(route: Route): string | undefined {
  return route.type === "session" ? route.sessionID : undefined;
}
