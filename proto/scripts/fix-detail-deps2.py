import io

P = "/home/z/my-project/src/proto/screens-detail.tsx"
with io.open(P, "r", encoding="utf-8") as f:
    lines = f.read().splitlines()
line = lines[319]
print("repr:", repr(line))
print("len:", len(line))
for i, ch in enumerate(line):
    if ord(ch) > 126:
        print(f"non-ascii at {i}: U+{ord(ch):04X}")
# fix by index regardless
lines[319] = "  }, [memberList, organizerId]);"
with io.open(P, "w", encoding="utf-8") as f:
    f.write("\n".join(lines) + "\n")
with io.open(P, "r", encoding="utf-8") as f:
    print("after:", repr(f.read().splitlines()[319]))
