#!/usr/bin/env python3
"""Insert BUTEX sync mutations into store.tsx before the realtime notifications block."""
import io

path = "/home/z/my-project/src/proto/store.tsx"
src = io.open(path, encoding="utf-8").read()

anchor = src.find("/* ---------- realtime notifications")
assert anchor > 0, "anchor not found"

insertion = '''  /* ---------- campus results & BUTEX sync (admin-only pipeline) ---------- */

  const patchSyncRun = useCallback((id: string, patch: Partial<SyncRun>) => {
    setSyncRuns((list) => list.map((r) => r.id === id ? { ...r, ...patch } : r));
  }, []);

  const pushSyncRun = useCallback((run: SyncRun) => {
    setSyncRuns((list) => [run, ...list]);
  }, []);

  /** resolve a single parsed row in review -- accept promotes to "update", reject drops it */
  const resolveParsedRow = useCallback((runId: string, rollNo: string, accept: boolean) => {
    setSyncRuns((list) => list.map((r) => {
      if (r.id !== runId) return r;
      const parsed = r.parsed
        .map((p) => p.rollNo === rollNo ? (accept ? { ...p, status: "update" as const, note: `Accepted - ${p.note ?? "row reviewed"}` } : p) : p)
        .filter((p) => !(p.rollNo === rollNo && !accept));
      const conflicts = parsed.filter((p) => p.status === "conflict").length;
      const rows = parsed.length;
      return { ...r, parsed, rowsConflict: conflicts, rowsFound: rows, rowsNew: parsed.filter((p) => p.status === "new").length, rowsUpdated: parsed.filter((p) => p.status === "update").length };
    }));
    toast(accept ? "success" : "info", accept ? `${rollNo} accepted - queued for commit` : `${rollNo} dropped from this run`);
  }, [toast]);

  /** commit a reviewed run: apply parsed rows to the campus results store */
  const commitSyncRun = useCallback((run: SyncRun) => {
    let added = 0, updated = 0, conflicts = 0;
    setResultRecords((list) => {
      const next = [...list];
      run.parsed.forEach((row: ParsedResultRow) => {
        if (row.status === "conflict") { conflicts++; return; }
        const idx = next.findIndex((r) => r.rollNo === row.rollNo && r.campusId === run.campusId);
        if (idx >= 0) {
          updated++;
          const prev = next[idx];
          next[idx] = {
            ...prev,
            cgpa: row.cgpa,
            verified: true,
            source: "butex-sync",
            lastSyncId: run.id,
            publishedAt: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
            semesters: prev.semesters.some((s) => s.id === row.semester)
              ? prev.semesters.map((s) => s.id === row.semester ? { ...s, gpa: row.gpa } : s)
              : [...prev.semesters, { id: row.semester, level: row.semester.split(" ")[0].replace("L-", "Level-"), term: row.semester.split(" ")[1] ?? "Term-I", year: run.batch, gpa: row.gpa, courses: [] }],
          };
        } else {
          added++;
          const [lvl = "Level-1", trm = "Term-II"] = row.semester.split(" ");
          next.push({
            id: `r-${row.rollNo.replace(/[^0-9]/g, "") || next.length + 1}-${run.id.replace(/[^0-9]/g, "")}`,
            rollNo: row.rollNo, name: row.name, campusId: run.campusId, batch: run.batch, dept: row.dept,
            prog: "B.Sc. Engg.", cgpa: row.cgpa,
            semesters: [{ id: row.semester, level: lvl.replace("L-", "Level-"), term: trm.replace("T-", "Term-"), year: run.batch, gpa: row.gpa, courses: [] }],
            graduated: false, retakes: 0,
            publishedAt: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
            lastSyncId: run.id, source: "butex-sync", verified: true,
          });
        }
      });
      return next;
    });
    patchSyncRun(run.id, { status: "committed", progress: 100, committedAt: new Date().toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(",", " -") });
    pushNotice({ title: "Results published", body: `${run.id}: ${added + updated} records synced from BUTEX to the campus database.`, kind: "governance", hue: 172 });
    toast("success", `${run.id} committed - ${added} new, ${updated} updated${conflicts ? `, ${conflicts} conflicts skipped` : ""}`);
    return { added, updated, conflicts };
  }, [patchSyncRun, pushSyncRun]);

  const checkRegistration = useCallback((rollNo: string, campusId: string): RegistrationCheck => {
    const hit = resultRecords.find((r) => r.rollNo.toLowerCase() === rollNo.trim().toLowerCase() && (campusId === "any" || r.campusId === campusId));
    const check: RegistrationCheck = {
      rollNo: rollNo.trim(), campusId,
      found: !!hit, nameMatch: !!hit,
      batch: hit?.batch, dept: hit?.dept, cgpa: hit?.cgpa, graduated: hit?.graduated,
      checkedAt: new Date().toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(",", " -"),
      method: "campus-db",
    };
    setRegistrationChecks((list) => [check, ...list].slice(0, 20));
    return check;
  }, [resultRecords]);

  const patchResultRecord = useCallback((id: string, patch: Partial<ResultRecord>) => {
    setResultRecords((list) => list.map((r) => r.id === id ? { ...r, ...patch } : r));
  }, []);

'''

if "const commitSyncRun" in src:
    print("already inserted, skipping")
else:
    src = src[:anchor] + insertion + src[anchor:]
    io.open(path, "w", encoding="utf-8").write(src)
    print("inserted mutations OK")

# add to provider value object
val_anchor = "    /* leaderboard voting */\n    leaderVotes, voteForLeader,"
if val_anchor not in src:
    val_anchor = None
    i = src.find("leaderVotes, voteForLeader,")
    print("fallback anchor at", i)
if val_anchor or i >= 0:
    pass

src = io.open(path, encoding="utf-8").read()
val_add = """    /* campus results & BUTEX sync */
    resultRecords, syncRuns, registrationChecks,
    commitSyncRun, patchSyncRun, pushSyncRun, resolveParsedRow, checkRegistration, patchResultRecord,
"""
needle = "    leaderVotes, voteForLeader,"
if "checkRegistration, patchResultRecord," not in src:
    assert needle in src, "value anchor missing"
    src = src.replace(needle, val_add + needle, 1)
    io.open(path, "w", encoding="utf-8").write(src)
    print("value object updated OK")
else:
    print("value object already updated")
