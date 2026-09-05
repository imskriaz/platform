#!/usr/bin/env python3
"""Replace WebsiteResults in screens-website.tsx with the live campus-database version."""
import io, re

path = "/home/z/my-project/src/proto/screens-website.tsx"
src = io.open(path, encoding="utf-8").read()

start = src.find("export function WebsiteResults() {")
end = src.find("/* =================== CONTACT =================== */")
assert start > 0 and end > start, f"markers not found: start={start} end={end}"

new_fn = '''export function WebsiteResults() {
  const { toast, navigate, resultRecords, syncRuns, signedIn } = useApp();
  const [roll, setRoll] = useState("");
  const [hit, setHit] = useState<ResultRecord | null>(null);
  const [missed, setMissed] = useState<string | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [campusFilter, setCampusFilter] = useState<string>("all");
  const [showPipeline, setShowPipeline] = useState(false);

  const search = () => {
    const needle = roll.trim();
    if (!needle) return;
    setMissed(null);
    setHit(null);
    /* 1. live campus database by roll */
    const byRoll = resultRecords.find((r) => r.rollNo.toLowerCase() === needle.toLowerCase());
    if (byRoll) { setHit(byRoll); return; }
    /* 2. member rolls (batch/sequence pattern) */
    const m = memberList.find((mem) => mem.name.toLowerCase().includes(needle.toLowerCase()));
    const batchYear = needle.match(/(19|20)\\d{2}/)?.[0];
    const mByBatch = batchYear ? memberList.find((mem) => mem.batch === batchYear) : undefined;
    const target = m ?? mByBatch;
    if (target) {
      const derived = `${target.batch}/${String(20 + (target.name.length % 60)).padStart(3, "0")}`;
      const inDb = resultRecords.find((r) => r.rollNo === derived || r.name === target.name);
      if (inDb) { setHit(inDb); setRoll(inDb.rollNo); return; }
      setMissed(needle);
      return;
    }
    setMissed(needle);
  };

  const lastSync = syncRuns.find((r) => r.status === "committed");

  const scope = campusFilter === "all" ? batchResults : batchResults.filter((r) => campuses.find((c) => c.id === campusFilter)?.batches.includes(r.year));
  const totalSeats = scope.reduce((s, r) => s + r.total, 0);
  const totalGrad = scope.reduce((s, r) => s + (typeof r.graduated === "number" ? r.graduated : 0), 0);
  const scopedRecords = campusFilter === "all" ? resultRecords : resultRecords.filter((r) => r.campusId === campusFilter);

  const resultColumns: Column<ResultRecord>[] = [
    { key: "roll", label: "Roll", mono: true, keep: true, sortValue: (r) => r.rollNo, csv: (r) => r.rollNo, render: (r) => <span className="font-mono-technical font-semibold">{r.rollNo}</span> },
    { key: "name", label: "Name", sortValue: (r) => r.name, csv: (r) => r.name, render: (r) => <span className="font-semibold">{r.name}</span> },
    { key: "campus", label: "Campus", sortValue: (r) => r.campusId, csv: (r) => campuses.find((c) => c.id === r.campusId)?.shortName ?? "", render: (r) => <span>{campuses.find((c) => c.id === r.campusId)?.shortName}</span> },
    { key: "dept", label: "Dept", sortValue: (r) => r.dept, csv: (r) => r.dept, render: (r) => r.dept },
    { key: "cgpa", label: "CGPA", align: "right", mono: true, sortValue: (r) => r.cgpa, csv: (r) => r.cgpa, render: (r) => <span className="font-semibold" style={{ color: "var(--st-accent-strong)" }}>{r.cgpa.toFixed(2)}</span> },
    { key: "standing", label: "Standing", sortValue: (r) => (r.graduated ? "a" : "b"), csv: (r) => (r.graduated ? "graduated" : "ongoing"), render: (r) => r.graduated ? <Pill tone="success" dot>Graduated {r.gradYear}</Pill> : <Pill tone="warning" dot>Ongoing</Pill> },
    { key: "sem", label: "Semesters", align: "center", sortValue: (r) => r.semesters.length, csv: (r) => r.semesters.length, render: (r) => r.semesters.length },
    { key: "verified", label: "Source", sortValue: (r) => r.source, csv: (r) => r.source, render: (r) => (
      <span className="inline-flex items-center gap-1 text-[12px]" style={{ color: "var(--st-text-2)" }}>
        {r.verified && <BadgeCheck size={13} aria-hidden style={{ color: "var(--st-success)" }} />}
        {r.source === "butex-sync" ? "BUTEX sync" : r.source === "campus-registry" ? "Registry" : "Manual"}
      </span>
    ) },
  ];

  return (
    <PublicChrome wide>
      <PageHead title="Results (RU — BUTEX)" description="All academic results under the BUTEX affiliation — searchable by roll, verified against the campus database that the association syncs from BUTEX result sheets." />

      {/* ---------- roll search ---------- */}
      <Card>
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search size={15} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
            <input type="search" value={roll} onChange={(e) => setRoll(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") search(); }}
              placeholder="Enter roll number — like 2012/041, 2015/038 or 2016/023" aria-label="Roll number search"
              className="t-anim h-12 w-full rounded-[var(--st-radius-ctl)] border pl-9 pr-3 text-[14px]"
              style={{ borderColor: "var(--st-border-strong)", background: "var(--st-surface)", color: "var(--st-text)" }} />
          </div>
          <Btn variant="primary" size="md" className="!h-12" onClick={search}>SEARCH</Btn>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <button type="button" className="text-[12px] font-semibold hover:underline" style={{ color: "var(--st-accent)" }} onClick={() => setForgotOpen(true)}>
            Forgot roll number? click here
          </button>
          <span className="text-[11.5px] text-[var(--st-muted)]">Try: {resultRecords.slice(0, 4).map((r) => r.rollNo).join(" · ")}</span>
        </div>

        {hit && (
          <div className="anim-pop mt-4 rounded-[var(--st-radius-ctl)] border p-4" style={{ borderColor: "var(--st-success)", background: "var(--st-success-subtle, var(--st-surface-2))" }}>
            <div className="flex flex-wrap items-center gap-3">
              <CheckCircle2 size={20} aria-hidden style={{ color: "var(--st-success)" }} />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{hit.name}</p>
                <p className="text-[12.5px] text-[var(--st-text-2)]">
                  Roll {hit.rollNo} · {DEPT_FULL[hit.dept] ?? hit.dept} · {hit.batch} intake · {campuses.find((c) => c.id === hit.campusId)?.name}
                </p>
              </div>
              <div className="text-right">
                <p className="font-mono-technical text-[20px] font-bold" style={{ color: "var(--st-accent-strong)" }}>CGPA {hit.cgpa.toFixed(2)}</p>
                <p className="flex items-center justify-end gap-1 text-[11.5px] text-[var(--st-muted)]">
                  <BadgeCheck size={11} aria-hidden style={{ color: "var(--st-success)" }} />
                  verified{hit.lastSyncId ? ` · ${hit.lastSyncId}` : ""} · {hit.publishedAt}
                </p>
              </div>
            </div>
            <div className="mt-4"><RecordSheet record={hit} /></div>
            {!signedIn && (
              <p className="mt-3 text-[12px] text-[var(--st-text-2)]">
                Sign in to link this record to your member profile and claim your member card.
                <button type="button" className="ml-1.5 font-semibold" style={{ color: "var(--st-link)" }} onClick={() => navigate("/login")}>Sign in →</button>
              </p>
            )}
          </div>
        )}

        {missed && (
          <div className="anim-pop mt-4 rounded-[var(--st-radius-ctl)] border p-4" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
            <div className="flex items-center gap-3">
              <Search size={18} aria-hidden className="text-[var(--st-muted)]" />
              <p className="text-[13.5px] text-[var(--st-text-2)]">
                No record found for “{missed}”. The campus database currently holds {resultRecords.length} published records from {syncRuns.filter((r) => r.status === "committed").length} committed BUTEX syncs — try the sample rolls above or a full name.
              </p>
            </div>
          </div>
        )}
      </Card>

      {/* ---------- how results get here ---------- */}
      <section className="mt-5" aria-label="How results reach this page">
        <button type="button" onClick={() => setShowPipeline((v) => !v)} aria-expanded={showPipeline}
          className="t-anim flex w-full items-center gap-3 rounded-[var(--st-radius-card)] border p-4 text-left hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
          <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
            <ScanText size={17} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-bold" style={{ color: "var(--st-text)" }}>How these results get here — the BUTEX sync pipeline</span>
            <span className="mt-0.5 block text-[12.5px] text-[var(--st-text-2)]">
              Admins upload BUTEX result PDFs; an OCR pipeline reads them, validates every row against the registry and publishes here. {lastSync ? `Last committed sync: ${lastSync.id} · ${lastSync.committedAt}.` : ""}
            </span>
          </span>
          <ChevronRight size={16} aria-hidden style={{ color: "var(--st-muted)", transform: showPipeline ? "rotate(90deg)" : "none", transition: "transform 0.15s" }} />
        </button>
        {showPipeline && (
          <div className="anim-pop mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              { icon: FileUp, title: "BUTEX PDF", body: "Result sheets exported from the BUTEX portal, uploaded by an administrator." },
              { icon: ScanText, title: "OCR scan", body: "Pages are rasterised and read — rolls, names, departments, semester GPAs and every course grade." },
              { icon: Table2, title: "Parse & validate", body: "Rows are cross-checked against the campus registry; conflicts go to a human review queue." },
              { icon: Database, title: "Campus database", body: "Committed rows live here — the single source for this page and for registration verification." },
              { icon: BadgeCheck, title: "Verification", body: "New members register with roll + campus; the database confirms the identity before an account is created." },
            ].map((s, i) => (
              <Card key={s.title} className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span aria-hidden className="grid h-9 w-9 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                    <s.icon size={15} />
                  </span>
                  <span className="font-mono-technical text-[11px] font-bold text-[var(--st-muted)]">0{i + 1}</span>
                </div>
                <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{s.title}</p>
                <p className="text-[12px] leading-relaxed text-[var(--st-text-2)]">{s.body}</p>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* ---------- campus + batch overview ---------- */}
      <Card className="mt-5 !p-0" padding="0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3.5" style={{ borderColor: "var(--st-border)" }}>
          <div>
            <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Overview of {campusFilter === "all" ? "Riverside University" : campuses.find((c) => c.id === campusFilter)?.name}</p>
            <p className="text-[12px] text-[var(--st-text-2)]">
              Seats, graduates and retake rates per batch · {totalSeats.toLocaleString()} seats · {totalGrad.toLocaleString()} graduated · {scopedRecords.length} verified result records in the campus database
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Campus filter">
            <button type="button" onClick={() => setCampusFilter("all")} className={cx("t-anim rounded-full border px-3 py-1 text-[11.5px] font-semibold", campusFilter === "all" ? "text-white" : "text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]")}
              style={campusFilter === "all" ? { borderColor: "var(--st-accent)", background: "var(--st-accent)" } : { borderColor: "var(--st-border)" }}>All campuses</button>
            {campuses.map((c) => (
              <button key={c.id} type="button" onClick={() => setCampusFilter(c.id)} className={cx("t-anim rounded-full border px-3 py-1 text-[11.5px] font-semibold", campusFilter === c.id ? "text-white" : "text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]")}
                style={campusFilter === c.id ? { borderColor: `hsl(${c.hue} 55% 40%)`, background: `hsl(${c.hue} 55% 40%)` } : { borderColor: "var(--st-border)" }}>
                {c.shortName} · {c.district}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left">
            <thead>
              <tr className="border-b" style={{ borderColor: "var(--st-border)" }}>
                {["Year", "CSE", "EEE", "CE", "ME", "BBA", "Total", "Graduated", "Retakes", "%"].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2.5 text-[11px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {scope.map((r) => (
                <tr key={r.batch} className="t-anim border-b last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                  <td className="px-3 py-2.5 text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{r.batch} ({r.year})</td>
                  {(["CSE", "EEE", "CE", "ME", "BBA"] as const).map((d) => (
                    <td key={d} className="px-3 py-2.5 font-mono-technical text-[12.5px]" style={{ color: r.seats[d] ? "var(--st-text-2)" : "var(--st-muted)" }}>{r.seats[d] || "—"}</td>
                  ))}
                  <td className="px-3 py-2.5 font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>{r.total}</td>
                  <td className="px-3 py-2.5 text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{r.graduated === "ongoing" ? <span className="text-[11.5px] italic text-[var(--st-muted)]">ongoing · L-1 T-2</span> : r.graduated}</td>
                  <td className="px-3 py-2.5 font-mono-technical text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{r.retakes}</td>
                  <td className="px-3 py-2.5 font-mono-technical text-[12.5px] font-bold" style={{ color: r.rate === "—" ? "var(--st-muted)" : "var(--st-accent-strong)" }}>{r.rate}</td>
                </tr>
              ))}
              <tr className="border-t-2" style={{ borderColor: "var(--st-border-strong)" }}>
                <td className="px-3 py-2.5 text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>Total</td>
                {(["CSE", "EEE", "CE", "ME", "BBA"] as const).map((d) => (
                  <td key={d} className="px-3 py-2.5 font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>
                    {scope.reduce((s, r) => s + (r.seats[d] ?? 0), 0)}
                  </td>
                ))}
                <td className="px-3 py-2.5 font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>{totalSeats.toLocaleString()}</td>
                <td className="px-3 py-2.5 font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>{totalGrad.toLocaleString()}</td>
                <td className="px-3 py-2.5 font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>{campusFilter === "all" ? 52 : scope.reduce((s, r) => s + (typeof r.retakes === "number" ? r.retakes : 0), 0)}</td>
                <td className="px-3 py-2.5 font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{totalSeats ? ((totalGrad / totalSeats) * 100).toFixed(2) + "%" : "—"}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      {/* ---------- verified records in the database ---------- */}
      <section className="mt-5" aria-label="Verified result records">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <SectionHead title="Verified result records" hint={`Live from the campus database — ${scopedRecords.length} published records, filterable, sortable and exportable.`} />
        </div>
        <Card className="mt-3 !p-0" padding="0">
          <div className="p-4">
            <DataTable<ResultRecord>
              rows={scopedRecords}
              columns={resultColumns}
              getRowId={(r) => r.id}
              search={(r, q) => (r.rollNo + r.name + r.dept + r.batch).toLowerCase().includes(q)}
              filters={[
                { key: "dept", label: "Department", options: Object.keys(DEPT_FULL).map((d) => ({ value: d, label: d })), predicate: (r, v) => r.dept === v },
                { key: "standing", label: "Standing", options: [{ value: "graduated", label: "Graduated" }, { value: "ongoing", label: "Ongoing" }], predicate: (r, v) => (v === "graduated" ? r.graduated : !r.graduated) },
              ]}
              pageSize={6}
              density
              columnPicker
              csvName="public-result-records"
              pageSizes={[6, 12, 24]}
              caption="Course-level grades open when you search a roll above — this list is the public index."
              mobileCard={(r) => (
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono-technical text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{r.rollNo}</p>
                    <p className="truncate text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{r.name} · {r.dept} · {campuses.find((c) => c.id === r.campusId)?.shortName}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono-technical text-[14px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{r.cgpa.toFixed(2)}</p>
                    <p className="text-[11px] text-[var(--st-muted)]">{r.graduated ? `Graduated ${r.gradYear}` : "Ongoing"}</p>
                  </div>
                </div>
              )}
              ariaLabel="Verified result records"
            />
          </div>
        </Card>
      </section>

      {/* ---------- toppers ---------- */}
      <Card className="mt-5 !p-0" padding="0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3.5" style={{ borderColor: "var(--st-border)" }}>
          <div>
            <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>Toppers from Riverside University</p>
            <p className="text-[12px] text-[var(--st-text-2)]">The all-time honour board — CGPA 3.70 and above, verified against BUTEX records</p>
          </div>
          <Btn variant="ghost-accent" size="sm" icon={<Award size={13} aria-hidden />} onClick={() => navigate("/www/leaderboard")}>Leaderboard &amp; awards →</Btn>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-left">
            <thead>
              <tr className="border-b" style={{ borderColor: "var(--st-border)" }}>
                {["#", "Batch", "Name", "Department", "CGPA"].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2.5 text-[11px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {toppers.map((t) => (
                <tr key={t.rank} className="t-anim border-b last:border-0 hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)" }}>
                  <td className="px-3 py-2.5">
                    <span aria-hidden className="grid h-6 w-6 place-items-center rounded-full font-mono-technical text-[11px] font-bold"
                      style={{ background: t.rank <= 3 ? "var(--st-accent)" : "var(--st-surface-2)", color: t.rank <= 3 ? "#fff" : "var(--st-text-2)" }}>{t.rank}</span>
                  </td>
                  <td className="px-3 py-2.5 text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{t.batch}</td>
                  <td className="px-3 py-2.5 text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{t.name}</td>
                  <td className="px-3 py-2.5 text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{t.dept}</td>
                  <td className="px-3 py-2.5 font-mono-technical text-[13px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{t.cgpa.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ---------- results in charts ---------- */}
      <section className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-2" aria-label="Results charts">
        <ChartFrame title="Seats vs graduates" sub="Completed the programme, per completed batch" action={<Pill tone="muted">{totalSeats ? ((totalGrad / totalSeats) * 100).toFixed(1) : "—"}% overall</Pill>}>
          <ChartBars
            data={scope.filter((r) => typeof r.graduated === "number").map((r) => ({ batch: r.batch.replace(" Batch", ""), seats: r.total, graduated: r.graduated as number }))}
            xKey="batch" series={[{ key: "seats", label: "Seats" }, { key: "graduated", label: "Graduated", tone: "success" }]} height={190} />
        </ChartFrame>
        <ChartFrame title="Verified records by campus" sub="Published rows in the campus database right now" action={<Pill tone="muted">{resultRecords.length} records</Pill>}>
          <ChartBars
            data={campuses.map((c) => ({ campus: c.shortName, records: resultRecords.filter((r) => r.campusId === c.id).length }))}
            xKey="campus" series={[{ key: "records", label: "Records" }]} layout="horizontal" height={190} />
        </ChartFrame>
      </section>

      {/* forgot roll modal */}
      {forgotOpen && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.45)" }} role="dialog" aria-modal="true" aria-label="Find your roll number">
          <div className="anim-pop w-full max-w-md rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-5 shadow-[var(--st-shadow-lg)]" style={{ borderColor: "var(--st-border)" }}>
            <p className="text-[16px] font-bold" style={{ color: "var(--st-text)" }}>Find your roll number</p>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--st-text-2)]">
              Your roll follows the pattern <span className="font-mono-technical font-bold">batch/sequence</span> — e.g. 2012/041 means the 41st seat of the 2012 batch.
              Sign in and open your profile or member card: the roll is printed there. Still stuck? The registry desk answers at office@ruaa.example and can look it up against the BUTEX registry.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <Btn variant="quiet" onClick={() => setForgotOpen(false)}>Close</Btn>
              <Btn variant="primary" onClick={() => { setForgotOpen(false); navigate("/login"); }}>Sign in to see my roll</Btn>
            </div>
          </div>
        </div>
      )}
    </PublicChrome>
  );
}

'''

src = src[:start] + new_fn + src[end:]
io.open(path, "w", encoding="utf-8").write(src)
print("WebsiteResults replaced OK")
