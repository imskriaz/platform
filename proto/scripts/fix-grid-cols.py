import io, re

FIXES = [
    # (file, old, new) — add grid-cols-1 before the lg: template
    ("src/proto/screens-webmail.tsx",
     'className="grid gap-5 lg:grid-cols-[190px_minmax(0,340px)_minmax(0,1fr)]"',
     'className="grid grid-cols-1 gap-5 lg:grid-cols-[190px_minmax(0,340px)_minmax(0,1fr)]"'),
    ("src/proto/screens-connections.tsx",
     'className="grid gap-6 lg:grid-cols-[minmax(0,420px)_1fr]"',
     'className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,420px)_1fr]"'),
    ("src/proto/screens-settings.tsx",
     'className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]"',
     'className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_minmax(0,1fr)]"'),
    ("src/proto/screens-rewards.tsx",
     'className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]"',
     'className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]"'),
    ("src/proto/screens-rewards.tsx",
     'className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]"',
     'className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]"'),
    ("src/proto/screens-detail.tsx",
     'className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]"',
     'className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]"'),
    ("src/proto/screens-website.tsx",
     'className="relative grid gap-8 p-7 sm:p-10 lg:grid-cols-[1.25fr_1fr] lg:p-12"',
     'className="relative grid grid-cols-1 gap-8 p-7 sm:p-10 lg:grid-cols-[1.25fr_1fr] lg:p-12"'),
    ("src/proto/screens-website.tsx",
     '<section className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">',
     '<section className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">'),
    ("src/proto/screens-website.tsx",
     'className="grid gap-6 lg:grid-cols-[1.2fr_1fr]"',
     'className="grid grid-cols-1 gap-6 lg:grid-cols-[1.2fr_1fr]"'),
    ("src/proto/screens-website.tsx",
     'className="grid gap-4 lg:grid-cols-3"',
     'className="grid grid-cols-1 gap-4 lg:grid-cols-3"'),
]

for path, old, new in FIXES:
    with io.open(path, "r", encoding="utf-8") as f:
        s = f.read()
    if old in s:
        count = s.count(old)
        s = s.replace(old, new)
        with io.open(path, "w", encoding="utf-8") as f:
            f.write(s)
        print(f"FIXED {path} x{count}")
    else:
        print(f"NOT FOUND in {path}: {old[:60]}...")
