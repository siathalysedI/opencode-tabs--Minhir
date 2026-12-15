import { Plugin } from "@opencode/plugin/tui";
import { createRoot } from "solid-js";
import { PROJECT_NAME } from "./consts.js";
import { SessionTabs } from "./session-tabs/SessionTabs.jsx";
import { createSessionTabsController } from "./session-tabs/sessionTabsController.js";
import { createSessionTabsKeymap } from "./session-tabs/sessionTabsKeymap.js";

export default Plugin.define({
  id: PROJECT_NAME,
  setup(context) {
    // The slot remounts on every route change, so the controller and keymap
    // must live once in the plugin setup: a per-mount controller would restore
    // the persisted history again and register duplicate keymap layers.
    const [controller, disposeController] = createRoot((dispose) => {
      const controller = createSessionTabsController(context);
      createSessionTabsKeymap(context, controller);
      return [controller, dispose] as const;
    });

    const disposeSlot = context.ui.slot({
      append: "session.composer.top",
      render: () => <SessionTabs api={context} controller={controller} />,
    });

    return () => {
      disposeSlot();
      disposeController();
    };
  },
});
