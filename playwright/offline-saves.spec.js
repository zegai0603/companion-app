import { expect, test } from "@playwright/test";
import process from "node:process";
import { pickDate } from "./helpers.js";
import { nav, openWorkspace } from "./workspaces.js";

const emulator = process.env.FIRESTORE_EMULATOR_HOST;
test.skip(!emulator, "Run with npm run test:emulator; never use production data.");
const project = "demo-sophos-offline";

const COPY = {
  en: { newEntry: "New entry", manual: "Add manually", amount: "Amount", description: "Description", food: "Food", tasks: "Tasks", all: "All", addTask: "Add a task", newTask: "New task", add: "Add", money: "Money", ledger: "Ledger", savedHere: "Saved on this device" },
  "zh-CN": { newEntry: "新记录", manual: "手动添加", amount: "金额", description: "描述", food: "餐饮", tasks: "任务", all: "全部", addTask: "添加任务", newTask: "新任务", add: "添加", money: "财务", ledger: "账本", savedHere: "已保存到本机" },
};
const SYNC_FAILED = "Sync needs attention. Your entries are kept on this device.";

/** Loads /dashboard signed in as `uid`, against the emulator instead of the real project. */
async function openApp(page, uid, language = "en") {
  await page.route("**/src/firebaseConfig.js", async (route) => {
    const source = await (await route.fetch()).text();
    const appModule = source.match(/from "([^"]*firebase_app[^"]*)"/)[1];
    const firestoreModule = source.match(/from "([^"]*firebase_firestore[^"]*)"/)[1];
    await route.fulfill({
    contentType: "text/javascript",
    body: `
      import { initializeApp } from '${appModule}';
      import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
        connectFirestoreEmulator, disableNetwork, enableNetwork, doc, setDoc,
        updateDoc, deleteDoc, getDocFromServer, waitForPendingWrites, Timestamp } from '${firestoreModule}';
      export const app = initializeApp({ projectId: '${project}', apiKey: 'test', appId: 'test' });
      export const db = initializeFirestore(app, {
        localCache: persistentLocalCache({tabManager: persistentMultipleTabManager()})
      });
      connectFirestoreEmulator(db, '${emulator?.split(":")[0]}', ${Number(emulator?.split(":")[1])});
      const callbacks = new Set();
      export const auth = {
        currentUser: { uid: '${uid}' },
        onAuthStateChanged(callback) {
          callbacks.add(callback);
          queueMicrotask(() => callback(auth.currentUser));
          return () => callbacks.delete(callback);
        }
      };
      window.testFirestore = {db, disableNetwork, enableNetwork, doc, setDoc,
        updateDoc, deleteDoc, getDocFromServer, waitForPendingWrites, Timestamp};
      window.testAccount = (uid) => {
        auth.currentUser = uid ? {uid} : null;
        callbacks.forEach(callback => callback(auth.currentUser));
      };
      if (sessionStorage.getItem('offline')) await disableNetwork(db);
    `,
    });
  });
  await page.addInitScript((language) => localStorage.setItem("sophos-language", language), language);
  await page.goto("/dashboard");
  await expect(nav(page)).toBeVisible();
}

async function offline(page) {
  await page.evaluate(async () => {
    sessionStorage.setItem("offline", "true");
    await window.testFirestore.disableNetwork(window.testFirestore.db);
    window.dispatchEvent(new Event("offline"));
  });
}

async function online(page) {
  await page.evaluate(async () => {
    sessionStorage.removeItem("offline");
    await window.testFirestore.enableNetwork(window.testFirestore.db);
    window.dispatchEvent(new Event("online"));
  });
}

async function receipts(page) {
  return page.evaluate(() => Object.keys(localStorage)
    .filter(key => key.startsWith("sophos-pending-save:"))
    .map(key => JSON.parse(localStorage.getItem(key))));
}

async function remoteDocument(page, uid, path) {
  const response = await page.request.get(`http://${emulator}/v1/projects/${project}/databases/(default)/documents/users/${uid}/${path}`);
  return response.ok() ? response.json() : null;
}

/** Opens manual entry from the add menu and fills an expense; returns the category that saves it. */
async function fillExpense(page, amount, description, language = "en") {
  const copy = COPY[language];
  await nav(page).getByRole("button", { name: copy.newEntry, exact: true }).click();
  await page.getByRole("menuitem", { name: copy.manual }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("textbox", { name: copy.amount }).fill(amount);
  await sheet.getByRole("textbox", { name: copy.description }).fill(description);
  return sheet.getByRole("radio", { name: copy.food, exact: true });
}

async function openAllTasks(page, language = "en") {
  await openWorkspace(page, COPY[language].tasks);
  await page.getByRole("tab", { name: new RegExp(`^${COPY[language].all}`) }).click();
}

const taskField = (page, language = "en") => page.getByRole("textbox", { name: COPY[language].addTask });
async function addTask(page, title) {
  await taskField(page).fill(title);
  await taskField(page).press("Enter");
}
async function deleteTask(page, title) {
  await page.getByRole("button", { name: `More actions for “${title}”` }).click();
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
}
const savedHere = (page, language = "en") => page.getByRole("status").filter({ hasText: COPY[language].savedHere });

for (const language of ["en", "zh-CN"]) {
  test(`offline capture survives reload and syncs exactly once (${language})`, async ({ page }) => {
    const uid = `capture-${language}-${Date.now()}`;
    const copy = COPY[language];
    await page.setViewportSize({ width: language === "en" ? 390 : 320, height: 844 });
    await openApp(page, uid, language);
    if (language === "zh-CN") {
      await page.getByRole("button", { name: "个人资料与设置" }).click();
      await page.getByRole("radio", { name: "深色", exact: true }).click();
      await page.keyboard.press("Escape");
    }
    await openAllTasks(page, language);
    await offline(page);
    await taskField(page, language).fill("Offline insurance call");
    // Dispatch two clicks in the same tick to exercise the synchronous guard.
    await page.getByRole("form", { name: copy.newTask }).getByRole("button", { name: copy.add, exact: true }).evaluate(button => { button.click(); button.click(); });
    await expect(taskField(page, language)).toHaveValue("");
    await expect(page.getByText("Offline insurance call", { exact: true })).toHaveCount(1);

    const food = await fillExpense(page, "12.50", "Offline lunch", language);
    await food.evaluate(button => { button.click(); button.click(); });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await openWorkspace(page, copy.money);
    await page.getByRole("tab", { name: copy.ledger }).click();
    await expect(page.getByText("Offline lunch", { exact: true })).toHaveCount(1);
    await expect.poll(async () => (await receipts(page)).length).toBe(2);
    const pending = await receipts(page);
    expect(await remoteDocument(page, uid, `tasks/${pending.find(save => !save.transaction).id}`)).toBeNull();
    await expect(savedHere(page, language)).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await page.reload();
    await expect.poll(async () => (await receipts(page)).length).toBe(2);
    await expect(page.getByRole("heading", { level: 1, name: copy.money })).toBeVisible();
    await expect(page.getByText("Offline lunch", { exact: true })).toHaveCount(1);
    await openAllTasks(page, language);
    await expect(page.getByText("Offline insurance call", { exact: true })).toHaveCount(1);

    await online(page);
    await expect.poll(async () => (await receipts(page)).length, { timeout: 20_000 }).toBe(0);
    const transaction = pending.find(save => save.transaction);
    const ledger = await remoteDocument(page, uid, transaction.path.split(`users/${uid}/`).pop());
    expect(ledger.fields.entries.arrayValue.values).toHaveLength(1);
    expect(ledger.fields.entries.arrayValue.values[0].mapValue.fields.id.stringValue).toBe(transaction.id);
    const task = await remoteDocument(page, uid, `tasks/${pending.find(save => !save.transaction).id}`);
    expect(task.fields.title.stringValue).toBe("Offline insurance call");
  });
}

test("storage failure retains forms and creates no write", async ({ page }) => {
  const uid = `storage-${Date.now()}`;
  await openApp(page, uid);
  await offline(page);
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.startsWith("sophos-pending-save:")) throw new DOMException("Full", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  const food = await fillExpense(page, "8.50", "Keep this draft");
  await food.click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("alert")).toBeVisible();
  await expect(sheet.getByRole("textbox", { name: "Description" })).toHaveValue("Keep this draft");
  await expect(sheet.getByRole("textbox", { name: "Amount" })).toHaveValue("8.50");
  await page.keyboard.press("Escape");
  await openAllTasks(page);
  await addTask(page, "Keep task draft");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(taskField(page)).toHaveValue("Keep task draft");
  expect(await receipts(page)).toHaveLength(0);
});

test("rejected saves persist and retry safely without overwriting a saved edit", async ({ page }) => {
  const uid = `rejected-${Date.now()}`;
  await openApp(page, uid);
  await openAllTasks(page);
  await addTask(page, "Rejected task");
  const syncStatus = page.getByRole("button", { name: SYNC_FAILED });
  await syncStatus.click();
  await expect(page.getByRole("button", { name: "Retry sync" })).toBeVisible();
  const [pending] = await receipts(page);
  expect(pending.failed).toBe(true);
  await page.reload();
  await syncStatus.click();
  await expect(page.getByRole("button", { name: "Retry sync" })).toBeVisible();
  // Model an ambiguous acknowledgement followed by a saved edit from another tab.
  await page.evaluate(async (path) => {
    const {db, doc, setDoc} = window.testFirestore;
    await setDoc(doc(db, path), {title: "Already saved and edited"});
  }, pending.path);
  await page.getByRole("button", { name: "Retry sync" }).evaluate(button => {button.click(); button.click();});
  await expect.poll(async () => (await receipts(page)).length).toBe(0);
  expect((await remoteDocument(page, uid, `tasks/${pending.id}`)).fields.title.stringValue).toBe("Already saved and edited");
});

test("queued deletion is not resurrected and accounts do not share receipts", async ({ page }) => {
  const uid = `delete-${Date.now()}`;
  await openApp(page, uid);
  await openAllTasks(page);
  await offline(page);
  await addTask(page, "Delete before sync");
  await expect.poll(async () => (await receipts(page)).length).toBe(1);
  const [pending] = await receipts(page);
  await page.evaluate(() => window.testAccount("different-account"));
  await expect(page.getByText("Saved on this device. Syncing automatically; no need to submit again.")).toHaveCount(0);
  await page.evaluate((uid) => window.testAccount(uid), uid);
  await deleteTask(page, "Delete before sync");
  await expect.poll(async () => (await receipts(page)).length).toBe(0);
  await expect(page.getByText("Delete before sync", { exact: true })).toHaveCount(0);
  await page.reload();
  await online(page);
  await page.evaluate(async () => {
    const {db, waitForPendingWrites} = window.testFirestore;
    await waitForPendingWrites(db);
  });
  expect(await remoteDocument(page, uid, `tasks/${pending.id}`)).toBeNull();
});

test("deleting an offline task is not undone by another open tab", async ({ page, context }) => {
  const uid = `delete-tabs-${Date.now()}`;
  await openApp(page, uid);
  const other = await context.newPage();
  await openApp(other, uid);
  await openAllTasks(page);
  await offline(page);
  await offline(other);
  await addTask(page, "Delete with two tabs");
  await expect.poll(async () => (await receipts(other)).length).toBe(1);
  const [pending] = await receipts(page);
  // Let the second tab start watching the receipt before it is cancelled.
  await other.waitForTimeout(1000);
  await deleteTask(page, "Delete with two tabs");
  await expect.poll(async () => (await receipts(page)).length).toBe(0);
  await online(page);
  await online(other);
  await page.evaluate(() => window.testFirestore.waitForPendingWrites(window.testFirestore.db));
  await page.waitForTimeout(4000);
  expect(await remoteDocument(page, uid, `tasks/${pending.id}`)).toBeNull();
});

test("a deleted recurring posting is not reposted by a device with stale data", async ({ page, browser }) => {
  const uid = `recurring-stale-${Date.now()}`;
  const context = await browser.newContext();
  try {
    // The second device last synced yesterday, before the rule was due.
    const stale = await context.newPage();
    const now = new Date();
    await stale.clock.setSystemTime(new Date(now.getTime() - 24 * 60 * 60 * 1000));
    await openApp(stale, uid);
    await stale.evaluate(async ({ uid, dayOfWeek }) => {
      const {db, doc, setDoc} = window.testFirestore;
      await setDoc(doc(db, `users/${uid}/recurringTransactions/rent`), {description: "Stale rent",
        amount: 5, type: "Expense", category: "Bills", frequency: "weekly", dayOfWeek, lastAdded: null});
    }, { uid, dayOfWeek: now.getDay() });
    await stale.waitForTimeout(1000);
    await offline(stale);

    const ledgerPath = `transactions/${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const entryCount = async () => (await remoteDocument(page, uid, ledgerPath))
      ?.fields.entries.arrayValue.values?.length ?? 0;
    await openApp(page, uid);
    await expect.poll(entryCount).toBe(1);
    await openWorkspace(page, "Money");
    await page.getByRole("tab", { name: "Ledger" }).click();
    await page.getByRole("button", { name: "Actions for Stale rent" }).click();
    await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
    await expect.poll(entryCount).toBe(0);

    await stale.clock.setSystemTime(now);
    await stale.reload();
    await expect(nav(stale)).toBeVisible();
    await stale.waitForTimeout(1000);
    await online(stale);
    await stale.waitForTimeout(4000);
    expect(await entryCount()).toBe(0);
  } finally {
    await context.close();
  }
});

// The composer no longer sets a repeat, so the task is made repeating in its sheet; the delete
// then races that latest write instead of the creation.
for (const wait of [0, 50, 150, 300]) {
  test(`a repeating task deleted ${wait}ms after it was saved stays deleted with two tabs`, async ({ page, context }) => {
    const uid = `fast-delete-${wait}-${Date.now()}`;
    await page.setViewportSize({ width: 1280, height: 900 });
    await openApp(page, uid);
    await openApp(await context.newPage(), uid);
    await openAllTasks(page);
    await addTask(page, "Weekly review");
    await page.getByRole("button", { name: "More actions for “Weekly review”" }).click();
    await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Edit task" });
    await sheet.getByLabel("Repeat").click();
    await page.getByRole("option", { name: "Weekly" }).click();
    await sheet.getByRole("button", { name: "Save changes" }).click();
    // A repeat makes the task due today, so it moves to Today.
    await page.getByRole("tab", { name: /^Today/ }).click();
    const more = page.getByRole("button", { name: "More actions for “Weekly review”" });
    await more.waitFor();
    await page.waitForTimeout(wait);
    await deleteTask(page, "Weekly review");
    await page.waitForTimeout(3000);
    await expect(page.getByText("Weekly review", { exact: true })).toHaveCount(0);
    expect(await receipts(page)).toHaveLength(0);
  });
}

test("interrupted enqueue recovers and a stale receipt does not duplicate an edited transaction", async ({ page, browser }) => {
  const uid = `interrupted-${Date.now()}`;
  await openApp(page, uid);
  await offline(page);
  await (await fillExpense(page, "9.25", "Interrupted receipt")).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const [saved] = await receipts(page);

  // A fresh context receives only the durable receipt, without the SDK's cache.
  const context = await browser.newContext();
  try {
    const other = await context.newPage();
    await other.addInitScript((saved) => {
      localStorage.setItem(`sophos-pending-save:${saved.uid}:${saved.id}`, JSON.stringify(saved));
    }, saved);
    await openApp(other, uid);
    await expect.poll(async () => (await receipts(other)).length).toBe(0);
    await other.evaluate(async (saved) => {
      const {db, doc, getDocFromServer, setDoc} = window.testFirestore;
      const snapshot = await getDocFromServer(doc(db, saved.path));
      const entries = snapshot.data().entries.map(entry => ({...entry, description: "Edited after sync"}));
      await setDoc(doc(db, saved.path), {entries});
      localStorage.setItem(`sophos-pending-save:${saved.uid}:${saved.id}`, JSON.stringify(saved));
      window.dispatchEvent(new StorageEvent("storage"));
    }, saved);
    await expect.poll(async () => (await receipts(other)).length).toBe(0);
    const ledger = await remoteDocument(other, uid, saved.path.split(`users/${uid}/`).pop());
    expect(ledger.fields.entries.arrayValue.values).toHaveLength(1);
    const fields = ledger.fields.entries.arrayValue.values[0].mapValue.fields;
    expect(fields.description.stringValue).toBe("Edited after sync");
    expect(fields.date.timestampValue).toBeTruthy();
  } finally {
    await context.close();
  }
});

test("moving an offline transaction between months remains atomic after reload", async ({ page }) => {
  const uid = `move-${Date.now()}`;
  await openApp(page, uid);
  await offline(page);
  await (await fillExpense(page, "17.50", "Move queued expense")).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const [saved] = await receipts(page);
  await page.getByRole("region", { name: /Today’s activity/ }).getByRole("button", { name: /Move queued expense/ }).click();
  const sheet = page.getByRole("dialog", { name: "Edit entry" });
  await pickDate(page, sheet.getByRole("radio", { name: "Pick a date" }), "2025-02-15");
  await sheet.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(async () => (await receipts(page)).length).toBe(0);
  await expect(page.getByText("Move queued expense", { exact: true })).toHaveCount(0);
  await page.reload();
  await online(page);
  await page.evaluate(async () => {
    const {db, waitForPendingWrites} = window.testFirestore;
    await waitForPendingWrites(db);
  });
  const oldLedger = await remoteDocument(page, uid, saved.path.split(`users/${uid}/`).pop());
  expect(oldLedger.fields.entries.arrayValue.values ?? []).toHaveLength(0);
  const movedLedger = await remoteDocument(page, uid, "transactions/2025-02");
  expect(movedLedger.fields.entries.arrayValue.values).toHaveLength(1);
  expect(movedLedger.fields.entries.arrayValue.values[0].mapValue.fields.id.stringValue).toBe(saved.id);
});

test("assistant and calendar changes are stored, edited, and removed in Firestore", async ({ page }) => {
  const uid = `assistant-${Date.now()}`;
  const now = new Date();
  const today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
  const blank = {
    entity: null, target: null, targetDate: null, title: null, amount: null, transactionType: null, category: null, date: null, time: null, endDate: null, endTime: null,
    note: null, location: null, repeat: null, repeatInterval: 1, repeatWeekdays: [], repeatUntil: null, reminderMinutes: null, addToToday: false,
    durationMinutes: null, question: null,
  };
  let actions = [];
  await page.route("**/assistant", (route) => route.fulfill({
    headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" },
    json: { result: { transcript: "test", actions } },
  }));
  const run = async (next) => {
    actions = next.map((action) => ({ ...blank, ...action }));
    await nav(page).getByRole("button", { name: "New entry", exact: true }).click();
    await page.getByRole("menuitem", { name: "Voice assistant" }).click();
    // Without a microphone the assistant falls back to typing.
    await page.getByRole("textbox", { name: "Type a request" }).fill("test");
    await page.getByRole("button", { name: "Send" }).click();
    await page.getByRole("button", { name: /^Save/ }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  const stored = async (name) => ((await remoteDocument(page, uid, name))?.documents ?? []).map((item) => item.fields);

  await openApp(page, uid);
  await run([
    { kind: "transaction_add", title: "Kopi", amount: 4, transactionType: "Expense", category: "Food", date: today },
    { kind: "task_add", title: "Pay rent", date: today, time: "23:59", addToToday: true },
    { kind: "event_add", title: "Yoga", date: today, time: "23:00", repeat: "daily", reminderMinutes: 0 },
  ]);
  await expect.poll(async () => (await stored("events")).length).toBe(1);
  const [event] = await stored("events");
  expect(event.start.stringValue).toBe(`${today}T23:00`);
  expect(event.lastDay.stringValue).toBe("9999-12-31");
  expect(event.nextReminderAt.timestampValue).toBeTruthy();
  // A task's nextReminderAt is owned by the promoteDueSoonTaskToToday trigger, which the emulator does not run.
  await expect.poll(async () => (await stored("tasks"))[0]?.dueTime?.stringValue).toBe("23:59");
  await expect.poll(async () => (await stored("transactions"))[0]?.entries.arrayValue.values.length).toBe(1);

  await run([
    { kind: "transaction_update", target: "kopi", amount: 5.5 },
    { kind: "task_update", target: "pay rent", time: "23:58" },
    { kind: "event_update", target: "yoga", time: "22:00" },
  ]);
  await expect.poll(async () => (await stored("events")).map((item) => item.start.stringValue.slice(11)).sort()).toEqual(["22:00", "23:00"]);
  await expect.poll(async () => (await stored("transactions"))[0].entries.arrayValue.values.map((item) => item.mapValue.fields.amount.doubleValue)).toEqual([5.5]);
  await expect.poll(async () => (await stored("tasks"))[0].dueTime.stringValue).toBe("23:58");

  await run([
    { kind: "task_complete", target: "pay rent" },
    { kind: "delete", entity: "transaction", target: "kopi" },
  ]);
  await expect.poll(async () => (await stored("tasks"))[0].status.stringValue).toBe("completed");
  await expect.poll(async () => (await stored("transactions"))[0]?.entries?.arrayValue?.values?.length ?? 0).toBe(0);
});
