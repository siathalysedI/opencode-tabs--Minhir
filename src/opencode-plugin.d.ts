// Ambient declaration for the OpenCode v2 TUI plugin API.
//
// Mirrors the subset of `@opencode/plugin@2.5.1` (`./tui`) that this plugin
// consumes, verified against the published dist/tui/*.d.ts. `bun add` cannot
// reach the registry on this machine, so the real package is not a dependency
// and this shim provides the types. It is self-contained (no imports from
// packages that are not installed) so `tsc` never follows into
// @opencode/client, @opencode/theme or @opentui/core >= 0.8.
declare module "@opencode/plugin/tui" {
  type RGBA = import("@opentui/core").RGBA;
  type JSXElement = import("solid-js").JSX.Element;

  export type LocationRef = {
    readonly directory: string;
    readonly workspaceID?: string;
  };

  export type Route =
    | { readonly type: "home" }
    | { readonly type: "session"; readonly sessionID: string }
    | {
        readonly type: "plugin";
        readonly id: string;
        readonly name: string;
        readonly data?: Record<string, any>;
      };

  export type Destination =
    | Route
    | {
        readonly type: "plugin";
        readonly name: string;
        readonly data?: Record<string, any>;
      };

  export interface Theme {
    readonly background: {
      readonly base: RGBA;
      readonly raised: { readonly base: RGBA };
    };
    readonly text: {
      readonly base: RGBA;
      readonly muted: RGBA;
      readonly feedback: {
        readonly warning: { readonly base: RGBA };
      };
    };
    readonly border: { readonly base: RGBA };
    readonly hue: {
      readonly accent: Readonly<Record<number, RGBA>>;
    };
  }

  export interface SessionInfo {
    readonly id: string;
    readonly parentID?: string;
    readonly title?: string;
    readonly projectID?: string;
  }

  export interface Project {
    readonly id: string;
    readonly canonical: string;
  }

  export interface PermissionRequest {
    readonly id: string;
    readonly metadata?: {
      readonly required?: boolean;
      readonly [key: string]: unknown;
    };
  }

  export interface PermissionReplyInput {
    readonly sessionID: string;
    readonly requestID: string;
    readonly decision: "once" | "always" | "reject";
    readonly message?: string;
  }

  export interface Data {
    on(
      type: "session.deleted",
      handler: (event: {
        readonly data: { readonly sessionID: string };
      }) => void,
    ): () => void;
    on(type: string, handler: (event: any) => void): () => void;
    readonly session: {
      list(): SessionInfo[];
      get(sessionID: string): SessionInfo | undefined;
      sync(sessionID: string): Promise<void>;
      // Root/family and cache invalidation are optional: some hosts do not publish them.
      root?(sessionID: string): string;
      family?(sessionID: string): string[];
      invalidate?(sessionID: string): void;
      // Metadata lookups are optional: some hosts do not publish them.
      status?(sessionID: string): "idle" | "running";
      readonly permission?: {
        list?(sessionID: string): readonly PermissionRequest[] | undefined;
        reply?(input: PermissionReplyInput): Promise<void>;
      };
      readonly form?: {
        list?(sessionID: string): readonly unknown[] | undefined;
      };
    };
    readonly project: {
      list(): Project[];
      sync(): Promise<void>;
    };
    readonly location: {
      default(): LocationRef;
    };
  }

  export interface KeymapCommand {
    readonly id?: string;
    readonly title?: string;
    readonly description?: string;
    readonly group?: string;
    readonly palette?: boolean;
    readonly bind?: false | string;
    readonly run: () => unknown;
  }

  export interface KeymapLayer {
    readonly mode?: string;
    readonly enabled?: boolean | (() => boolean);
    readonly priority?: number;
    readonly commands?: readonly KeymapCommand[];
    readonly bindings?: readonly string[];
  }

  export interface Keymap {
    layer(factory: () => KeymapLayer): void;
  }

  export interface Storage {
    store<Value extends object>(
      key: string,
      options: { readonly initial: Value },
    ): readonly [Value, (mutation: (draft: Value) => void) => Promise<void>];
  }

  export type SlotClaim =
    | { readonly append: string; readonly render: () => JSXElement }
    | { readonly prepend: string; readonly render: () => JSXElement }
    | { readonly replace: string; readonly render: () => JSXElement };

  export interface UI {
    readonly slot: (claim: SlotClaim) => () => void;
    readonly router: {
      current(): Route;
      navigate(destination: Destination): void;
      register(page: {
        readonly name: string;
        readonly render: (input: {
          readonly data?: Record<string, any>;
        }) => JSXElement;
      }): () => void;
    };
  }

  export interface Context {
    readonly options: Readonly<Record<string, any>>;
    readonly location: LocationRef | undefined;
    readonly theme: Theme;
    readonly data: Data;
    readonly keymap: Keymap;
    readonly storage: Storage;
    readonly ui: UI;
    readonly local?: {
      readonly permission?: {
        readonly mode?: "prompt" | "autoaccept";
      };
    };
  }

  export namespace Plugin {
    export type Cleanup = () => Promise<void> | void;
    export interface Definition {
      readonly id: string;
      readonly setup: (context: Context) => Cleanup | void;
    }
    export function define(plugin: Definition): Definition;
  }

  export function usePlugin(): Context;

  export function PluginContextProvider(props: {
    readonly value: Context;
    readonly children: JSXElement;
  }): JSXElement;
}
