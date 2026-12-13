import type { Context } from "@opencode/plugin/tui";

// Runtime stand-in for the host-provided `@opencode/plugin/tui` module. The
// real module is supplied by OpenCode at runtime; tests alias it here so they
// never load the host bundle. `define` is the identity function, as in the host.
export const Plugin = {
  define<T>(plugin: T): T {
    return plugin;
  },
};

export function usePlugin(): Context {
  throw new Error("PluginContextProvider is missing");
}

export function PluginContextProvider(props: {
  readonly value: Context;
  readonly children: unknown;
}): unknown {
  return props.children;
}
