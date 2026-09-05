#!/usr/bin/env python3
"""Scan proto screens for <Btn>/<button> without onClick handlers (dead buttons)."""
import re, glob, os

os.chdir("/home/z/my-project")
files = sorted(glob.glob("src/proto/*.tsx"))
issues = []

for path in files:
    src = open(path).read()
    # find multi-line <Btn ...> or <button ...> opening tags
    for m in re.finditer(r"<(Btn|button)\b", src):
        tag = m.group(1)
        # look at the full element region (tag start -> 600 chars) to catch onClick on later lines
        region = src[m.start(): m.start() + 600]
        # stop region at the closing of this element
        cut = min([p for p in [region.find("</Btn>"), region.find("</button>"), region.find("\n<")] if p != -1] or [600])
        region = region[:cut]
        line = src[: m.start()].count("\n") + 1
        has_onclick = "onClick" in region
        has_disabled = "disabled" in region
        is_submit = 'type="submit"' in region
        if "<LinkBtn" in src[max(0, m.start()-6):m.start()+2]:
            continue
        if not has_onclick and not has_disabled and not is_submit:
            snippet = src[m.start():m.start()+130].replace("\n", " ")[:120]
            issues.append(f"{path}:{line} <{tag}> {snippet}")

print(f"{len(issues)} buttons without handlers:")
for i in issues:
    print(" ", i)
