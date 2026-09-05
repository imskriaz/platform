#!/usr/bin/env python3
import io
REPL = {
    "/home/z/my-project/src/proto/admin-shell.tsx": [
        ('Alumni Platform prototype · every screen shares one design system', 'Alumni Platform admin · every screen shares one design system'),
    ],
    "/home/z/my-project/src/proto/screens-modules-admin.tsx": [
        ('New course composer opens the lesson builder — prototype step 2', 'New course composer opens the lesson builder'),
        ('Campaign builder: pick placement, audience and budget — prototype step 2', 'Campaign builder: pick placement, audience and budget'),
    ],
    "/home/z/my-project/src/proto/ui.tsx": [
        ('or switch persona in the prototype toolbar to preview it.', 'or switch persona from the account menu to preview it.'),
    ],
}
total, misses = 0, []
for path, pairs in REPL.items():
    text = io.open(path, encoding="utf-8").read()
    for old, new in pairs:
        if old in text:
            text = text.replace(old, new); total += 1
        else:
            misses.append(f"{path}: {old[:60]!r}")
    io.open(path, "w", encoding="utf-8").write(text)
print(f"replaced {total}")
for m in misses: print("MISS:", m)
