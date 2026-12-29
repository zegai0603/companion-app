import { expect } from "@playwright/test";
import process from "node:process";

export const emulator = process.env.FIRESTORE_EMULATOR_HOST;
const project = "demo-sophos";
const [host, port] = (emulator ?? "").split(":");

/** Opens the real dashboard for a test user, with Firestore pointed at the emulator. */
export const openDashboard = async (page, uid) => {
  await page.route("**/src/firebaseConfig.js", async (route) => {
    const source = await (await route.fetch()).text();
    const appModule = source.match(/from "([^"]*firebase_app[^"]*)"/)[1];
    const firestoreModule = source.match(/from "([^"]*firebase_firestore[^"]*)"/)[1];
    await route.fulfill({
      contentType: "text/javascript",
      body: `
        import { initializeApp } from '${appModule}';
        import { getFirestore, connectFirestoreEmulator, disableNetwork, enableNetwork, doc, setDoc, Timestamp } from '${firestoreModule}';
        export const app = initializeApp({ projectId: '${project}', apiKey: 'test', appId: 'test' });
        export const db = getFirestore(app);
        connectFirestoreEmulator(db, '${host}', ${Number(port)});
        export const auth = {
          currentUser: { uid: '${uid}' },
          onAuthStateChanged(callback) {
            queueMicrotask(() => callback(auth.currentUser));
            return () => {};
          },
        };
        window.testFirestore = { db, disableNetwork, enableNetwork, doc, setDoc, Timestamp };
      `,
    });
  });
  await page.goto("/dashboard");
  await expect(page.getByRole("button", { name: "Money" }).or(page.getByRole("link", { name: "Money" })).or(page.getByRole("tab", { name: "Money" })).first()).toBeVisible();
  // Let the rule subscription attach before the test writes a rule.
  await page.waitForTimeout(1500);
};

export const readDocument = async (page, uid, path) => {
  const response = await page.request.get(
    `http://${emulator}/v1/projects/${project}/databases/(default)/documents/users/${uid}/${path}`
  );
  return response.ok() ? response.json() : null;
};
