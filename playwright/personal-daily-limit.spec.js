import { expect, test } from "@playwright/test";
import {
  buildSpendingProfile,
  cumulativeShares,
  personalAllowance,
  personalDayLimits,
  toDayKey,
} from "../src/lib/spendingProfile.ts";

/** Daily totals for the `count` days before `today`: weekdays at `weekday`, weekends at `weekend`. */
const history = (today, count, weekday, weekend, extra = {}) => {
  const totals = new Map();
  for (let back = 1; back <= count; back += 1) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back);
    const isWeekend = date.getDay() === 0 || date.getDay() === 6;
    totals.set(toDayKey(date), isWeekend ? weekend : weekday);
  }
  Object.entries(extra).forEach(([key, amount]) => totals.set(key, amount));
  return totals;
};

// A Wednesday, so the rest of the month mixes weekdays and weekends.
const wednesday = new Date(2026, 9, 14);

test("Personal learns weekday and weekend spending and stays off until four weeks of history", () => {
  const short = buildSpendingProfile(history(wednesday, 20, 20, 80), toDayKey(wednesday));
  expect(short.ready).toBe(false);
  expect(short.trackedDays).toBe(20);

  const profile = buildSpendingProfile(history(wednesday, 84, 20, 80), toDayKey(wednesday));
  expect(profile.ready).toBe(true);
  expect(profile.weekdayAverage).toBeCloseTo(20);
  expect(profile.weekendAverage).toBeCloseTo(80);
  expect(profile.expected[6]).toBeCloseTo(80);
  expect(profile.expected[3]).toBeCloseTo(20);
  expect(profile.weights[0] / profile.weights[1]).toBeCloseTo(4);
});

test("a one-off big day does not reshape the week", () => {
  const monday = toDayKey(new Date(2026, 9, 5));
  const profile = buildSpendingProfile(history(wednesday, 84, 20, 80, { [monday]: 2000 }), toDayKey(wednesday));
  expect(profile.expected[1]).toBeLessThan(profile.expected[6]);
});

test("the allowance shares what is left by the usual rhythm and adds up to the budget", () => {
  const profile = buildSpendingProfile(history(wednesday, 84, 20, 80), toDayKey(wednesday));
  const remaining = 900;
  const saturday = new Date(2026, 9, 17);
  // Spending each day's allowance exactly uses the whole remainder by the end of the month.
  let left = remaining;
  for (let day = wednesday.getDate(); day <= 31; day += 1) {
    left -= personalAllowance(profile, left, new Date(2026, 9, day));
  }
  expect(left).toBeCloseTo(0);
  expect(personalAllowance(profile, remaining, saturday)).toBeGreaterThan(personalAllowance(profile, remaining, wednesday));

  const month = Array.from({ length: 31 }, (_, index) => new Date(2026, 9, index + 1));
  const shares = cumulativeShares(profile, month);
  expect(shares[30]).toBeCloseTo(1);
});

test("each day so far keeps the limit Today gave that morning", () => {
  const profile = buildSpendingProfile(history(wednesday, 84, 20, 80), toDayKey(wednesday));
  const budget = 1500;
  const dailySpend = Array.from({ length: 14 }, (_, index) => (index % 2 ? 30 : 50));
  const limits = personalDayLimits(profile, wednesday, budget, dailySpend);
  expect(limits).toHaveLength(14);

  const spentBefore = (day) => dailySpend.slice(0, day - 1).reduce((sum, value) => sum + value, 0);
  expect(limits[0]).toBeCloseTo(personalAllowance(profile, budget, new Date(2026, 9, 1)));
  expect(limits[13]).toBeCloseTo(personalAllowance(profile, budget - spentBefore(14), wednesday));
  // Saturday the 10th gets more than Friday the 9th.
  expect(limits[9]).toBeGreaterThan(limits[8] * 2);
});

const choosePersonal = async (page) => {
  await page.getByRole("button", { name: "Profile and settings" }).click();
  await page.getByRole("radio", { name: "Personal" }).click();
};

test("Personal forecasts the month on the trend sheet and Insights", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/preview/dashboard");

  await choosePersonal(page);
  await expect(page.getByText("What is left this month, shared out by how you usually spend")).toBeVisible();
  await page.keyboard.press("Escape");

  // The hero's seven-day bars step with each day's limit too.
  await expect(page.getByRole("img", { name: "Spending over the last 7 days" }).locator("path")).toHaveCount(1);

  await page.getByRole("button", { name: "Open spending trend" }).click();
  const sheet = page.getByRole("dialog", { name: "Spending trend" });
  await expect(sheet.getByText(/^Forecast by /)).toBeVisible();
  await expect(sheet.getByText(/^Personal: about \$\d+ on a weekend day/)).toBeVisible();
  await expect(sheet.getByText(/^Forecast · \$/)).toBeVisible();
  // The last seven days, each with what was spent and that day's limit, under a stepped line.
  await expect(sheet.getByText(/^Daily limit by day · \$[\d,.]+ today$/)).toBeVisible();
  await expect(sheet.getByRole("img", { name: "Spending over the last 7 days" }).locator("path")).toHaveCount(1);
  await expect(sheet.locator("section[aria-labelledby=trend-daily] li")).toHaveCount(7);
  await expect(sheet.locator("section[aria-labelledby=trend-daily] li").last()).toContainText("Today");

  await sheet.getByRole("button", { name: "Open Insights" }).click();
  await expect(page.getByText(/^Forecast · \$/)).toBeVisible();
  await expect(page.getByText(/^Personal: about/)).toBeVisible();
});

test("without enough history Personal says it is using Dynamic", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/preview/dashboard-empty");

  await choosePersonal(page);
  await expect(page.getByText("Learns from your spending. Uses Dynamic until there are 4 weeks of history.")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Open spending trend" }).click();
  const sheet = page.getByRole("dialog", { name: "Spending trend" });
  await expect(sheet.getByText("Personal needs 28 days of spending history and has 0. Using Dynamic until then.")).toBeVisible();
  await expect(sheet.getByText(/^At this pace by /)).toBeVisible();
  await expect(sheet.getByText(/^Forecast · /)).toHaveCount(0);
});
