import type { Context } from "@opencode/plugin/tui";
import { createMemo, createSignal, For } from "solid-js";
import { NewTabButton } from "../components/NewTabButton.jsx";
import { TabItem } from "../components/TabItem.jsx";
import { resolveTabBarVisibility } from "../tabBarOption.js";
import { tabColors } from "../tabColors.js";
import { resolveTabStatus } from "../tabStatus.js";
import {
  DEFAULT_TUI_WIDTH,
  getResponsiveTabWidth,
  TAB_STRIP_PADDING,
  TABS_BOTTOM_MARGIN,
} from "../tabsLayout.js";
import { createSessionTabsController } from "./sessionTabsController.js";
import { createSessionTabsKeymap } from "./sessionTabsKeymap.js";

type SessionTabsProps = {
  api: Context;
};

export function SessionTabs(props: SessionTabsProps) {
  const controller = createSessionTabsController(props.api);

  createSessionTabsKeymap(props.api, controller);

  if (resolveTabBarVisibility(props.api.options) === "hide") return null;

  const { tabs, activeRootID, close } = controller;
  const colors = createMemo(() => tabColors(props.api.theme));
  const [boxWidth, setBoxWidth] = createSignal(DEFAULT_TUI_WIDTH);
  const tabWidth = createMemo(() =>
    getResponsiveTabWidth(boxWidth(), tabs().length),
  );

  return (
    <box
      width="100%"
      height="auto"
      minHeight={1}
      flexDirection="row"
      flexWrap="wrap"
      flexShrink={0}
      paddingX={TAB_STRIP_PADDING}
      marginBottom={TABS_BOTTOM_MARGIN}
      backgroundColor={colors().background}
      overflow="hidden"
      onSizeChange={function () {
        setBoxWidth(this.width);
      }}
    >
      <For each={tabs()}>
        {(tab) => (
          <TabItem
            tab={tab}
            session={props.api.data.session.get(tab.sessionID)}
            width={tabWidth()}
            status={resolveSessionTabStatus(props.api, tab.sessionID)}
            active={activeRootID() === tab.sessionID}
            colors={colors()}
            onSelect={() =>
              props.api.ui.router.navigate({
                type: "session",
                sessionID: tab.sessionID,
              })
            }
            onClose={() => close(tab.sessionID)}
          />
        )}
      </For>
      <NewTabButton
        colors={colors()}
        onClick={() => props.api.ui.router.navigate({ type: "home" })}
      />
    </box>
  );
}

function resolveSessionTabStatus(api: Context, sessionID: string) {
  try {
    return resolveTabStatus({
      status: api.data.session.status?.(sessionID) ?? "idle",
      permissionCount: (api.data.session.permission?.list?.(sessionID) ?? [])
        .length,
      questionCount: (api.data.session.form?.list?.(sessionID) ?? []).length,
    });
  } catch {
    // Missing or throwing metadata must not blank the whole strip.
    return undefined;
  }
}
