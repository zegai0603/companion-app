import { expect, test } from "@playwright/test";
import { nav } from "./workspaces.js";

test.use({ launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] }, permissions: ["microphone"] });

test("the forecast adds usual days, recurring bills and last years' yearly payments", async ({ page }) => {
  await page.goto("/preview/dashboard");
  const result = await page.evaluate(async () => {
    const { forecastMonth } = await import("/src/lib/spendingForecast.ts");
    const { answerQuestion } = await import("/src/lib/assistant.ts");
    const at = (iso) => ({ seconds: new Date(iso).getTime() / 1000, toDate: () => new Date(iso) });
    const entry = (id, description, amount, category, iso) => ({ id, description, amount, category, type: "Expense", date: at(iso) });
    const history = [];
    // $10 of lunch every day from September to today, and rent posted on the 1st.
    for (let date = new Date(2026, 8, 1); date <= new Date(2026, 11, 15); date.setDate(date.getDate() + 1)) {
      const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}T00:00`;
      // A dentist visit in October makes last year's dentist bill a habit, not a yearly payment.
      history.push(entry(`l${date.getTime()}`, iso.startsWith("2026-10-07") ? "Dentist" : "Lunch", 10, "Food", iso));
      if (date.getDate() === 1) history.push(entry(`recurring-rent-${date.getTime()}`, "Rent", 900, "Bills", iso));
    }
    const pastYears = [
      entry("i", "Car insurance", 600, "Transport", "2025-12-28T00:00"),
      entry("s", "Lunch", 10, "Food", "2025-12-03T00:00"),
      entry("recurring-rent-old", "Rent", 900, "Bills", "2025-12-01T00:00"),
      entry("h", "Dentist", 150, "Health", "2025-12-05T00:00"),
      // Its day has passed this month without it, so it is not expected again.
      entry("f", "Sofa", 300, "Shopping", "2025-12-06T00:00"),
      entry("g", "Gift", 200, "Shopping", "2024-12-20T00:00"),
      entry("r", "Road tax", 90, "Transport", "2025-01-10T00:00"),
    ];
    const rules = [
      { id: "rent", description: "Rent", amount: 900, category: "Bills", type: "Expense", frequency: "monthly", dayOfMonth: 1, lastAdded: at("2026-12-01T00:00") },
      { id: "tv", description: "Netflix", amount: 15, category: "Entertainment", type: "Expense", frequency: "monthly", dayOfMonth: 20, lastAdded: at("2026-11-20T00:00") },
      { id: "pay", description: "Salary", amount: 3000, category: "Salary", type: "Income", frequency: "monthly", dayOfMonth: 25, lastAdded: null },
    ];
    const data = { todayKey: "2026-12-15", history, pastYears, rules };
    const brief = ({ ready, spent, usual, bills, yearly, total, path, lastYear }) => ({
      ready, spent, usual, total, lastYear, days: path.length,
      bills: bills.map((item) => `${item.label} ${item.day} ${item.amount}`),
      yearly: yearly.map((item) => `${item.label} ${item.day} ${item.amount}`),
    });
    const question = { subject: "forecast", measure: "total", groupBy: "none", from: null, to: null, transactionType: null, category: null, completed: null, keywords: [] };
    const ask = (patch) => {
      const { headline, rows } = answerQuestion({ ...question, ...patch }, {
        todayDateKey: "2026-12-15", ledger: [], tasks: [], events: [], forecast: data,
        budgets: [{ category: "Food", amount: 100 }, { category: "Bills", amount: 1000 }, { category: "Retirement", amount: 500 }],
      });
      return [headline, rows.map((row) => `${row.label}:${row.value}${row.note ? `:${row.note}` : ""}`)];
    };
    return {
      december: brief(forecastMonth(data, "2026-12")),
      january: brief(forecastMonth(data, "2027-01")),
      januaryFood: forecastMonth(data, "2027-01", "Food").total,
      noHistory: forecastMonth({ ...data, history: [] }, "2027-01").ready,
      thisMonth: ask({}),
      nextMonth: ask({ from: "2027-01-01" })[0],
      later: ask({ from: "2027-02-01" })[0],
    };
  });

  expect(result.december).toEqual({
    ready: true, spent: 1050, usual: 160, total: 2025, lastYear: 1960, days: 17,
    bills: ["Netflix 2026-12-20 15"],
    yearly: ["Car insurance 2026-12-28 600", "Gift 2026-12-20 200"],
  });
  expect(result.january).toEqual({
    ready: true, spent: 0, usual: 310, total: 1315, lastYear: null, days: 31,
    bills: ["Rent 2027-01-01 900", "Netflix 2027-01-20 15"],
    yearly: ["Road tax 2027-01-10 90"],
  });
  expect(result.januaryFood).toBe(310);
  expect(result.noHistory).toBe(false);
  expect(result.thisMonth).toEqual(["$2,025.00", [
    "Spent so far:$1,050.00",
    "Everyday spending:$160.00:Your usual spending on each weekday",
    "Netflix:$15.00:Recurring",
    "Car insurance:$600.00:Paid in this month last year",
    "Gift:$200.00:Paid in this month last year",
    "Budget:$1,100.00:Forecast is over budget",
    "Same month last year:$1,960.00",
  ]]);
  expect(result.nextMonth).toBe("$1,315.00");
  expect(result.later).toBe("Only this month and next month can be forecast.");
});

test("the trend sheet shows next month with its bills and yearly payments", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/preview/dashboard");
  await page.getByRole("button", { name: "Open spending trend" }).click();
  const sheet = page.getByRole("dialog", { name: "Spending trend" });
  await expect(sheet.getByText(/^Forecast by /)).toBeVisible();
  // The preview's gym and internet bills, plus last year's car insurance.
  await expect(sheet.getByText(/^Next month about \$[\d,]+, including \$760 in upcoming payments$/)).toBeVisible();
});

test("the assistant answers a spoken forecast question", async ({ page }) => {
  await page.route("**/assistant", (route) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const from = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-01`;
    return route.fulfill({ status: 200, headers, json: { result: { transcript: "Forecast next month", unsupported: [], actions: [{
      kind: "question", entity: null, target: null, targetDate: null, title: null, amount: null, transactionType: null, category: null, date: null, time: null,
      endDate: null, endTime: null, note: null, location: null, repeat: null, repeatInterval: 1, repeatWeekdays: [], repeatUntil: null, reminderMinutes: null,
      addToToday: false, durationMinutes: null,
      question: { subject: "forecast", measure: "total", groupBy: "none", from, to: null, transactionType: null, category: null, completed: null, keywords: [] },
    }] } } });
  });
  await page.goto("/preview/dashboard");
  await nav(page).getByRole("button", { name: "New entry", exact: true }).click();
  await page.getByRole("menuitem", { name: "Voice assistant" }).click();
  await page.getByRole("button", { name: "Type instead" }).click();
  await page.getByRole("textbox", { name: "Type a request" }).fill("Forecast next month");
  await page.getByRole("button", { name: "Send" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Spending forecast")).toBeVisible();
  await expect(dialog.getByRole("listitem").filter({ hasText: "Car insurance" })).toContainText("Paid in this month last year");
  await expect(dialog.getByRole("listitem").filter({ hasText: "Gym membership" })).toContainText("Recurring");
});
