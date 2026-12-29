/* global firebase, importScripts */
/* Sophos push worker: shows due-soon task reminders sent through Firebase
 * Cloud Messaging while the app is closed or in the background. Registered by
 * src/lib/taskReminders.ts. Keep the SDK version in step with package.json. */
importScripts("https://www.gstatic.com/firebasejs/12.0.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/12.0.0/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "YOUR_FIREBASE_API_KEY",
  authDomain: "your-project-id.firebaseapp.com",
  projectId: "your-project-id",
  storageBucket: "your-project-id.firebasestorage.app",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID",
});

// Messages carry a notification payload, so the SDK displays them and opens
// the message's link when the notification is tapped.
firebase.messaging();

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
