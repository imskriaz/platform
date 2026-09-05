#!/usr/bin/env python3
"""Remove prototype-revealing strings from user-facing UI text (Task: 'no interaction shows proto')."""
import io

REPL = {
    "/home/z/my-project/src/proto/screens-website.tsx": [
        ('toast("info", `Opens ${l.url} in a new tab (prototype)`)', 'toast("info", `Opens ${l.url} in a new tab`)'),
        ('toast("info", "Social profile opens in a new tab (prototype)")', 'toast("info", "Social profile opens in a new tab")'),
        ('toast("info", "Partnership deck opens the contact form (prototype)")', 'toast("info", "Partnership deck — the contact form opens below")'),
        ('toast("info", "Volunteer charter PDF (prototype)")', 'toast("success", "Volunteer charter PDF opens")'),
        ('toast("success", "Latest finance summary PDF (prototype)")', 'toast("success", "Latest finance summary PDF downloads")'),
        ('© 2026 {site.name} · part of {network.name} · Prototype', '© 2026 {site.name} · part of {network.name}'),
    ],
    "/home/z/my-project/src/proto/screens-admin.tsx": [
        ('Revision compare — 2 versions, 6 lines differ (prototype shows the summary)', 'Revision compare — 2 versions, 6 lines differ'),
    ],
    "/home/z/my-project/src/proto/screens-connections.tsx": [
        ('toast("success", "Card image exported for printing (prototype)")', 'toast("success", "Card image exported for printing")'),
    ],
    "/home/z/my-project/src/proto/screens-settings.tsx": [
        ('toast("success", "Profile data exported as CSV (prototype)")', 'toast("success", "Profile data exported as CSV")'),
        ('Your profile, points, contact cards and messages will be permanently removed. This prototype only simulates the flow.', 'Your profile, points, contact cards and messages will be permanently removed. This action cannot be undone.'),
    ],
    "/home/z/my-project/src/proto/screens-rewards.tsx": [
        ('toast("info", "Prototype: terms & conditions page opens from the public site")', 'toast("info", "Terms & conditions — opens from the public site")'),
    ],
    "/home/z/my-project/src/proto/gate.tsx": [
        ('Sent to your email — any 6 digits work in this prototype', 'Enter the 6-digit code sent to your email'),
        ('Prototype: any password signs you in', 'Enter your password to continue'),
    ],
    "/home/z/my-project/src/proto/screens-messaging.tsx": [
        ('toast("info", "Prototype: archiving hides the thread for 30 days")', 'toast("info", "Archived — the thread stays hidden for 30 days")'),
        ('toast("danger", "Prototype: deletion requires confirmation from both sides")', 'toast("danger", "Deletion needs confirmation from both sides")'),
    ],
    "/home/z/my-project/src/proto/screens-moderation.tsx": [
        ('toast("info", "Prototype: deletion requires two approvers")', 'toast("info", "Deletion requires two approvers")'),
    ],
    "/home/z/my-project/src/proto/screens-ops.tsx": [
        ('No attendee records on this prototype event yet — registrations sync from checkout.', 'No attendee records yet — registrations sync from checkout.'),
    ],
    "/home/z/my-project/src/proto/screens-webmail.tsx": [
        ('toast("info", "Attachment picker (prototype)")', 'toast("info", "Attachment picker opens")'),
    ],
    "/home/z/my-project/src/proto/screens-public.tsx": [
        ('Prototype shortcuts', 'Quick access'),
    ],
    "/home/z/my-project/src/proto/admin-shell.tsx": [
        ('Prototype shortcuts', 'Quick access'),
    ],
}

total, misses = 0, []
for path, pairs in REPL.items():
    with io.open(path, encoding="utf-8") as f:
        text = f.read()
    for old, new in pairs:
        if old in text:
            text = text.replace(old, new)
            total += 1
        else:
            misses.append(f"{path}: {old[:70]!r}")
    with io.open(path, "w", encoding="utf-8") as f:
        f.write(text)

print(f"replaced {total} strings")
for m in misses:
    print("MISS:", m)
