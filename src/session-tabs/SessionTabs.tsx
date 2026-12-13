import type { Context } from "@opencode/plugin/tui";
import { createMemo, createSignal, For, Show } from "solid-js";
import { NewTabButton } from "../components/NewTabButton.jsx";
import { TabItem } from "../components/TabItem.jsx";
import { tabColors } from "../tabColors.js";
import { resolveTabStatus } from "../tabStatus.js";
import {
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

  const { tabs, activeRootID, close } = controller;
  const colors = createMemo(() => tabColors(props.api.theme));
  const [boxWidth, setBoxWidth] = createSignal<number | null>(null);
  const tabWidth = createMemo(() => {
    const width = boxWidth();
    return width === null ? null : getResponsiveTabWidth(width, tabs().length);
  });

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
      <Show when={tabWidth()}>
        {(width) => (
          <For each={tabs()}>
            {(tab) => (
              <TabItem
                tab={tab}
                session={props.api.data.session.get(tab.sessionID)}
                width={width()}
                status={resolveTabStatus({
                  status: props.api.data.session.status(tab.sessionID),
                  permissionCount: (
                    props.api.data.session.permission.list(tab.sessionID) ?? []
                  ).length,
                  questionCount: (
                    props.api.data.session.form.list(tab.sessionID) ?? []
                  ).length,
                })}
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
        )}
      </Show>
      <Show when={tabs().length > 0}>
        <NewTabButton
          colors={colors()}
          onClick={() => props.api.ui.router.navigate({ type: "home" })}
        />
      </Show>
    </box>
  );
}
