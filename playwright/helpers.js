/** Opens a themed calendar from `trigger`, steps to the month and taps the day. */
export const pickDate = async (page, trigger, dateKey) => {
  const [year, month, day] = dateKey.split("-").map(Number);
  const target = new Date(year, month - 1, day);
  const monthLabel = target.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  await trigger.click();
  const popover = page.locator("[data-radix-popper-content-wrapper]").last();
  const heading = popover.locator("p[aria-live]");
  for (let step = 0; step < 36 && (await heading.textContent()) !== monthLabel; step += 1) {
    const current = new Date(`${await heading.textContent()} 1`);
    await popover.getByRole("button", { name: current < target ? "Next month" : "Previous month" }).click();
  }
  const dayLabel = target.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  await popover.getByRole("button", { name: dayLabel, exact: true }).click();
};

/** The short date a chip shows once a day is picked, e.g. "Nov 17". */
export const chipDate = (dateKey) => {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", { month: "short", day: "numeric" });
};
