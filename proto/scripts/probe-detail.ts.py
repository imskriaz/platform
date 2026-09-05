import io

P = "/home/z/my-project/src/proto/screens-detail.tsx"
with io.open(P, "r", encoding="utf-8") as f:
    src = f.read()

marker = "/*MARKER123*/"
if marker in src:
    src2 = src.replace(marker + "\n", "")
    print("marker existed -> removing")
else:
    src2 = marker + "\n" + src
    print("marker missing -> adding")

with io.open(P, "w", encoding="utf-8") as f:
    f.write(src2)

import os
print("flushed size:", os.path.getsize(P))
with io.open(P, "r", encoding="utf-8") as f:
    first = f.read()[:40]
print("first 40 chars:", repr(first))
