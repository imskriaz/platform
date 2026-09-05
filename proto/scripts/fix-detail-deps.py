import io

P = "/home/z/my-project/src/proto/screens-detail.tsx"
with io.open(P, "r", encoding="utf-8") as f:
    src = f.read()

bad = "}, emberList, organizerId]);"
good = "}, [memberList, organizerId]);"
count = src.count(bad)
print("occurrences of malformed deps:", count)
if count:
    src = src.replace(bad, good)
    with io.open(P, "w", encoding="utf-8") as f:
        f.write(src)
    print("rewritten")
with io.open(P, "r", encoding="utf-8") as f:
    check = f.read()
print("still bad?", bad in check)
print("line 320 is:", [l for i, l in enumerate(check.splitlines(), 1) if i == 320])
