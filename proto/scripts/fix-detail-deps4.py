import io

P = "/home/z/my-project/src/proto/screens-detail.tsx"
with io.open(P, "rb") as f:
    data = f.read()
lines = data.split(b"\n")
for i, l in enumerate(lines):
    if b"emberList" in l and l.strip().startswith(b"},"):
        print("line", i + 1, "bytes:", l)
        print("hex :", l.hex())
        # rebuild clean
        lines[i] = b"  }, [memberList, organizerId]);"
with io.open(P, "wb") as f:
    f.write(b"\n".join(lines))
with io.open(P, "rb") as f:
    check = f.read()
print("emberList in file now:", b"emberList" in check.replace(b"memberList", b""))
