export type TabBarVisibility = "show" | "hide";

export function resolveTabBarVisibility(
  options: Readonly<Record<string, unknown>>,
): TabBarVisibility {
  return options.tabBar === "hide" ? "hide" : "show";
}
