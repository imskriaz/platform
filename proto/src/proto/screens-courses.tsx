"use client";

import React, { useMemo, useState } from "react";
import {
  Award, BookOpen, CheckCircle2, ChevronDown, Circle, Clock, FileText, GraduationCap, PlayCircle,
  Plus, Search, Sparkles, Star, Users, Wallet,
} from "lucide-react";
import { useApp } from "./store";
import { SiteShell } from "./site-shell";
import { openCreate } from "./create-flows";
import { ObjectSettingsGear } from "./object-settings";
import { Avatar, Btn, EmptyState, Pill, Rating, cx } from "./ui";
import type { Course, CourseLesson } from "./types";

const LEVEL_TONE: Record<Course["level"], "success" | "warning" | "danger"> = {
  Beginner: "success",
  Intermediate: "warning",
  Advanced: "danger",
};

function LessonIcon({ kind }: { kind: CourseLesson["kind"] }) {
  if (kind === "video") return <PlayCircle size={14} aria-hidden />;
  if (kind === "reading") return <FileText size={14} aria-hidden />;
  if (kind === "quiz") return <Sparkles size={14} aria-hidden />;
  return <BookOpen size={14} aria-hidden />;
}

function CourseCard({ course, onClick }: { course: Course; onClick: () => void }) {
  const { memberList, courseProgress, myEnrollment } = useApp();
  const instructor = memberList.find((m) => m.id === course.instructorId);
  const enrolled = !!myEnrollment(course.id);
  const progress = courseProgress(course.id);
  const lessons = course.modules.reduce((s, m) => s + m.lessons.length, 0);
  return (
    <button type="button" onClick={onClick}
      className="t-anim flex flex-col rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-4 text-left hover:shadow-[var(--st-shadow-md)]"
      style={{ borderColor: "var(--st-border)" }}>
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: `hsl(${course.hue} 50% 38%)` }}>
          <GraduationCap size={19} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{course.title}</span>
            <Pill tone={LEVEL_TONE[course.level]}>{course.level}</Pill>
          </span>
          <span className="mt-0.5 block truncate text-[12px]" style={{ color: "var(--st-text-2)" }}>{course.subtitle}</span>
        </span>
      </div>
      <span className="mt-3 flex items-center gap-2.5 text-[11.5px] font-semibold" style={{ color: "var(--st-muted)" }}>
        <Avatar name={instructor?.name ?? "Instructor"} hue={instructor?.hue ?? 140} size={22} src={instructor?.avatarUrl} />
        <span className="truncate" style={{ color: "var(--st-text-2)" }}>{instructor?.name}</span>
        <span className="flex items-center gap-1"><Star size={11} aria-hidden style={{ color: "var(--st-warning)" }} /> {course.rating}</span>
        <span className="flex items-center gap-1"><Users size={11} aria-hidden /> {course.enrolled.toLocaleString()}</span>
        <span className="flex items-center gap-1"><Clock size={11} aria-hidden /> {Math.round(course.durationMinutes / 60)}h</span>
        <span className="flex items-center gap-1"><BookOpen size={11} aria-hidden /> {lessons}</span>
      </span>
      <span className="mt-3 flex items-center gap-2">
        {course.price === 0 ? (
          <Pill tone="success">Free</Pill>
        ) : (
          <>
            <span className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>৳{course.price.toLocaleString()}</span>
            {course.pointsPrice > 0 && (
              <span className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                <Sparkles size={10} aria-hidden /> or {course.pointsPrice} pts
              </span>
            )}
          </>
        )}
        {course.certificate && <Pill tone="muted"><Award size={10} aria-hidden className="mr-0.5" /> Certificate</Pill>}
        {enrolled && <span className="ml-auto flex items-center gap-1.5 text-[11.5px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{progress}%<span className="h-1.5 w-16 overflow-hidden rounded-full" style={{ background: "var(--st-surface-2)" }}><span className="block h-full rounded-full" style={{ width: `${progress}%`, background: "var(--st-accent)" }} /></span></span>}
      </span>
    </button>
  );
}

/* ================= hub ================= */

export function CoursesScreen() {
  const { courseList, navigate, myEnrollment, courseProgress, signedIn, memberList } = useApp();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All");

  const cats = useMemo(() => ["All", ...new Set(courseList.filter((c) => c.status === "published").map((c) => c.category))], [courseList]);
  const myCourses = useMemo(() => courseList.filter((c) => myEnrollment(c.id)), [courseList, myEnrollment]);
  const filtered = useMemo(() => courseList.filter((c) => c.status === "published" && (cat === "All" || c.category === cat) &&
    (q.trim() === "" || `${c.title} ${c.subtitle} ${c.tags.join(" ")}`.toLowerCase().includes(q.toLowerCase()))), [courseList, cat, q]);

  return (
    <SiteShell wide>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-3 rounded-[var(--st-radius-card)] border p-5" style={{ borderColor: "var(--st-border)", background: "linear-gradient(135deg, color-mix(in srgb, var(--st-accent) 10%, var(--st-surface)), var(--st-surface))" }}>
          <span className="grid h-12 w-12 place-items-center rounded-2xl text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}>
            <BookOpen size={24} aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-[20px] font-bold" style={{ color: "var(--st-text)" }}>Courses</h1>
            <p className="text-[13px]" style={{ color: "var(--st-text-2)" }}>Alumni-taught short courses — pay with bKash or card at checkout, or redeem reward points.</p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Btn variant="secondary" onClick={() => navigate("/rewards")} icon={<Sparkles size={14} aria-hidden />}>My points</Btn>
            <Btn variant="primary" onClick={() => openCreate("course")} icon={<Plus size={14} aria-hidden />}>Teach a course</Btn>
          </div>
        </div>

        {/* my learning */}
        {signedIn && myCourses.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>Continue learning</h2>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {myCourses.map((c) => {
                const progress = courseProgress(c.id);
                const en = myEnrollment(c.id)!;
                const instructor = memberList.find((m) => m.id === c.instructorId);
                return (
                  <button key={c.id} type="button" onClick={() => navigate(`/courses/${c.id}`)}
                    className="t-anim flex items-center gap-4 rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-4 text-left hover:shadow-[var(--st-shadow-md)]" style={{ borderColor: "var(--st-border)" }}>
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: `hsl(${c.hue} 50% 38%)` }}>
                      <GraduationCap size={21} aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{c.title}</span>
                        {en.status === "completed" && <Pill tone="success"><CheckCircle2 size={10} aria-hidden /> done</Pill>}
                      </span>
                      <span className="mt-0.5 block text-[12px]" style={{ color: "var(--st-text-2)" }}>with {instructor?.name} · {en.completedLessons.length}/{c.modules.reduce((s, m) => s + m.lessons.length, 0)} lessons</span>
                      <span className="mt-2 flex items-center gap-2">
                        <span className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: "var(--st-surface-2)" }}>
                          <span className="block h-full rounded-full transition-all" style={{ width: `${progress}%`, background: "var(--st-accent)" }} />
                        </span>
                        <span className="font-mono-technical text-[11.5px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{progress}%</span>
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* catalog */}
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-[15px] font-bold" style={{ color: "var(--st-text)" }}>Catalog</h2>
            <div className="relative">
              <Search size={14} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--st-muted)]" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search courses…" aria-label="Search courses"
                className="h-9 w-52 rounded-full border bg-[var(--st-surface)] pl-9 pr-3.5 text-[12.5px] outline-none" style={{ borderColor: "var(--st-border-strong)", color: "var(--st-text)" }} />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {cats.map((c) => (
                <button key={c} type="button" onClick={() => setCat(c)}
                  className="t-anim rounded-full border px-3 py-1.5 text-[12px] font-semibold"
                  style={{ borderColor: cat === c ? "transparent" : "var(--st-border-strong)", background: cat === c ? "var(--st-accent)" : "var(--st-surface)", color: cat === c ? "#fff" : "var(--st-text-2)" }}>
                  {c}
                </button>
              ))}
            </div>
          </div>
          {filtered.length ? (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {filtered.map((c) => <CourseCard key={c.id} course={c} onClick={() => navigate(`/courses/${c.id}`)} />)}
            </div>
          ) : (
            <EmptyState icon={<Search size={18} />} title="No courses match" body="Try another category or clear the search." />
          )}
        </section>
      </div>
    </SiteShell>
  );
}

/* ================= detail ================= */

export function CourseDetailScreen({ id }: { id: string }) {
  const { courseList, memberList, navigate, myEnrollment, enrollCourse, toggleLessonDone, courseProgress, signedIn, toast, patchCourse, currentMember, persona, companyList } = useApp();
  const course = courseList.find((c) => c.id === id);
  const [openModule, setOpenModule] = useState<string | null>(null);
  if (!course) {
    return (
      <SiteShell>
        <EmptyState icon={<BookOpen size={18} />} title="Course not found" body="This course may have been unpublished." action={<Btn variant="primary" size="sm" onClick={() => navigate("/courses")}>Back to catalog</Btn>} />
      </SiteShell>
    );
  }
  const instructor = memberList.find((m) => m.id === course.instructorId);
  const enrollment = myEnrollment(course.id);
  const lessons = course.modules.flatMap((m) => m.lessons);
  const progress = courseProgress(course.id);
  const related = courseList.filter((c) => c.id !== course.id && c.category === course.category && c.status === "published").slice(0, 3);
  /* instructors + admins manage the course from this page (object settings gear) */
  const canManageCourse = !!currentMember && (course.instructorId === currentMember.id || (persona !== "visitor" && persona !== "member" && persona !== "hr"));
  const instructorCompany = companyList.find((c) => instructor && c.name === instructor.company);

  return (
    <SiteShell wide>
      <div className="flex flex-col gap-5">
        {/* breadcrumb */}
        <nav className="flex items-center gap-1.5 text-[12px] font-semibold" style={{ color: "var(--st-muted)" }} aria-label="Breadcrumb">
          <button type="button" onClick={() => navigate("/courses")} className="t-anim hover:text-[var(--st-accent)]">Courses</button>
          <span aria-hidden>/</span>
          <span className="truncate" style={{ color: "var(--st-text-2)" }}>{course.title}</span>
        </nav>

        <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
          {/* main */}
          <div className="flex flex-col gap-5">
            <div className="rounded-[var(--st-radius-card)] border p-5" style={{ borderColor: "var(--st-border)", background: `linear-gradient(135deg, hsl(${course.hue} 50% 38% / 0.08), var(--st-surface))` }}>
              <div className="flex flex-wrap items-center gap-1.5">
                <Pill tone={LEVEL_TONE[course.level]}>{course.level}</Pill>
                <Pill tone="muted">{course.category}</Pill>
                {course.certificate && <Pill tone="muted"><Award size={10} aria-hidden className="mr-0.5" />Certificate</Pill>}
              </div>
              <h1 className="mt-2.5 text-[24px] font-bold leading-tight" style={{ color: "var(--st-text)" }}>{course.title}</h1>
              <p className="mt-1.5 text-[14px]" style={{ color: "var(--st-text-2)" }}>{course.subtitle}</p>
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12.5px] font-semibold" style={{ color: "var(--st-text-2)" }}>
                <span className="flex items-center gap-2">
                  <Avatar name={instructor?.name ?? "?"} hue={instructor?.hue ?? 140} size={28} src={instructor?.avatarUrl} />
                  {instructor?.name}
                  {instructorCompany && <button type="button" onClick={() => navigate(`/companies/${instructorCompany.id}`)} className="t-anim rounded-full border px-2 py-0.5 text-[11px] font-semibold hover:bg-[var(--st-surface-2)]" style={{ borderColor: "var(--st-border)", color: "var(--st-accent-strong)" }}>{instructorCompany.name}</button>}
                </span>
                <span className="flex items-center gap-1"><Star size={12} aria-hidden style={{ color: "var(--st-warning)" }} />{course.rating} ({course.ratingCount})</span>
                <span className="flex items-center gap-1"><Users size={12} aria-hidden />{course.enrolled.toLocaleString()} enrolled</span>
                <span className="flex items-center gap-1"><Clock size={12} aria-hidden />{Math.round(course.durationMinutes / 60)}h {course.durationMinutes % 60}m</span>
                <span className="flex items-center gap-1"><BookOpen size={12} aria-hidden />{lessons.length} lessons</span>
                <span className="ml-auto flex items-center gap-1">
                  <ObjectSettingsGear kind="course" entity={course} canManage={canManageCourse} onPatch={(patch) => patchCourse(course.id, patch)} label={`${course.title} settings`} />
                </span>
              </div>
              {enrollment && (
                <div className="mt-4 flex items-center gap-3">
                  <span className="h-2 flex-1 overflow-hidden rounded-full" style={{ background: "var(--st-surface-2)" }}>
                    <span className="block h-full rounded-full transition-all" style={{ width: `${progress}%`, background: "linear-gradient(90deg, var(--st-accent), var(--st-accent-strong))" }} />
                  </span>
                  <span className="font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{progress}% complete</span>
                  {enrollment.status === "completed" && enrollment.certificateId && (
                    <Pill tone="success"><Award size={10} aria-hidden className="mr-0.5" />{enrollment.certificateId}</Pill>
                  )}
                </div>
              )}
            </div>

            {/* curriculum */}
            <section className="rounded-[var(--st-radius-card)] border bg-[var(--st-surface)]" style={{ borderColor: "var(--st-border)" }}>
              <div className="border-b px-4 py-3" style={{ borderColor: "var(--st-border)" }}>
                <p className="text-[14.5px] font-bold" style={{ color: "var(--st-text)" }}>Curriculum</p>
                <p className="text-[12px]" style={{ color: "var(--st-text-2)" }}>{course.modules.length} modules · {lessons.length} lessons — {enrollment ? "tick lessons as you finish them" : "first lesson of each course is free to preview"}</p>
              </div>
              <div className="flex flex-col">
                {course.modules.map((m, mi) => {
                  const open = openModule === m.id;
                  const modDone = m.lessons.filter((l) => enrollment?.completedLessons.includes(l.id)).length;
                  return (
                    <div key={m.id} className="border-b last:border-0" style={{ borderColor: "var(--st-border)" }}>
                      <button type="button" onClick={() => setOpenModule(open ? null : m.id)} aria-expanded={open}
                        className="t-anim flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-[var(--st-surface-2)]">
                        <ChevronDown size={15} aria-hidden className={cx("shrink-0 transition-transform", open && "rotate-180")} style={{ color: "var(--st-muted)" }} />
                        <span className="flex min-w-0 flex-1 items-baseline gap-2">
                          <span className="min-w-0 flex-1 truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{mi + 1}. {m.title}</span>
                          <span className="shrink-0 whitespace-nowrap text-[11.5px]" style={{ color: "var(--st-text-2)" }}>{m.lessons.length} lessons · {m.lessons.reduce((s, l) => s + l.minutes, 0)} min{modDone ? ` · ${modDone} done` : ""}</span>
                        </span>
                        {modDone === m.lessons.length && <CheckCircle2 size={16} aria-hidden style={{ color: "var(--st-success)" }} />}
                      </button>
                      {open && (
                        <div className="flex flex-col pb-2">
                          {m.lessons.map((l) => {
                            const done = enrollment?.completedLessons.includes(l.id);
                            const locked = !enrollment && !l.free;
                            return (
                              <button key={l.id} type="button"
                                onClick={() => {
                                  if (locked) { toast("info", "Enroll to unlock this lesson — the first lesson is a free preview"); return; }
                                  if (!enrollment) { toast("info", "Watch the free preview, then enroll to track progress"); return; }
                                  toggleLessonDone(course.id, l.id);
                                }}
                                className="t-anim flex items-center gap-3 px-4 py-2.5 pl-12 text-left hover:bg-[var(--st-surface-2)]">
                                <span aria-hidden style={{ color: done ? "var(--st-success)" : locked ? "var(--st-muted)" : "var(--st-accent)" }}>
                                  {done ? <CheckCircle2 size={15} /> : locked ? <Circle size={15} /> : <LessonIcon kind={l.kind} />}
                                </span>
                                <span className={cx("min-w-0 flex-1 truncate text-[12.5px] font-semibold")} style={{ color: locked ? "var(--st-muted)" : "var(--st-text)" }}>{l.title}</span>
                                {l.free && !enrollment && <Pill tone="accent">Free preview</Pill>}
                                <span className="shrink-0 text-[11px]" style={{ color: "var(--st-muted)" }}>{l.minutes} min</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* about */}
            <section className="flex flex-col gap-4 rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-4" style={{ borderColor: "var(--st-border)" }}>
              <div>
                <p className="text-[14.5px] font-bold" style={{ color: "var(--st-text)" }}>About this course</p>
                <p className="mt-1.5 text-[13.5px] leading-relaxed" style={{ color: "var(--st-text-2)" }}>{course.description}</p>
              </div>
              <div>
                <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>What you'll walk away with</p>
                <ul className="mt-1.5 flex flex-col gap-1.5">
                  {course.outcomes.map((o) => (
                    <li key={o} className="flex gap-2 text-[13px]" style={{ color: "var(--st-text-2)" }}>
                      <CheckCircle2 size={14} aria-hidden className="mt-0.5 shrink-0" style={{ color: "var(--st-success)" }} /> {o}
                    </li>
                  ))}
                </ul>
              </div>
              {course.prerequisites.length > 0 && (
                <div>
                  <p className="text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>Before you start</p>
                  <ul className="mt-1.5 flex flex-col gap-1.5">
                    {course.prerequisites.map((p) => (
                      <li key={p} className="flex gap-2 text-[13px]" style={{ color: "var(--st-text-2)" }}>
                        <Circle size={7} aria-hidden className="mt-1.5 shrink-0" style={{ color: "var(--st-muted)" }} /> {p}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </div>

          {/* sidebar: enroll */}
          <aside className="flex flex-col gap-3 self-start lg:sticky lg:top-[calc(var(--st-header-h)+16px)]">
            <div className="rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-4" style={{ borderColor: "var(--st-border)" }}>
              {enrollment ? (
                <>
                  <p className="text-[13px] font-bold" style={{ color: "var(--st-success)" }}>You're enrolled</p>
                  <p className="mt-1 text-[12px]" style={{ color: "var(--st-text-2)" }}>Started {enrollment.enrolled} · {enrollment.completedLessons.length} of {lessons.length} lessons done.</p>
                  <Btn variant="primary" block className="mt-3" icon={<PlayCircle size={14} aria-hidden />}
                    onClick={() => { const next = lessons.find((l) => !enrollment.completedLessons.includes(l.id)); if (next) { toggleLessonDone(course.id, next.id); toast("success", `Lesson "${next.title}" marked complete`); } else toast("success", "Course already completed — certificate is ready"); }}>
                    {enrollment.status === "completed" ? "Review course" : "Continue learning"}
                  </Btn>
                  {enrollment.certificateId && (
                    <div className="mt-3 rounded-[var(--st-radius-ctl)] border p-3 text-center" style={{ borderColor: "var(--st-success)", background: "var(--st-success-subtle)" }}>
                      <Award size={18} aria-hidden className="mx-auto" style={{ color: "var(--st-success)" }} />
                      <p className="mt-1 text-[12px] font-bold" style={{ color: "var(--st-text)" }}>Certificate earned</p>
                      <p className="font-mono-technical text-[11px]" style={{ color: "var(--st-text-2)" }}>{enrollment.certificateId}</p>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="flex items-end gap-2">
                    <p className="text-[26px] font-bold leading-none" style={{ color: "var(--st-text)" }}>{course.price === 0 ? "Free" : `৳${course.price.toLocaleString()}`}</p>
                    {course.pointsPrice > 0 && <p className="flex items-center gap-1 text-[12.5px] font-bold" style={{ color: "var(--st-accent-strong)" }}><Sparkles size={11} aria-hidden /> {course.pointsPrice} pts</p>}
                  </div>
                  {!signedIn ? (
                    <Btn variant="primary" block className="mt-3" onClick={() => navigate("/login")}>Sign in to enroll</Btn>
                  ) : (
                    <>
                      <Btn variant="primary" block className="mt-3" icon={<Wallet size={14} aria-hidden />}
                        onClick={() => enrollCourse(course.id, "cash")}>
                        {course.price === 0 ? "Enroll now" : "Enroll — pay at checkout"}
                      </Btn>
                      {course.pointsPrice > 0 && (
                        <Btn variant="secondary" block className="mt-2" icon={<Sparkles size={14} aria-hidden />}
                          onClick={() => enrollCourse(course.id, "points")}>
                          Enroll with {course.pointsPrice} points
                        </Btn>
                      )}
                    </>
                  )}
                  <p className="mt-3 text-[11.5px] leading-snug" style={{ color: "var(--st-muted)" }}>
                    Payments go through the same cart as event tickets and shop orders — bKash, card or bank transfer at checkout. Points enrollments are instant.
                  </p>
                </>
              )}
            </div>
            {/* instructor */}
            <div className="rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-4" style={{ borderColor: "var(--st-border)" }}>
              <p className="text-[12px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Instructor</p>
              <button type="button" onClick={() => instructor && navigate(`/member/${instructor.id}`)}
                className="t-anim mt-2 flex w-full items-center gap-3 rounded-[var(--st-radius-ctl)] p-2 text-left hover:bg-[var(--st-surface-2)]">
                <Avatar name={instructor?.name ?? "?"} hue={instructor?.hue ?? 140} size={40} src={instructor?.avatarUrl} />
                <span className="min-w-0">
                  <span className="block truncate text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>{instructor?.name}</span>
                  <span className="block truncate text-[11.5px]" style={{ color: "var(--st-text-2)" }}>{instructor?.headline}</span>
                </span>
              </button>
              <Rating value={course.rating} size={12} />
              <p className="mt-1 text-[11.5px]" style={{ color: "var(--st-muted)" }}>{course.ratingCount} course ratings</p>
            </div>
          </aside>
        </div>

        {related.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>More in {course.category}</h2>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {related.map((c) => <CourseCard key={c.id} course={c} onClick={() => navigate(`/courses/${c.id}`)} />)}
            </div>
          </section>
        )}
      </div>
    </SiteShell>
  );
}
