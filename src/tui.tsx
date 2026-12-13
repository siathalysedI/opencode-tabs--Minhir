import { Plugin } from "@opencode/plugin/tui";
import { PROJECT_NAME } from "./consts.js";
import { SessionTabs } from "./session-tabs/SessionTabs.jsx";

export default Plugin.define({
  id: PROJECT_NAME,
  setup(context) {
    return context.ui.slot({
      append: "app",
      render: () => <SessionTabs api={context} />,
    });
  },
});
