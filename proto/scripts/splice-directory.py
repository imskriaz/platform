#!/usr/bin/env python3
"""Splice the new advanced DirectoryBody into screens-hub.tsx (replaces lines 24-159)."""
import io

SRC = "/home/z/my-project/src/proto/screens-hub.tsx"
BLOCK = "/home/z/my-project/scripts/dir-block.txt"

with io.open(SRC, encoding="utf-8") as f:
    lines = f.readlines()
with io.open(BLOCK, encoding="utf-8") as f:
    block = f.read()

# sanity: verify boundaries
assert lines[23].startswith("const BATCHES"), f"line 24 mismatch: {lines[23][:60]!r}"
assert lines[27].startswith("export function DirectoryBody"), f"line 28 mismatch: {lines[27][:60]!r}"
assert lines[158].rstrip() == "}", f"line 159 mismatch: {lines[158][:60]!r}"
assert lines[160].startswith("/* ==="), f"line 161 mismatch: {lines[160][:60]!r}"

new = lines[:23] + [block] + lines[159:]
with io.open(SRC, "w", encoding="utf-8") as f:
    f.writelines(new)
print("spliced OK — new line count:", len(open(SRC).readlines()))
