#!/usr/bin/env python3
"""Diagnose store.tsx line state."""
import pathlib

p = pathlib.Path("/home/z/my-project/src/proto/store.tsx")
lines = p.read_text(encoding="utf-8").split("\n")
print("total lines:", len(lines))
for i, ln in enumerate(lines):
    if "setMeetingList" in ln and "useState" in ln:
        print(f"line {i+1}: {ln!r}")
# also search any line with 'eetingList'
for i, ln in enumerate(lines):
    if "eetingList" in ln and "useState" not in ln:
        print(f"ref line {i+1}: {ln[:60]!r}")
