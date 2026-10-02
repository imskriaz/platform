import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { formatNotificationTime } from "./model.ts";

const centerURL = new URL("./NotificationCenter.tsx", import.meta.url);
const pageURL = new URL("./NotificationsPage.tsx", import.meta.url);
const chromeURL = new URL("../SiteChrome.tsx", import.meta.url);

test("formats compact notification timestamps without exposing implementation detail", () => {
  const now = Date.parse("2026-08-21T12:00:00.000Z");
  assert.equal(
    formatNotificationTime("2026-08-21T11:59:30.000Z", now),
    "Just now",
  );
  assert.equal(
    formatNotificationTime("2026-08-21T11:30:00.000Z", now),
    "30m ago",
  );
  assert.equal(
    formatNotificationTime("2026-08-19T12:00:00.000Z", now),
    "2d ago",
  );
  assert.equal(
    formatNotificationTime("2026-08-19T12:00:00.000Z"),
    "Aug 19",
  );
});

test("keeps the notification center compact, explicit, and signed-in only", async () => {
  const [center, chrome] = await Promise.all([
    readFile(centerURL, "utf8"),
    readFile(chromeURL, "utf8"),
  ]);
  assert.match(center, /limit: 5/);
  assert.match(center, /View all notifications/);
  assert.match(center, /data-notification-popover/);
  assert.match(center, /99\+/);
  assert.match(
    center,
    /mutateAsync[\s\S]*\.catch\(\(\) => undefined\)[\s\S]*navigate\(siteHref/u,
  );
  assert.match(
    chrome,
    /notification=\{userDisplayName \? <NotificationCenter \/> : undefined\}/,
  );
});

test("offers focused inbox filters and secondary archive controls on the full page", async () => {
  const page = await readFile(pageURL, "utf8");
  assert.match(page, /label:\s*["']All["']/);
  assert.match(page, /label:\s*["']Unread["']/);
  assert.match(page, /label:\s*["']Archived["']/);
  assert.match(page, /Mark all as read/);
  assert.match(page, /onStateChange=\{changeState\}/);
  assert.match(page, /No archived notifications\./u);
  assert.match(page, /No unread notifications\./u);
  assert.match(
    page,
    /mutateAsync[\s\S]*\.catch\(\(\) => undefined\)[\s\S]*navigate\(siteHref/u,
  );
});
