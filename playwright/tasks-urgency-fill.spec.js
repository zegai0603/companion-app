import { expect, test } from "@playwright/test";

const openTasks = async (page, tab, theme = "light") => {
  await page.addInitScript(
    ({ subtab, mode }) => {
      window.localStorage.setItem("sophos:destination", JSON.stringify("tasks"));
      window.localStorage.setItem("sophos:tasks-tab", JSON.stringify(subtab));
      window.localStorage.setItem("sophos:tasks-group-filter", JSON.stringify("all"));
      window.localStorage.setItem("vite-ui-theme", mode);
    },
    { subtab: tab, mode: theme }
  );
  await page.goto("/preview/dashboard");
};

const row = (page, title) => page.locator("[data-task-row]").filter({ hasText: title }).first();

/** Background alpha of a row: the urgency wash deepens as the deadline nears. */
const washAlpha = (locator) =>
  locator.evaluate((element) => {
    const color = getComputedStyle(element).backgroundColor;
    const match = color.match(/rgba?\(([^)]+)\)/);
    const parts = match ? match[1].split(/[ ,/]+/).filter(Boolean) : [];
    return parts.length === 4 ? Number(parts[3]) : 1;
  });

const edgeColor = (locator) =>
  locator.evaluate((element) => getComputedStyle(element, "::before").backgroundColor);

for (const theme of ["light", "dark"]) {
  test(`task rows carry deadline urgency with tokens (${theme})`, async ({ page }) => {
    await openTasks(page, "all", theme);

    // Inside two weeks a caution wash that fades with distance; beyond two weeks the row stays neutral.
    await expect(row(page, "Carry over receipts")).toHaveAttribute("data-urgency", "week");
    await expect(row(page, "Prepare monthly admin packet")).toHaveAttribute("data-urgency", "week");
    await expect(row(page, "Confirm budget workshop slot")).toHaveAttribute("data-urgency", "fortnight");
    await expect(row(page, "Book travel card renewal")).toHaveAttribute("data-urgency", "none");

    const weekAlpha = await washAlpha(row(page, "Prepare monthly admin packet"));
    const fortnightAlpha = await washAlpha(row(page, "Confirm budget workshop slot"));
    expect(weekAlpha).toBeGreaterThan(fortnightAlpha);
    expect(fortnightAlpha).toBeGreaterThan(0);

    expect(await edgeColor(row(page, "Book travel card renewal"))).toBe("rgba(0, 0, 0, 0)");

    // One continuous ledger: rows touch, no per-row cards.
    const geometry = await page.locator('[data-task-list="backlog"] [data-task-row]').evaluateAll((rows) =>
      rows.slice(0, 2).map((element) => {
        const rect = element.getBoundingClientRect();
        return { radius: getComputedStyle(element).borderRadius, top: rect.top, bottom: rect.bottom };
      })
    );
    expect(geometry[0].radius).toBe("0px");
    expect(Math.abs(geometry[1].top - geometry[0].bottom)).toBeLessThanOrEqual(1);

    await page.getByRole("tablist", { name: "Task views" }).getByRole("tab", { name: /Today/ }).click();
    // Overdue tasks join Today by themselves, with the negative edge and wash.
    await expect(row(page, "Check recurring subscriptions")).toHaveAttribute("data-urgency", "overdue");
    const overdueEdge = await edgeColor(row(page, "Check recurring subscriptions"));
    expect(overdueEdge).not.toBe("rgba(0, 0, 0, 0)");
    const dueToday = row(page, "Submit expense reimbursement");
    await expect(dueToday).toHaveAttribute("data-urgency", "now");
    expect(await washAlpha(dueToday)).toBe(1);
    expect(await edgeColor(dueToday)).not.toBe(overdueEdge);

    await page.getByRole("tablist", { name: "Task views" }).getByRole("tab", { name: /Completed/ }).click();
    await expect(row(page, "Archive paid invoices")).toHaveAttribute("data-urgency", "none");
  });
}
