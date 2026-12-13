import { describe, expect, it } from "vitest";
import { resolveTabBarVisibility } from "./tabBarOption.js";

describe("resolveTabBarVisibility", () => {
  it("shows the bar by default", () => {
    expect(resolveTabBarVisibility({})).toBe("show");
    expect(resolveTabBarVisibility({ tabBar: "show" })).toBe("show");
  });

  it("hides the bar only for the hide value", () => {
    expect(resolveTabBarVisibility({ tabBar: "hide" })).toBe("hide");
    expect(resolveTabBarVisibility({ tabBar: "other" })).toBe("show");
  });
});
