import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import * as React from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import * as icons from "lucide-react";
import ts from "typescript";
import { Button } from "../../../../core/ui/src/primitives.tsx";
import { cn } from "../../../../core/ui/src/utils.ts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../../../core/ui/src/tabs.tsx";
import { messageTranslator } from "../../lib/messageTranslator.ts";
import { formatNotificationTime } from "./model.ts";

const centerURL = new URL("./NotificationCenter.tsx", import.meta.url);
const pageURL = new URL("./NotificationsPage.tsx", import.meta.url);
const chromeURL = new URL("../SiteChrome.tsx", import.meta.url);
const itemsURL = new URL("./NotificationItems.tsx", import.meta.url);
const english = messageTranslator();

test("formats compact notification timestamps without exposing implementation detail", () => {
  const now = Date.parse("2026-08-21T12:00:00.000Z");
  assert.equal(
    formatNotificationTime("2026-08-21T11:59:30.000Z", "en", english, now),
    "Just now",
  );
  assert.equal(
    formatNotificationTime("2026-08-21T11:30:00.000Z", "en", english, now),
    "30m ago",
  );
  assert.equal(
    formatNotificationTime("2026-08-19T12:00:00.000Z", "en", english, now),
    "2d ago",
  );
  assert.equal(
    formatNotificationTime("2026-08-19T12:00:00.000Z", "en", english),
    "Aug 19",
  );
});

const messages: Record<string, string[]> = {
  Notifications: ['বিজ্ঞপ্তি'], 'Updates that need your attention.': ['যে আপডেটগুলো আপনার মনোযোগ চায়।'],
  'Updating…': ['আপডেট হচ্ছে…'], 'Mark all as read': ['সবগুলো পঠিত করুন'], 'Mark all read': ['সব পঠিত করুন'],
  'Notification filters': ['বিজ্ঞপ্তির ফিল্টার'], All: ['সব'], Unread: ['অপঠিত'], Archived: ['আর্কাইভকৃত'],
  'Notification pages': ['বিজ্ঞপ্তির পৃষ্ঠা'], Previous: ['পূর্ববর্তী'], Next: ['পরবর্তী'], 'Page {number}': ['পৃষ্ঠা {number}'],
  'No archived notifications.': ['আর্কাইভে কোনো বিজ্ঞপ্তি নেই।'], 'No unread notifications.': ['কোনো অপঠিত বিজ্ঞপ্তি নেই।'],
  'Notifications you archive will appear here.': ['আর্কাইভ করা বিজ্ঞপ্তি এখানে দেখা যাবে।'], 'You have read every notification.': ['আপনি সব বিজ্ঞপ্তি পড়েছেন।'],
  'Loading notifications': ['বিজ্ঞপ্তি লোড হচ্ছে'], 'Notifications could not load.': ['বিজ্ঞপ্তি লোড করা যায়নি।'],
  'Try again': ['আবার চেষ্টা করুন'], 'You’re all caught up.': ['আপনি সব আপডেট দেখেছেন।'], 'New updates will appear here.': ['নতুন আপডেট এখানে দেখা যাবে।'],
  'Updates may be delayed.': ['আপডেট আসতে দেরি হতে পারে।'], 'That change could not be saved. Try again.': ['পরিবর্তনটি সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।'],
  'Unread notification.': ['অপঠিত বিজ্ঞপ্তি।'], 'Mark unread': ['অপঠিত করুন'], 'Mark read': ['পঠিত করুন'], Archive: ['আর্কাইভ করুন'],
  'Notifications, {count} unread': ['বিজ্ঞপ্তি, {count}টি অপঠিত'], 'View all notifications': ['সব বিজ্ঞপ্তি দেখুন'],
  Recently: ['সম্প্রতি'], 'Just now': ['এইমাত্র'], '{count}m ago': ['{count} মিনিট আগে'], '{count}h ago': ['{count} ঘণ্টা আগে'], '{count}d ago': ['{count} দিন আগে'],
};
const bangla = messageTranslator({ locale: 'bn', text_domain: 'platform', plural_forms: 'nplurals=2; plural=(n != 1);', messages });

test('notification times use the owning Language for messages, numbers and calendar dates', () => {
  const now = Date.parse('2026-08-21T12:00:00Z');
  assert.equal(formatNotificationTime('invalid', 'bn', bangla, now), 'সম্প্রতি');
  assert.equal(formatNotificationTime('2026-08-21T12:01:00Z', 'bn', bangla, now), 'এইমাত্র');
  assert.equal(formatNotificationTime('2026-08-21T11:30:00Z', 'bn', bangla, now), '৩০ মিনিট আগে');
  assert.equal(formatNotificationTime('2026-08-21T10:00:00Z', 'bn', bangla, now), '২ ঘণ্টা আগে');
  assert.equal(formatNotificationTime('2026-08-19T12:00:00Z', 'bn', bangla, now), '২ দিন আগে');
  for (const current of [undefined, now]) assert.equal(formatNotificationTime('2026-08-01T12:00:00Z', 'bn', bangla, current),
    new Intl.DateTimeFormat('bn', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date('2026-08-01T12:00:00Z')));
});

type View = (props: Record<string, unknown>) => React.ReactElement;
async function loadView(url: URL, dependencies: Record<string, unknown>): Promise<Record<string, View>> {
  const compiled = ts.transpileModule(await readFile(url, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const loaded = { exports: {} as Record<string, View> };
  const execute = vm.runInNewContext(`(function(require,module,exports){${compiled}\n})`) as
    (require: (name: string) => unknown, module: typeof loaded, exports: typeof loaded.exports) => void;
  execute((name) => dependencies[name] ?? assert.fail(`Unexpected dependency ${name}`), loaded, loaded.exports);
  return loaded.exports;
}
const sharedDependencies = { react: React, 'react/jsx-runtime': jsxRuntime, 'lucide-react': icons,
  '@platform/ui': { Button, cn, Tabs, TabsContent, TabsList, TabsTrigger }, './model': { formatNotificationTime } };
const notification = { id: '1', title: 'An authored title', body: 'Private authored body', status: 'unread',
  action_path: '/me', created_at: '2026-08-19T12:00:00Z', revision: 'revision' };

test('real notification rows translate every state without translating private authored content', async () => {
  const { NotificationItems } = await loadView(itemsURL, sharedDependencies);
  const render = (changes: Record<string, unknown>) => renderToStaticMarkup(React.createElement(NotificationItems!, {
    locale: 'bn', translate: bangla, error: undefined, isLoading: false, items: [], onActivate() {}, onRetry() {}, onStateChange() {}, ...changes,
  }));
  assert.match(render({ isLoading: true }), /aria-label="বিজ্ঞপ্তি লোড হচ্ছে" aria-busy="true"/u);
  const failed = render({ error: new Error('Offline') });
  assert.ok(failed.includes('বিজ্ঞপ্তি লোড করা যায়নি।') && failed.includes('আবার চেষ্টা করুন'));
  assert.ok(render({}).includes('আপনি সব আপডেট দেখেছেন।'));
  const populated = render({ items: [notification], error: new Error('Stale'), mutationError: new Error('Conflict'), pendingId: '1' });
  for (const text of ['আপডেট আসতে দেরি হতে পারে।', 'পরিবর্তনটি সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।', 'অপঠিত বিজ্ঞপ্তি।', 'পঠিত করুন', 'আর্কাইভ করুন', notification.title, notification.body]) assert.ok(populated.includes(text), text);
  assert.match(populated, /aria-label="পঠিত করুন"[^>]*disabled=""/u);
  assert.match(populated, /aria-label="আর্কাইভ করুন"[^>]*disabled=""/u);
  assert.ok(render({ items: [{ ...notification, status: 'read' }] }).includes('অপঠিত করুন'));
  assert.ok(!render({ items: [{ ...notification, status: 'archived' }] }).includes('aria-label="আর্কাইভ করুন"'));
  for (const markup of [failed, populated]) assert.doesNotMatch(markup, /(?:bg-white|border-(?:red|amber|slate)-|sm:h-9|sm:w-9)/u);
  assert.match(populated, /var\(--warning-surface\)/u);
  assert.match(populated, /var\(--danger-surface\)/u);
});

test('the rendered full inbox uses public translations and stable real tabs for each filter', async () => {
  const { NotificationItems } = await loadView(itemsURL, sharedDependencies);
  for (const filter of ['inbox', 'unread', 'archived']) {
    let state = 0;
    const { NotificationsPage } = await loadView(pageURL, { ...sharedDependencies,
      react: { ...React, useState: () => [state++ === 0 ? filter : [undefined, '2'], () => {}] },
      '@platform/api-client': { ApiError: Error, useNotifications: () => ({ data: { items: [], next_before_id: '3', unread_through_id: '1' }, refetch() {} }),
        useUpdateNotificationState: () => ({ reset() {} }), useMarkAllNotificationsRead: () => ({ isPending: filter === 'inbox' }) },
      'react-router': { useNavigate: () => () => {} }, '@/components/LoginRedirect': { LoginRedirect: () => null },
      '@/components/SiteChrome': { SitePageChrome: ({ children }: { children: React.ReactNode }) => children },
      '@/themes/useSiteTheme': { useSiteTheme: () => ({ Page: ({ title, description, action, children }: { title: string; description: string; action: React.ReactNode; children: React.ReactNode }) => React.createElement('main', null, React.createElement('h1', null, title), description, action, children) }) },
      '@/components/SitePathProvider': { useSiteHref: () => (path: string) => path },
      '@/components/PublicLocalization': { usePublicLocalization: () => ({ locale: 'bn', translate: bangla }) }, './NotificationItems': { NotificationItems },
    });
    const markup = renderToStaticMarkup(React.createElement(NotificationsPage!));
    for (const text of ['বিজ্ঞপ্তি', 'বিজ্ঞপ্তির ফিল্টার', 'অপঠিত', 'আর্কাইভকৃত', 'বিজ্ঞপ্তির পৃষ্ঠা', 'পূর্ববর্তী', 'পরবর্তী', 'পৃষ্ঠা 2']) assert.ok(markup.includes(text), text);
    assert.equal((markup.match(/role="tabpanel"/gu) ?? []).length, 3);
    assert.equal((markup.match(/role="tab"/gu) ?? []).length, 3);
    assert.ok(markup.includes(filter === 'archived' ? 'আর্কাইভে কোনো বিজ্ঞপ্তি নেই।' : filter === 'unread' ? 'কোনো অপঠিত বিজ্ঞপ্তি নেই।' : 'আপনি সব আপডেট দেখেছেন।'));
    assert.ok(markup.includes(filter === 'inbox' ? 'আপডেট হচ্ছে…' : 'সবগুলো পঠিত করুন'));
    assert.doesNotMatch(markup, /bg-white|border-slate|text-slate/u);
  }
});

test('public and Admin notification centers use their owning translation and locale', async () => {
  const { NotificationItems } = await loadView(itemsURL, sharedDependencies);
  const container = ({ children }: { children: React.ReactNode }) => React.createElement('div', null, children);
  const { NotificationCenter } = await loadView(centerURL, { ...sharedDependencies,
    '@platform/ui': { Button, cn, Popover: container, PopoverTrigger: container, PopoverContent: ({ children, ...props }: React.HTMLAttributes<HTMLDivElement>) => React.createElement('div', props, children) },
    '@platform/api-client': { useNotifications: () => ({ data: { unread_count: 1, unread_through_id: '1', items: [notification] }, refetch() {} }),
      useUpdateNotificationState: () => ({}), useMarkAllNotificationsRead: () => ({ isPending: true }) },
    'react-router': { useNavigate: () => () => {} },
    '@/components/SitePathProvider': { useSiteHref: () => (path: string) => path, SiteLink: (props: React.AnchorHTMLAttributes<HTMLAnchorElement>) => React.createElement('a', props) },
    '@/components/PublicLocalization': { usePublicLocalization: () => ({ locale: 'bn', translate: bangla }) }, './NotificationItems': { NotificationItems },
  });
  const publicMarkup = renderToStaticMarkup(React.createElement(NotificationCenter!));
  for (const text of ['বিজ্ঞপ্তি, 1টি অপঠিত', 'আপডেট হচ্ছে…', 'সব বিজ্ঞপ্তি দেখুন', notification.title, notification.body,
    new Intl.DateTimeFormat('bn', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(notification.created_at))]) assert.ok(publicMarkup.includes(text), text);
  const adminMarkup = renderToStaticMarkup(React.createElement(NotificationCenter!, { admin: true, locale: 'en', translate: english }));
  for (const text of ['Notifications, 1 unread', 'Updating…', 'View all notifications', 'Aug 19']) assert.ok(adminMarkup.includes(text), text);
  assert.doesNotMatch(adminMarkup, /text-\[#|hover:bg-\[#|bg-red-|text-white/u);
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
