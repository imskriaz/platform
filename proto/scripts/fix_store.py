#!/usr/bin/env python3
"""Fix corrupted store.tsx meetingList declaration (defensive idempotent)."""
import pathlib

p = pathlib.Path("/home/z/my-project/src/proto/store.tsx")
raw = p.read_bytes()
bad = b"const eetingList, setMeetingList] = useState(seedMeetings);"
good = b"const [meetingList, setMeetingList] = useState(seedMeetings);"
if bad in raw:
    p.write_bytes(raw.replace(bad, good))
    print("replaced broken declaration")
else:
    print("pattern not present (already fixed or changed)")
# verify
raw2 = p.read_bytes()
print("verify bad still present:", bad in raw2)
print("verify good present:", good in raw2)
print("line 404 bytes:", raw2.split(b"\n")[403][:70])
