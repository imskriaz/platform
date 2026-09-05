import io

P = "/home/z/my-project/src/proto/screens-detail.tsx"
with io.open(P, "r", encoding="utf-8") as f:
    lines = f.read().splitlines()

target = None
for i, l in enumerate(lines):
    if l.strip().startswith("},") and "organizerId]);" in l and not l.strip().startswith("}, ["):
        target = i
        print("found malformed deps at line", i + 1, ":", repr(l))

if target is not None:
    lines[target] = "  }, [memberList, organizerId]);"
    with io.open(P, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    with io.open(P, "r", encoding="utf-8") as f:
        print("post-write line:", repr(f.read().splitlines()[target]))
else:
    print("no malformed deps found — checking current line 320:", repr(lines[319]))
