#!/usr/bin/env python3
"""Fix corrupted Tailwind arbitrary-value grid classes: grid-cols-inmax( -> grid-cols-[minmax("""
import pathlib, re

root = pathlib.Path("/home/z/my-project/src")
broken = re.compile(r"grid-cols-inmax\(")
changed = []
for p in root.rglob("*.tsx"):
    text = p.read_text(encoding="utf-8")
    if "grid-cols-inmax(" in text:
        new = text.replace("grid-cols-inmax(", "grid-cols-[minmax(")
        p.write_text(new, encoding="utf-8")
        changed.append((str(p), text.count("grid-cols-inmax(")))

print("fixed files:")
for f, n in changed:
    print(f"  {f}: {n} occurrence(s)")

# verify
left = 0
for p in root.rglob("*.tsx"):
    left += p.read_text(encoding="utf-8").count("grid-cols-inmax(")
print(f"remaining broken: {left}")
assert left == 0, "still broken!"
