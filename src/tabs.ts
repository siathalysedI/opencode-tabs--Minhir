export type Tab = {
  sessionID: string;
  title: string;
  lastActiveTs: number;
};

type CloseTarget = { name: "session"; sessionID: string } | { name: "home" };

type CloseResult = {
  tabs: Tab[];
  target?: CloseTarget;
};

export const MAX_TABS = 10;

export function openTab({
  tabs,
  tab,
  activeTabId,
}: {
  tabs: Tab[];
  tab: Tab;
  activeTabId?: string;
}): Tab[] {
  const exists = !!tabs.find((item) => item.sessionID === tab.sessionID);
  const nextTabs = exists
    ? tabs.map((item) => (item.sessionID === tab.sessionID ? tab : item))
    : [...tabs, tab];

  return pruneTabs({
    tabs: nextTabs,
    activeTabId: activeTabId ?? tab.sessionID,
  });
}

export function pruneTabs({
  tabs,
  activeTabId,
  maxTabs = MAX_TABS,
}: {
  tabs: Tab[];
  activeTabId?: string;
  maxTabs?: number;
}): Tab[] {
  if (tabs.length <= maxTabs) return tabs;

  const limit = Math.max(1, maxTabs);
  const activeTab = tabs.find((tab) => tab.sessionID === activeTabId);
  const keep = new Set<string>();
  if (activeTab) keep.add(activeTab.sessionID);

  const recentTabs = tabs
    .map((tab, index) => ({ tab, index }))
    .filter(({ tab }) => tab.sessionID !== activeTab?.sessionID)
    .sort(
      (a, b) => b.tab.lastActiveTs - a.tab.lastActiveTs || a.index - b.index,
    );

  for (const { tab } of recentTabs.slice(0, Math.max(0, limit - keep.size))) {
    keep.add(tab.sessionID);
  }

  return tabs.filter((tab) => keep.has(tab.sessionID));
}

export function closeTab({
  tabs,
  tabId,
  activeTabId,
}: {
  tabs: Tab[];
  tabId: string;
  activeTabId?: string;
}): CloseResult {
  const remainingTabs = tabs.filter((tab) => tab.sessionID !== tabId);

  if (remainingTabs.length === tabs.length) return { tabs };
  if (tabId !== activeTabId) return { tabs: remainingTabs };

  const nextTab = mostRecentlyActiveTab(remainingTabs);

  return {
    tabs: remainingTabs,
    target: nextTab
      ? { name: "session", sessionID: nextTab.sessionID }
      : { name: "home" },
  };
}

function mostRecentlyActiveTab(tabs: readonly Tab[]): Tab | null {
  return tabs.reduce<Tab | null>(
    (best, tab) => (!best || tab.lastActiveTs > best.lastActiveTs ? tab : best),
    null,
  );
}
