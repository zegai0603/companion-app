import { expect } from "@playwright/test";

/** The phone dock or the desktop rail, whichever is showing, in either language. */
export const nav = (page) => page.getByRole("navigation", { name: /^(Main|主导航)$/ });

// Reached from another screen rather than the dock. The desktop rail also lists Insights.
const ROUTES = {
  Insights: { parent: "Money", button: "Insights", onRail: true },
  洞察: { parent: "财务", button: "洞察", onRail: true },
};

/** Opens a destination the way a user would, on phones and desktops, then waits for its heading. */
export async function openWorkspace(page, name) {
  const route = ROUTES[name];
  const desktop = page.viewportSize().width >= 1024;
  if (!route || (route.onRail && desktop)) {
    await nav(page).getByRole("button", { name, exact: true }).click();
  } else {
    await nav(page).getByRole("button", { name: route.parent, exact: true }).click();
    await page.getByRole("main").getByRole("button", { name: route.button, exact: true }).click();
  }
  await expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
}
