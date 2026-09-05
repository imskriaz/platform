"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BadgeCheck, BookOpenCheck, CheckCircle2, ChevronRight, Cpu, Database, FileText, FileUp, Info,
  Loader2, Lock, RefreshCw, ScanText, Search, ShieldCheck, Sparkles, Table2, Trash2, TriangleAlert,
  Upload, Users, Zap,
} from "lucide-react";
import { AdminPage, AdminShell } from "./admin-shell";
import { Banner, Btn, Card, Checkbox, Dot, EmptyState, Field, Menu, MenuItem, Modal, Pill, Progress, Select, StatusPill, TextInput, Toggle, cx } from "./ui";
import { DataTable, type Column } from "./table";
import { useApp } from "./store";
import { BUTEX_LABEL, campuses, butexSourceDocs, DEPT_FULL } from "./data";
import type { ParsedResultRow, ResultRecord, SyncRun } from "./types";

/* ============================================================
   BUTEX results sync — ADMIN-ONLY pipeline
   PDF upload -> OCR scan -> parsed rows -> validate -> commit to campus DB
   ============================================================ */

type TabKey = "new" | "review" | "history" | "records";
type NewPhase = "setup" | "ocr" | "review" | "done";

const STAGES = [
  { key: "upload", label: "Upload & quarantine", icon: Upload },
  { key: "raster", label: "Rasterise pages", icon: FileText },
  { key: "ocr", label: "OCR scan", icon: ScanText },
  { key: "parse", label: "Parse tables", icon: Table2 },
  { key: "validate", label: "Validate vs registry", icon: BadgeCheck },
] as const;

const OCR_LOG_POOL = [
  "Rasterising page {p} — 300dpi, deskew applied",
  "OCR: table region detected on page {p}",
  "OCR confidence 96.4% — header row locked",
  "Parsed {n} rows from page {p}",
  "Roll format check: {n}/{total} rows conform",
  "Registry cross-check: {n} known rolls",
  "CGPA checksum verified for {n} rows",
  "Retake flag detected — 2 rows flagged for review",
  "Deduplication pass: 0 duplicate rolls",
  "Dept code normalised to CSE/EEE/CE/ME/BBA",
];

/** deterministic parsed-row generator for the simulated sync */
function generateParsedRows(run: { campusId: string; batch: string; dept: string; pages: number }, existing: ResultRecord[]): ParsedResultRow[] {
  const campus = campuses.find((c) => c.id === run.campusId) ?? campuses[0];
  const depts = run.dept === "all" ? ["CSE", "EEE", "CE", "ME", "BBA"] : [run.dept];
  const rows: ParsedResultRow[] = [];
  const names = ["Adnan Malik", "Farhana Yasmin", "Sabina Huq", "Tanvir Ahmed", "Rifat Karim", "Nabila Sultana", "Rakib Hasan", "Mehjabin Chowdhury", "Shafin Rahman", "Tasnim Akter", "Imtiaz Hossain", "Nafisa Anwar"];
  const base = Math.max(6, Math.min(14, Math.round(run.pages * 0.6)));
  const known = existing.filter((r) => r.batch === run.batch || r.campusId === run.campusId);
  for (let i = 0; i < base; i++) {
    const dept = depts[i % depts.length];
    const seq = 12 + i * 7 + (run.pages % 9);
    const rollNo = `${run.batch}/${String(seq).padStart(3, "0")}`;
    const match = known.find((r) => r.rollNo === rollNo);
    const cgpa = Math.round((3.05 + ((seq * 37) % 90) / 100) * 100) / 100;
    const gpa = Math.round((cgpa + 0.06 - ((seq % 3) * 0.04)) * 100) / 100;
    let status: ParsedResultRow["status"] = "new";
    let note: string | undefined;
    if (match && i % 4 === 1) { status = "update"; note = `CGPA moved ${match.cgpa.toFixed(2)} → ${cgpa.toFixed(2)} after retake clearance`; }
    if (i === 4 || i === 9) {
      status = "conflict";
      note = i === 4
        ? `Registry name “${names[i]} Chowdhury” differs from sheet “${names[i]}” — needs review`
        : `Roll ${rollNo} already exists under ${campuses.find((c) => c.id !== run.campusId)?.shortName ?? "another campus"} in the registry`;
    }
    rows.push({ rollNo, name: names[i % names.length], dept, cgpa, semester: `L-1 T-II`, gpa, courses: 6, status, note });
  }
  return rows;
}

export function ButexSyncAdminScreen() {
  const { syncRuns, resultRecords, commitSyncRun, patchSyncRun, pushSyncRun, resolveParsedRow, toast, navigate, currentMember } = useApp();
  const [tab, setTab] = useState<TabKey>("new");

  /* ---- new-sync state ---- */
  const [phase, setPhase] = useState<NewPhase>("setup");
  const [file, setFile] = useState<{ name: string; sizeKb: number; pages: number } | null>(null);
  const [campusId, setCampusId] = useState("c-1");
  const [batch, setBatch] = useState("2022");
  const [dept, setDept] = useState("all");
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState(0);
  const [log, setLog] = useState<string[]>([]);
  const [liveRun, setLiveRun] = useState<SyncRun | null>(null);
  const [autoCheck, setAutoCheck] = useState(true);
  const [portalBusy, setPortalBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [recordDetail, setRecordDetail] = useState<ResultRecord | null>(null);
  const [runDetail, setRunDetail] = useState<SyncRun | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);

  const reviewRuns = syncRuns.filter((r) => r.status === "review");

  /* ---- OCR ticker ---- */
  useEffect(() => {
    if (phase !== "ocr" || !liveRun) return;
    const pages = liveRun.file.pages;
    const timer = setInterval(() => {
      setProgress((p) => {
        const next = Math.min(100, p + 3 + Math.random() * 5);
        const pageNow = Math.max(1, Math.round((next / 100) * pages));
        setStage(next < 12 ? 0 : next < 30 ? 1 : next < 72 ? 2 : next < 90 ? 3 : 4);
        if (Math.random() > 0.55 || next >= 100) {
          const tpl = OCR_LOG_POOL[Math.floor(Math.random() * OCR_LOG_POOL.length)];
          const rowsNow = Math.max(1, Math.round((next / 100) * liveRun.rowsFound));
          setLog((l) => [...l.slice(-8), tpl.replace("{p}", String(pageNow)).replace("{n}", String(rowsNow)).replace("{total}", String(liveRun.rowsFound))]);
        }
        if (next >= 100) {
          clearInterval(timer);
          const rows = liveRun.parsed.length ? liveRun.parsed : liveRun.rowsFound ? generateParsedRows({ campusId: liveRun.campusId, batch: liveRun.batch, dept: liveRun.dept, pages }, resultRecords) : [];
          const finished: SyncRun = {
            ...liveRun, status: "review", progress: 100, parsed: rows,
            rowsFound: rows.length, rowsNew: rows.filter((r) => r.status === "new").length,
            rowsUpdated: rows.filter((r) => r.status === "update").length,
            rowsConflict: rows.filter((r) => r.status === "conflict").length,
            durationSec: Math.round(80 + pages * 4.6),
          };
          setLiveRun(finished);
          pushSyncRun(finished);
          setPhase("review");
          toast("success", `OCR finished — ${rows.length} rows parsed, ${finished.rowsConflict} conflicts need review`);
        }
        return next;
      });
    }, 240);
    return () => clearInterval(timer);
  }, [phase, liveRun, pushSyncRun, resultRecords, toast]);

  /* keep log pinned */
  useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight; }, [log]);

  const pickFile = (f: File | null) => {
    if (!f) return;
    const sizeKb = Math.max(120, Math.round(f.size / 1024));
    const pages = Math.max(4, Math.min(42, Math.round(sizeKb / 180)));
    setFile({ name: f.name, sizeKb, pages });
    setPhase("setup");
    setLog([]);
    setProgress(0);
  };

  const startOcr = () => {
    if (!file) { toast("danger", "Choose a BUTEX PDF first"); return; }
    const rowsFound = Math.max(8, Math.round(file.pages * 1.6));
    const run: SyncRun = {
      id: `SYNC-${2030 + syncRuns.length}`,
      source: "pdf",
      file: { name: file.name, pages: file.pages, sizeKb: file.sizeKb },
      campusId, batch, dept,
      status: "ocr", progress: 0, rowsFound, rowsNew: 0, rowsUpdated: 0, rowsConflict: 0,
      startedAt: new Date().toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(",", " ·"),
      durationSec: 0, by: currentMember?.name ?? "Site administrator",
      parsed: [],
    };
    setLiveRun(run);
    setProgress(0);
    setStage(0);
    setLog(["File quarantined — virus scan clean", `Uploaded ${file.name} (${file.pages} pages, ${file.sizeKb} KB)`]);
    setPhase("ocr");
  };

  const runAutoCheck = () => {
    if (portalBusy) return;
    setPortalBusy(true);
    toast("info", "Auto-check: querying BUTEX portal for changed results…");
    setTimeout(() => {
      const rows = generateParsedRows({ campusId, batch, dept, pages: 12 }, resultRecords).slice(0, 8);
      const run: SyncRun = {
        id: `SYNC-${2030 + syncRuns.length}`,
        source: "portal",
        file: { name: `portal-auto-check: ${batch}/${dept === "all" ? "all" : dept}`, pages: 1, sizeKb: 0 },
        campusId, batch, dept,
        status: "review", progress: 100,
        rowsFound: rows.length, rowsNew: rows.filter((r) => r.status === "new").length,
        rowsUpdated: rows.filter((r) => r.status === "update").length,
        rowsConflict: rows.filter((r) => r.status === "conflict").length,
        startedAt: new Date().toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(",", " ·"),
        durationSec: 41, by: "Auto-check · System", parsed: rows,
      };
      pushSyncRun(run);
      setLiveRun(run);
      setPhase("review");
      setPortalBusy(false);
      toast("success", `Portal check found ${rows.length} changed rows — review before commit`);
    }, 1600);
  };

  const commit = (run: SyncRun) => {
    const stats = commitSyncRun(run);
    if (run.id === liveRun?.id) setPhase("done");
    void stats;
  };

  /* ---- stored-records table ---- */
  const recColumns: Column<ResultRecord>[] = [
    { key: "roll", label: "Roll", mono: true, keep: true, sortValue: (r) => r.rollNo, csv: (r) => r.rollNo, render: (r) => <span className="font-mono-technical font-semibold">{r.rollNo}</span> },
    { key: "name", label: "Name", sortValue: (r) => r.name, csv: (r) => r.name, render: (r) => <span className="font-semibold">{r.name}</span> },
    { key: "campus", label: "Campus", sortValue: (r) => r.campusId, csv: (r) => campuses.find((c) => c.id === r.campusId)?.code ?? r.campusId, render: (r) => <span>{campuses.find((c) => c.id === r.campusId)?.code ?? "—"}</span> },
    { key: "batch", label: "Batch", mono: true, sortValue: (r) => r.batch, csv: (r) => r.batch, render: (r) => r.batch },
    { key: "dept", label: "Dept", sortValue: (r) => r.dept, csv: (r) => r.dept, render: (r) => <span>{r.dept}</span> },
    { key: "cgpa", label: "CGPA", align: "right", mono: true, sortValue: (r) => r.cgpa, csv: (r) => r.cgpa, render: (r) => <span className="font-semibold" style={{ color: "var(--st-accent-strong)" }}>{r.cgpa.toFixed(2)}</span> },
    { key: "status", label: "Standing", sortValue: (r) => (r.graduated ? "graduated" : "ongoing"), csv: (r) => (r.graduated ? "graduated" : "ongoing"), render: (r) => r.graduated ? <Pill tone="success" dot>Graduated {r.gradYear}</Pill> : <Pill tone="warning" dot>Ongoing</Pill> },
    { key: "sem", label: "Semesters", align: "center", sortValue: (r) => r.semesters.length, csv: (r) => r.semesters.length, render: (r) => r.semesters.length },
    { key: "source", label: "Source", sortValue: (r) => r.source, csv: (r) => r.source, render: (r) => <span className="text-[12px] text-[var(--st-text-2)]">{r.source === "butex-sync" ? "BUTEX sync" : r.source === "campus-registry" ? "Registry" : "Manual"}</span> },
    { key: "verified", label: "Verified", align: "center", sortValue: (r) => (r.verified ? 1 : 0), csv: (r) => (r.verified ? "yes" : "no"), render: (r) => r.verified ? <BadgeCheck size={15} aria-hidden style={{ color: "var(--st-success)" }} /> : <Dot tone="warning" /> },
    { key: "sync", label: "Last sync", mono: true, sortValue: (r) => r.lastSyncId ?? "", csv: (r) => r.lastSyncId ?? "", render: (r) => <span className="text-[12px]">{r.lastSyncId ?? "—"}</span> },
  ];

  const runColumns: Column<SyncRun>[] = [
    { key: "id", label: "Run", mono: true, keep: true, sortValue: (r) => r.id, csv: (r) => r.id, render: (r) => <span className="font-mono-technical font-semibold">{r.id}</span> },
    { key: "source", label: "Source", sortValue: (r) => r.source, csv: (r) => r.source, render: (r) => r.source === "pdf" ? <Pill tone="accent">PDF · OCR</Pill> : <Pill tone="muted">Portal auto-check</Pill> },
    { key: "file", label: "Document", sortValue: (r) => r.file.name, csv: (r) => r.file.name, render: (r) => <span className="max-w-[220px] truncate text-[12.5px] text-[var(--st-text-2)]">{r.file.name}</span> },
    { key: "campus", label: "Campus", csv: (r) => r.campusId, sortValue: (r) => r.campusId, render: (r) => <span>{campuses.find((c) => c.id === r.campusId)?.code ?? "—"}</span> },
    { key: "batch", label: "Batch / dept", csv: (r) => `${r.batch}/${r.dept}`, sortValue: (r) => r.batch, render: (r) => <span className="font-mono-technical text-[12.5px]">{r.batch} · {r.dept === "all" ? "all" : r.dept}</span> },
    { key: "rows", label: "Rows", align: "center", csv: (r) => r.rowsFound, sortValue: (r) => r.rowsFound, render: (r) => <span className="font-mono-technical font-semibold">{r.rowsFound}</span> },
    { key: "delta", label: "New / upd / conf", align: "center", csv: (r) => `${r.rowsNew}/${r.rowsUpdated}/${r.rowsConflict}`, sortValue: (r) => r.rowsNew, render: (r) => <span className="font-mono-technical text-[12.5px]"><span style={{ color: "var(--st-success)" }}>{r.rowsNew}</span> / <span style={{ color: "var(--st-accent-strong)" }}>{r.rowsUpdated}</span> / <span style={{ color: r.rowsConflict ? "var(--st-warn, #b45309)" : "var(--st-muted)" }}>{r.rowsConflict}</span></span> },
    { key: "status", label: "Status", csv: (r) => r.status, sortValue: (r) => r.status, render: (r) => <StatusPill status={r.status} /> },
    { key: "by", label: "By", csv: (r) => r.by, sortValue: (r) => r.by, render: (r) => <span className="text-[12.5px] text-[var(--st-text-2)]">{r.by}</span> },
    { key: "when", label: "Started", csv: (r) => r.startedAt, sortValue: (r) => r.startedAt, render: (r) => <span className="text-[12px] text-[var(--st-text-2)]">{r.startedAt}</span> },
    { key: "dur", label: "Took", align: "right", mono: true, csv: (r) => `${r.durationSec}s`, sortValue: (r) => r.durationSec, render: (r) => <span className="text-[12px]">{r.durationSec}s</span> },
  ];

  const tabs = (
    <div role="tablist" aria-label="BUTEX sync views" className="flex flex-wrap gap-1.5">
      {([
        { key: "new", label: "New sync", icon: Upload },
        { key: "review", label: "Review queue", icon: TriangleAlert, badge: reviewRuns.length },
        { key: "history", label: "History", icon: RefreshCw },
        { key: "records", label: `Campus records · ${resultRecords.length}`, icon: Database },
      ] as Array<{ key: TabKey; label: string; icon: React.ElementType; badge?: number }>).map((t) => (
        <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
          className={cx("t-anim flex items-center gap-1.5 rounded-[var(--st-radius-ctl)] border px-3 py-1.5 text-[12.5px] font-semibold", tab === t.key ? "" : "hover:bg-[var(--st-surface-2)]")}
          style={tab === t.key ? { borderColor: "var(--st-accent)", background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" } : { borderColor: "var(--st-border)", color: "var(--st-text-2)" }}>
          <t.icon size={14} aria-hidden /> {t.label}
          {!!t.badge && <span className="ml-0.5 grid h-4 min-w-4 place-items-center rounded-full px-1 font-mono-technical text-[10px] font-bold text-white" style={{ background: "var(--st-warn, #b45309)" }}>{t.badge}</span>}
        </button>
      ))}
    </div>
  );

  return (
    <AdminShell scope="site">
      <AdminPage
        title="BUTEX results sync"
        description={`Campus database pipeline for ${BUTEX_LABEL}. Admin-only: upload BUTEX PDFs, OCR them into structured rows, validate against the registry, then commit — published instantly to the public results page and used for registration verification.`}
        breadcrumb={[{ label: "Dashboard", to: "/admin" }, { label: "BUTEX results sync" }]}
        tabs={tabs}
        actions={
          <>
            <Pill tone="accent" dot><Lock size={11} aria-hidden className="mr-1" /> Admin only</Pill>
            <Btn variant="secondary" size="sm" icon={<Search size={13} aria-hidden />} onClick={() => navigate("/www/results")}>Public results page</Btn>
          </>
        }
      >
        {/* ============ TAB: NEW SYNC ============ */}
        {tab === "new" && (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <div className="flex flex-col gap-4">
              {/* dropzone */}
              <Card padding="0" className="!p-0">
                <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: "var(--st-border)" }}>
                  <p className="flex items-center gap-2 text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>
                    <FileUp size={15} aria-hidden style={{ color: "var(--st-accent-strong)" }} /> Source PDF
                  </p>
                  <Pill tone="muted">{file ? `${file.pages} pages · ${file.sizeKb.toLocaleString()} KB` : "Drop a BUTEX result sheet"}</Pill>
                </div>
                <div className="p-4">
                  <div
                    onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={(e) => { e.preventDefault(); setDragOver(false); pickFile(e.dataTransfer.files?.[0] ?? null); }}
                    className={cx("flex flex-col items-center justify-center gap-2 rounded-[var(--st-radius-ctl)] border-2 border-dashed p-6 text-center transition-colors", dragOver && "bg-[var(--st-accent-subtle)]")}
                    style={{ borderColor: dragOver ? "var(--st-accent)" : "var(--st-border-strong)" }}>
                    {file ? (
                      <>
                        <FileText size={26} aria-hidden style={{ color: "var(--st-accent-strong)" }} />
                        <p className="font-mono-technical text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{file.name}</p>
                        <p className="text-[12px] text-[var(--st-text-2)]">{file.pages} pages · {file.sizeKb.toLocaleString()} KB · scanned sheet detected</p>
                        <div className="flex gap-2">
                          <Btn variant="quiet" size="sm" icon={<Trash2 size={13} aria-hidden />} onClick={() => { setFile(null); setPhase("setup"); }}>Remove</Btn>
                          <Btn variant="secondary" size="sm" icon={<RefreshCw size={13} aria-hidden />} onClick={() => fileRef.current?.click()}>Replace</Btn>
                        </div>
                      </>
                    ) : (
                      <>
                        <Upload size={26} aria-hidden style={{ color: "var(--st-muted)" }} />
                        <p className="text-[13.5px] font-semibold" style={{ color: "var(--st-text)" }}>Drop the BUTEX PDF here</p>
                        <p className="max-w-sm text-[12px] leading-relaxed text-[var(--st-text-2)]">Result sheets and transcripts exported from the BUTEX portal. 300dpi scans recommended — the OCR reads roll, name, dept, semester, GPA and every course grade.</p>
                        <Btn variant="primary" size="sm" icon={<FileUp size={13} aria-hidden />} onClick={() => fileRef.current?.click()}>Choose PDF</Btn>
                      </>
                    )}
                    <input ref={fileRef} type="file" accept="application/pdf,.pdf" className="hidden" aria-label="Choose BUTEX PDF" onChange={(e) => pickFile(e.target.files?.[0] ?? null)} />
                  </div>

                  {/* scope selectors */}
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Field label="Campus" htmlFor="sync-campus" hint="Registry scope">
                      <Select id="sync-campus" value={campusId} onChange={(e) => setCampusId(e.target.value)}>
                        {campuses.map((c) => <option key={c.id} value={c.id}>{c.shortName} — {c.district}</option>)}
                      </Select>
                    </Field>
                    <Field label="Batch" htmlFor="sync-batch" hint="Intake year">
                      <Select id="sync-batch" value={batch} onChange={(e) => setBatch(e.target.value)}>
                        {["2019", "2022", "2018", "2016", "2015", "2013", "2012"].map((b) => <option key={b} value={b}>{b} intake</option>)}
                      </Select>
                    </Field>
                    <Field label="Department" htmlFor="sync-dept" hint="all = mixed sheet">
                      <Select id="sync-dept" value={dept} onChange={(e) => setDept(e.target.value)}>
                        <option value="all">All departments</option>
                        {Object.keys(DEPT_FULL).map((d) => <option key={d} value={d}>{d} — {DEPT_FULL[d]}</option>)}
                      </Select>
                    </Field>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <Btn variant="primary" icon={<Cpu size={14} aria-hidden />} loading={phase === "ocr"} disabled={phase === "ocr" || !file} onClick={startOcr}>Start OCR &amp; parse</Btn>
                    <Btn variant="secondary" icon={<Zap size={14} aria-hidden />} loading={portalBusy} onClick={runAutoCheck}>Run portal auto-check now</Btn>
                    <span className="text-[11.5px] text-[var(--st-muted)]">Pipeline: quarantine → raster → OCR → parse → registry validate → review → commit</span>
                  </div>
                </div>
              </Card>

              {/* pipeline visualisation */}
              {(phase === "ocr" || phase === "review" || phase === "done") && liveRun && (
                <Card padding="0" className="!p-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3" style={{ borderColor: "var(--st-border)" }}>
                    <p className="flex items-center gap-2 text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>
                      <ScanText size={15} aria-hidden style={{ color: "var(--st-accent-strong)" }} /> Pipeline — {liveRun.id}
                    </p>
                    {phase === "ocr" ? <Pill tone="info" dot>OCR running · {Math.round(progress)}%</Pill>
                      : phase === "review" ? <Pill tone="warning" dot>Ready for review</Pill>
                        : <Pill tone="success" dot>Committed to campus DB</Pill>}
                  </div>
                  <div className="p-4">
                    {/* stage stepper */}
                    <ol className="flex flex-wrap items-center gap-1.5">
                      {STAGES.map((s, i) => {
                        const active = i === stage && phase === "ocr";
                        const done = phase !== "ocr" || i < stage;
                        return (
                          <li key={s.key} className="flex items-center gap-1.5">
                            <span className={cx("flex items-center gap-1.5 rounded-[var(--st-radius-ctl)] border px-2.5 py-1 text-[11.5px] font-semibold", active && "anim-pulse")}
                              style={{
                                borderColor: done || active ? "var(--st-accent)" : "var(--st-border)",
                                background: done ? "var(--st-accent-subtle)" : "var(--st-surface)",
                                color: done ? "var(--st-accent-strong)" : active ? "var(--st-accent)" : "var(--st-muted)",
                              }}>
                              {done ? <CheckCircle2 size={12} aria-hidden /> : active ? <Loader2 size={12} aria-hidden className="animate-spin" /> : <s.icon size={12} aria-hidden />}
                              {s.label}
                            </span>
                            {i < STAGES.length - 1 && <ChevronRight size={12} aria-hidden style={{ color: "var(--st-muted)" }} />}
                          </li>
                        );
                      })}
                    </ol>
                    <div className="mt-3"><Progress value={Math.round(progress)} tone="accent" /></div>
                    {/* live log */}
                    <div ref={logRef} role="log" aria-label="OCR pipeline log" className="mt-3 max-h-28 overflow-y-auto rounded-[var(--st-radius-ctl)] border p-2.5 font-mono-technical text-[11.5px] leading-relaxed" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)", color: "var(--st-text-2)" }}>
                      {log.map((l, i) => <p key={i} className="whitespace-nowrap"><span style={{ color: "var(--st-accent-strong)" }}>›</span> {l}</p>)}
                      {phase === "ocr" && <p className="anim-pulse"><span style={{ color: "var(--st-accent-strong)" }}>›</span> working…</p>}
                    </div>
                  </div>
                </Card>
              )}

              {/* parsed preview */}
              {phase === "review" && liveRun && (
                <Card padding="0" className="!p-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3" style={{ borderColor: "var(--st-border)" }}>
                    <div>
                      <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>Parsed rows — review before commit</p>
                      <p className="text-[12px] text-[var(--st-text-2)]">{liveRun.rowsNew} new · {liveRun.rowsUpdated} updates · {liveRun.rowsConflict} conflicts (conflicts are skipped until resolved)</p>
                    </div>
                    <Btn variant="primary" icon={<Database size={14} aria-hidden />} disabled={liveRun.parsed.length === 0} onClick={() => commit(liveRun)}>
                      Commit {liveRun.parsed.length} rows to campus DB
                    </Btn>
                  </div>
                  <div className="max-h-[380px] overflow-y-auto">
                    <ParsedRowsTable run={liveRun} onResolve={(roll, accept) => { resolveParsedRow(liveRun.id, roll, accept); setLiveRun((r) => r && r.id === liveRun.id ? { ...r, ...(accept ? { parsed: r.parsed.map((p) => p.rollNo === roll ? { ...p, status: "update" as const } : p) } : { parsed: r.parsed.filter((p) => p.rollNo !== roll) }) } : r); }} />
                  </div>
                </Card>
              )}

              {/* done panel */}
              {phase === "done" && liveRun && (
                <Card>
                  <div className="flex items-start gap-3">
                    <CheckCircle2 size={22} aria-hidden style={{ color: "var(--st-success)" }} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{liveRun.id} committed to the campus database</p>
                      <p className="mt-1 text-[13px] text-[var(--st-text-2)]">
                        {liveRun.rowsNew} records created · {liveRun.rowsUpdated} updated · published to the public results page · registration verification now checks these rolls.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Btn variant="secondary" size="sm" icon={<Search size={13} aria-hidden />} onClick={() => navigate("/www/results")}>Open public results</Btn>
                        <Btn variant="secondary" size="sm" icon={<Database size={13} aria-hidden />} onClick={() => setTab("records")}>See stored records</Btn>
                        <Btn variant="quiet" size="sm" onClick={() => { setPhase("setup"); setFile(null); setLiveRun(null); setLog([]); setProgress(0); }}>Sync another sheet</Btn>
                      </div>
                    </div>
                  </div>
                </Card>
              )}
            </div>

            {/* right rail */}
            <div className="flex flex-col gap-4">
              <Card>
                <div className="flex items-center justify-between">
                  <p className="flex items-center gap-2 text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}><Zap size={15} aria-hidden style={{ color: "var(--st-accent-strong)" }} /> Portal auto-check</p>
                  <Toggle checked={autoCheck} onChange={setAutoCheck} small aria-label="Toggle scheduled auto-check" />
                </div>
                <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--st-text-2)]">
                  Scheduled job that logs into the BUTEX portal, diffs result pages against the campus database and pulls changed rows — no PDF needed.
                </p>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-[12px]">
                  {[
                    ["Schedule", autoCheck ? "Nightly · 03:00" : "Paused"],
                    ["Last check", "12 Aug 2026 · 03:01"],
                    ["Next check", autoCheck ? "Tonight · 03:00" : "—"],
                    ["Credentials", "Connected · token valid"],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-[var(--st-radius-ctl)] border p-2.5" style={{ borderColor: "var(--st-border)" }}>
                      <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--st-muted)]">{k}</dt>
                      <dd className="mt-0.5 font-mono-technical text-[12px] font-semibold" style={{ color: "var(--st-text)" }}>{v}</dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-3"><Banner tone="info" title="Low-disruption window"><span className="text-[12.5px]">Auto-check commits nothing on its own — discovered rows always land in the review queue first.</span></Banner></div>
              </Card>

              <Card>
                <p className="flex items-center gap-2 text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}><BookOpenCheck size={15} aria-hidden style={{ color: "var(--st-accent-strong)" }} /> Awaiting source documents</p>
                <p className="mt-1 text-[12px] text-[var(--st-text-2)]">Portal documents not yet pulled into the pipeline.</p>
                <div className="mt-3 flex flex-col gap-2">
                  {butexSourceDocs.filter((d) => d.status === "awaiting").map((d) => (
                    <div key={d.id} className="flex items-center gap-2.5 rounded-[var(--st-radius-ctl)] border p-2.5" style={{ borderColor: "var(--st-border)" }}>
                      <FileText size={15} aria-hidden style={{ color: "var(--st-muted)" }} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{d.label}</p>
                        <p className="text-[11px] text-[var(--st-muted)]">{d.pages} pages · ~{d.rows} rows · {d.term}</p>
                      </div>
                      <Btn variant="quiet" size="sm" icon={<ChevronRight size={13} aria-hidden />} aria-label={`Queue ${d.label}`}
                        onClick={() => { setFile({ name: `${d.label.replace(/[^a-z0-9]+/gi, "_").toLowerCase()}.pdf`, sizeKb: d.pages * 180, pages: d.pages }); setPhase("setup"); setLog([]); setProgress(0); toast("info", `${d.label} staged for OCR`); }} />
                    </div>
                  ))}
                </div>
              </Card>

              <Card>
                <p className="flex items-center gap-2 text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}><ShieldCheck size={15} aria-hidden style={{ color: "var(--st-accent-strong)" }} /> How verification works</p>
                <ol className="mt-2 flex flex-col gap-2 text-[12.5px] text-[var(--st-text-2)]">
                  {[
                    "OCR rows are cross-checked against the registry — roll, name and campus must agree.",
                    "Conflicts (name or campus mismatch) never auto-commit; admins resolve them row by row.",
                    "Committed rows become instantly searchable on the public results page.",
                    "New registrations verify roll + campus against this database before an account is created.",
                  ].map((t, i) => (
                    <li key={i} className="flex gap-2"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full font-mono-technical text-[10.5px] font-bold text-white" style={{ background: "var(--st-accent)" }}>{i + 1}</span><span className="leading-relaxed">{t}</span></li>
                  ))}
                </ol>
              </Card>
            </div>
          </div>
        )}

        {/* ============ TAB: REVIEW QUEUE ============ */}
        {tab === "review" && (
          <div className="flex flex-col gap-4">
            {reviewRuns.length === 0 ? (
              <Card><EmptyState icon={<CheckCircle2 size={22} aria-hidden />} title="Nothing waiting for review" body="Runs pause here when OCR finishes or the portal auto-check finds changed rows. Start a new sync to fill the queue." action={<Btn variant="primary" size="sm" onClick={() => setTab("new")}>New sync</Btn>} /></Card>
            ) : reviewRuns.map((run) => (
              <Card key={run.id} padding="0" className="!p-0">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3" style={{ borderColor: "var(--st-border)" }}>
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>
                      {run.id} · {run.source === "pdf" ? "PDF / OCR" : "Portal auto-check"} · {campuses.find((c) => c.id === run.campusId)?.shortName}
                    </p>
                    <p className="truncate text-[12px] text-[var(--st-text-2)]">{run.file.name} — {run.rowsNew} new · {run.rowsUpdated} updates · {run.rowsConflict} conflicts</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Btn variant="quiet" size="sm" icon={<RefreshCw size={13} aria-hidden />} onClick={() => { patchSyncRun(run.id, { status: "failed", error: "Discarded by admin — rows not committed" }); toast("info", `${run.id} discarded`); }}>Discard</Btn>
                    <Btn variant="primary" size="sm" icon={<Database size={13} aria-hidden />} onClick={() => commit(run)}>Commit rows</Btn>
                  </div>
                </div>
                <ParsedRowsTable run={run} onResolve={(roll, accept) => resolveParsedRow(run.id, roll, accept)} />
              </Card>
            ))}
          </div>
        )}

        {/* ============ TAB: HISTORY ============ */}
        {tab === "history" && (
          <Card padding="0" className="!p-0">
            <div className="border-b px-4 py-3" style={{ borderColor: "var(--st-border)" }}>
              <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>Sync history</p>
              <p className="text-[12px] text-[var(--st-text-2)]">Every pipeline run — source, scope, rows and outcome. Failed runs keep their error for diagnosis.</p>
            </div>
            <div className="p-4">
              <DataTable<SyncRun>
                rows={syncRuns}
                columns={runColumns}
                getRowId={(r) => r.id}
                search={(r, q) => (r.id + r.file.name + r.by).toLowerCase().includes(q)}
                filters={[
                  { key: "status", label: "Status", options: ["committed", "review", "failed", "ocr"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })), predicate: (r, v) => r.status === v },
                  { key: "source", label: "Source", options: [{ value: "pdf", label: "PDF · OCR" }, { value: "portal", label: "Portal auto-check" }], predicate: (r, v) => r.source === v },
                ]}
                pageSize={6}
                density
                columnPicker
                csvName="butex-sync-history"
                pageSizes={[6, 12, 24]}
                rowActions={(r) => (
                  <>
                    {r.parsed.length > 0 && <Btn variant="quiet" size="sm" icon={<Table2 size={13} aria-hidden />} aria-label={`Parsed rows of ${r.id}`} onClick={() => setRunDetail(r)} />}
                    {r.status === "failed" && <Pill tone="danger" dot>OCR failed</Pill>}
                  </>
                )}
                ariaLabel="BUTEX sync history"
              />
            </div>
          </Card>
        )}

        {/* ============ TAB: CAMPUS RECORDS ============ */}
        {tab === "records" && (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
            <Card padding="0" className="!p-0">
              <div className="border-b px-4 py-3" style={{ borderColor: "var(--st-border)" }}>
                <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>Campus results database</p>
                <p className="text-[12px] text-[var(--st-text-2)]">Records published from BUTEX sync and registry imports — click a row for the full semester sheet.</p>
              </div>
              <div className="p-4">
                <DataTable<ResultRecord>
                  rows={resultRecords}
                  columns={recColumns}
                  getRowId={(r) => r.id}
                  onRowClick={setRecordDetail}
                  search={(r, q) => (r.rollNo + r.name + r.dept + r.batch).toLowerCase().includes(q)}
                  filters={[
                    { key: "campus", label: "Campus", options: campuses.map((c) => ({ value: c.id, label: `${c.shortName} — ${c.district}` })), predicate: (r, v) => r.campusId === v },
                    { key: "dept", label: "Department", options: Object.keys(DEPT_FULL).map((d) => ({ value: d, label: d })), predicate: (r, v) => r.dept === v },
                    { key: "standing", label: "Standing", options: [{ value: "graduated", label: "Graduated" }, { value: "ongoing", label: "Ongoing" }], predicate: (r, v) => (v === "graduated" ? r.graduated : !r.graduated) },
                  ]}
                  pageSize={8}
                  density
                  columnPicker
                  csvName="campus-results-records"
                  pageSizes={[8, 16, 32, 9999]}
                  stickyHead
                  mobileCard={(r) => (
                    <div className="flex items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-mono-technical text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{r.rollNo}</p>
                        <p className="truncate text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{r.name} · {r.dept} · {campuses.find((c) => c.id === r.campusId)?.code}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono-technical text-[14px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{r.cgpa.toFixed(2)}</p>
                        <p className="text-[11px] text-[var(--st-muted)]">{r.graduated ? `Graduated ${r.gradYear}` : "Ongoing"}</p>
                      </div>
                    </div>
                  )}
                  ariaLabel="Campus results records"
                />
              </div>
            </Card>
            <div className="flex flex-col gap-4">
              <Card>
                <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>Database pulse</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {[
                    ["Records", resultRecords.length],
                    ["Verified", resultRecords.filter((r) => r.verified).length],
                    ["Ongoing", resultRecords.filter((r) => !r.graduated).length],
                    ["Retakes", resultRecords.reduce((s, r) => s + r.retakes, 0)],
                  ].map(([k, v]) => (
                    <div key={String(k)} className="rounded-[var(--st-radius-ctl)] border p-2.5" style={{ borderColor: "var(--st-border)" }}>
                      <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--st-muted)]">{k}</p>
                      <p className="font-mono-technical text-[17px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{String(v)}</p>
                    </div>
                  ))}
                </div>
              </Card>
              <Card>
                <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>Campuses</p>
                <div className="mt-2 flex flex-col gap-2">
                  {campuses.map((c) => (
                    <div key={c.id} className="flex items-center gap-2.5 rounded-[var(--st-radius-ctl)] border p-2.5" style={{ borderColor: "var(--st-border)" }}>
                      <span aria-hidden className="h-7 w-1.5 rounded-full" style={{ background: `hsl(${c.hue} 55% 45%)` }} />
                      <div className="min-w-0 flex-1">
                        <p className="text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{c.name}</p>
                        <p className="text-[11px] text-[var(--st-muted)]">{c.code} · {c.district} · {c.students.toLocaleString()} students</p>
                      </div>
                      <span className="font-mono-technical text-[12px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{resultRecords.filter((r) => r.campusId === c.id).length}</span>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </div>
        )}
      </AdminPage>

      {/* record detail modal */}
      <Modal open={!!recordDetail} onClose={() => setRecordDetail(null)} size="lg" title={recordDetail ? `${recordDetail.rollNo} — ${recordDetail.name}` : ""} description={recordDetail ? `${DEPT_FULL[recordDetail.dept] ?? recordDetail.dept} · ${campuses.find((c) => c.id === recordDetail.campusId)?.name} · ${recordDetail.batch} intake` : undefined}>
        {recordDetail && <RecordSheet record={recordDetail} />}
      </Modal>

      {/* run parsed-rows modal */}
      <Modal open={!!runDetail} onClose={() => setRunDetail(null)} size="lg" title={runDetail ? `${runDetail.id} — parsed rows` : ""} description={runDetail ? `${runDetail.file.name} · ${runDetail.rowsFound} rows · ${runDetail.by}` : undefined}>
        {runDetail && <ParsedRowsTable run={runDetail} readOnly />}
      </Modal>
    </AdminShell>
  );
}

/* ---------------- parsed rows table (preview / review) ---------------- */

function ParsedRowsTable({ run, onResolve, readOnly }: { run: SyncRun; onResolve?: (rollNo: string, accept: boolean) => void; readOnly?: boolean }) {
  const tone = { new: "success", update: "accent", conflict: "warning" } as const;
  return (
    <div className="max-w-full overflow-x-auto">
      <table className="w-full min-w-[720px] border-collapse text-left">
        <thead>
          <tr className="border-b" style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)" }}>
            {["Roll", "Name", "Dept", "Semester", "GPA", "CGPA", "Courses", "Status", ...(onResolve ? ["Resolve"] : [])].map((h) => (
              <th key={h} scope="col" className="whitespace-nowrap px-3 py-2.5 text-[11px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {run.parsed.map((p) => (
            <tr key={p.rollNo} className="t-anim border-b last:border-0" style={{ borderColor: "var(--st-border)", background: p.status === "conflict" ? "var(--st-warning-subtle, rgba(180,83,9,0.06))" : "var(--st-surface)" }}>
              <td className="px-3 py-2 font-mono-technical text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{p.rollNo}</td>
              <td className="px-3 py-2 text-[12.5px]" style={{ color: "var(--st-text)" }}>{p.name}</td>
              <td className="px-3 py-2 text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{p.dept}</td>
              <td className="px-3 py-2 font-mono-technical text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{p.semester}</td>
              <td className="px-3 py-2 font-mono-technical text-[12.5px]" style={{ color: "var(--st-text)" }}>{p.gpa.toFixed(2)}</td>
              <td className="px-3 py-2 font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{p.cgpa.toFixed(2)}</td>
              <td className="px-3 py-2 font-mono-technical text-[12.5px]" style={{ color: "var(--st-text-2)" }}>{p.courses}</td>
              <td className="px-3 py-2"><Pill tone={tone[p.status]} dot>{p.status}</Pill>{p.note && <p className="mt-1 max-w-[260px] text-[11px] leading-snug text-[var(--st-muted)]">{p.note}</p>}</td>
              {onResolve && (
                <td className="px-3 py-2">
                  {p.status === "conflict" ? (
                    <div className="flex gap-1">
                      <Btn variant="secondary" size="sm" onClick={() => onResolve(p.rollNo, true)}>Accept</Btn>
                      <Btn variant="quiet" size="sm" onClick={() => onResolve(p.rollNo, false)}>Drop</Btn>
                    </div>
                  ) : (
                    <Btn variant="quiet" size="sm" disabled aria-label="Row already resolved">—</Btn>
                  )}
                </td>
              )}
            </tr>
          ))}
          {run.parsed.length === 0 && (
            <tr><td colSpan={9} className="px-3 py-6 text-center text-[12.5px] text-[var(--st-muted)]">No parsed rows retained for this run.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------- full record sheet (semester × courses) ---------------- */

export function RecordSheet({ record }: { record: ResultRecord }) {
  const [openSem, setOpenSem] = useState<string | null>(record.semesters[0]?.id ?? null);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone="accent" dot>CGPA {record.cgpa.toFixed(2)}</Pill>
        <Pill tone={record.graduated ? "success" : "warning"} dot>{record.graduated ? `Graduated ${record.gradYear}` : "Ongoing"}</Pill>
        {record.verified && <Pill tone="info"><BadgeCheck size={11} aria-hidden className="mr-1" />Verified</Pill>}
        <Pill tone="muted">{record.source === "butex-sync" ? "BUTEX sync" : record.source === "campus-registry" ? "Registry import" : "Manual entry"}</Pill>
        {record.retakes > 0 && <Pill tone="warning">{record.retakes} retake{record.retakes > 1 ? "s" : ""}</Pill>}
        {record.lastSyncId && <span className="font-mono-technical text-[11.5px] text-[var(--st-muted)]">last {record.lastSyncId} · {record.publishedAt}</span>}
      </div>
      <div className="flex flex-col gap-2">
        {record.semesters.map((s) => {
          const open = openSem === s.id;
          return (
            <div key={s.id} className="rounded-[var(--st-radius-ctl)] border" style={{ borderColor: "var(--st-border)" }}>
              <button type="button" className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left" onClick={() => setOpenSem(open ? null : s.id)} aria-expanded={open}>
                <ChevronRight size={14} aria-hidden style={{ color: "var(--st-muted)", transform: open ? "rotate(90deg)" : "none", transition: "transform 0.15s" }} />
                <span className="text-[13px] font-bold" style={{ color: "var(--st-text)" }}>{s.level} · {s.term}</span>
                <span className="text-[12px] text-[var(--st-text-2)]">{s.year}</span>
                <span className="ml-auto font-mono-technical text-[13px] font-bold" style={{ color: "var(--st-accent-strong)" }}>GPA {s.gpa.toFixed(2)}</span>
                <Pill tone="muted">{s.courses.length} courses</Pill>
              </button>
              {open && s.courses.length > 0 && (
                <div className="border-t px-3.5 pb-3 pt-2" style={{ borderColor: "var(--st-border)" }}>
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b" style={{ borderColor: "var(--st-border)" }}>
                        {["Code", "Course", "Credits", "Grade", "Point"].map((h) => (
                          <th key={h} scope="col" className="px-2 py-1.5 text-[10.5px] font-bold uppercase tracking-wide text-[var(--st-muted)]">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {s.courses.map((c) => (
                        <tr key={c.code} className="border-b last:border-0" style={{ borderColor: "var(--st-border)" }}>
                          <td className="px-2 py-1.5 font-mono-technical text-[12px] font-semibold" style={{ color: "var(--st-text)" }}>{c.code}</td>
                          <td className="px-2 py-1.5 text-[12px]" style={{ color: "var(--st-text-2)" }}>{c.title}</td>
                          <td className="px-2 py-1.5 font-mono-technical text-[12px]" style={{ color: "var(--st-text-2)" }}>{c.credits}</td>
                          <td className="px-2 py-1.5"><span className="font-mono-technical text-[12px] font-bold" style={{ color: c.point >= 3.75 ? "var(--st-success)" : "var(--st-text)" }}>{c.grade}</span></td>
                          <td className="px-2 py-1.5 font-mono-technical text-[12px]" style={{ color: "var(--st-text-2)" }}>{c.point.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {open && s.courses.length === 0 && (
                <p className="border-t px-3.5 py-2.5 text-[12px] text-[var(--st-muted)]" style={{ borderColor: "var(--st-border)" }}>Course sheet not carried in this sync — the semester GPA is committed, grades follow with the transcript pass.</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
