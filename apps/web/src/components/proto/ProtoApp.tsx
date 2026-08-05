'use client';
import { useState } from "react"
import { Settings2, Activity, Check, RefreshCw } from "lucide-react"
import DesignSystem from "./DesignSystem"
import LinkedInApp from "./PlatformApp"
import CMSBuilder from "./CMSBuilder"
import AdminPanel from "./AdminPanel"
import { RemoteStateWrapper, ScreenState } from "./RemoteScreenState"
import { TenantSwitcher } from "../TenantSwitcher"
import { useApiInfo } from "@alumnicommons/api-client"

type Phase = "design-system" | "app" | "builder" | "admin"

const PHASES: { id: Phase; label: string; sub: string; badge: string }[] = [
  {
    id: "design-system",
    label: "Phase 1",
    sub: "Design System",
    badge: "Tokens · Primitives · Components",
  },
  {
    id: "app",
    label: "Phase 2",
    sub: "Professional Network",
    badge: "Feed · Profile · Messaging · Jobs",
  },
  {
    id: "builder",
    label: "Phase 3",
    sub: "Website Builder",
    badge: "CMS · Block Canvas · Dynamic Forms",
  },
  {
    id: "admin",
    label: "Phase 4",
    sub: "Backend Admin",
    badge: "Global · Network · Field Builder · CMS",
  },
]

const SCREEN_STATES: { id: ScreenState; label: string; badge: string }[] = [
  { id: "normal", label: "Normal State", badge: "Live Interactive View" },
  { id: "loading", label: "Loading State", badge: "Skeleton & Spinner" },
  { id: "empty", label: "Empty State", badge: "Zero-data placeholder" },
  { id: "error", label: "Error State", badge: "API Exception & Retry" },
  { id: "forbidden", label: "Forbidden (403)", badge: "Tenant RLS Restricted" },
  { id: "offline", label: "Offline Mode", badge: "Network lost banner" },
]

export default function App({ initialPhase = "app", initialAdminView }: { initialPhase?: Phase; initialAdminView?: any } = {}) {
  const [phase, setPhase] = useState<Phase>(initialPhase)
  const [screenState, setScreenState] = useState<ScreenState>("normal")

  const currentTitle = PHASES.find(p => p.id === phase)?.sub || "Remote Screen"

  if (phase === "app")
    return (
      <div className="flex flex-col h-screen">
        <PhaseNav phase={phase} setPhase={setPhase} screenState={screenState} setScreenState={setScreenState} minimal />
        <div className="flex-1 overflow-hidden">
          <RemoteStateWrapper state={screenState} onReset={() => setScreenState("normal")} onRetry={() => setScreenState("normal")} screenName="Professional Network">
            <LinkedInApp />
          </RemoteStateWrapper>
        </div>
      </div>
    )

  if (phase === "builder")
    return (
      <div className="flex flex-col h-screen">
        <PhaseNav phase={phase} setPhase={setPhase} screenState={screenState} setScreenState={setScreenState} minimal />
        <div className="flex-1 overflow-hidden">
          <RemoteStateWrapper state={screenState} onReset={() => setScreenState("normal")} onRetry={() => setScreenState("normal")} screenName="Website Builder">
            <CMSBuilder />
          </RemoteStateWrapper>
        </div>
      </div>
    )

  if (phase === "admin")
    return (
      <div className="flex flex-col h-screen">
        <PhaseNav phase={phase} setPhase={setPhase} screenState={screenState} setScreenState={setScreenState} minimal />
        <div className="flex-1 overflow-hidden">
          <RemoteStateWrapper state={screenState} onReset={() => setScreenState("normal")} onRetry={() => setScreenState("normal")} screenName="Backend Admin Panel">
            <AdminPanel initialView={initialAdminView} />
          </RemoteStateWrapper>
        </div>
      </div>
    )

  return (
    <div className="min-h-screen bg-[#f8fafc]">
      <PhaseNav phase={phase} setPhase={setPhase} screenState={screenState} setScreenState={setScreenState} />
      <DesignSystem screenState={screenState} setScreenState={setScreenState} />
    </div>
  )
}

function PhaseNav({
  phase,
  setPhase,
  screenState,
  setScreenState,
  minimal,
}: {
  phase: Phase
  setPhase: (p: Phase) => void
  screenState: ScreenState
  setScreenState: (s: ScreenState) => void
  minimal?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [stateOpen, setStateOpen] = useState(false)

  if (minimal) {
    return (
      <div className="fixed bottom-6 left-6 z-50 flex items-center gap-2">
        <div className="relative">
          <button
            aria-label="Open platform settings"
            aria-expanded={open}
            onClick={() => { setOpen(v => !v); setStateOpen(false); }}
            className="grid h-10 w-10 place-items-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-lg transition-colors hover:bg-slate-50 hover:text-teal-700"
          >
            <Settings2 size={20} />
          </button>
          {open && (
            <div className="absolute bottom-14 left-0 mb-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-2xl">
              <p className="px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Platform Views (Phases)
              </p>
              {PHASES.map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    setPhase(p.id)
                    setOpen(false)
                  }}
                  className={`w-full rounded-md px-3 py-2 text-left text-xs transition-colors ${
                    phase === p.id
                      ? "bg-teal-50 font-semibold text-teal-700"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span className="block">{p.sub}</span>
                  <span className="text-[10px] font-normal text-slate-400">
                    {p.badge}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="relative">
          <button
            aria-label="Simulate remote screen state (AGENTS.md Rule 6)"
            onClick={() => { setStateOpen(v => !v); setOpen(false); }}
            className={`flex h-10 items-center gap-2 rounded-full border px-3 text-xs font-semibold shadow-lg transition-colors ${
              screenState === "normal"
                ? "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-teal-700"
                : "border-teal-600 bg-teal-600 text-white hover:bg-teal-700"
            }`}
          >
            <Activity size={16} className={screenState !== "normal" ? "animate-pulse" : ""} />
            <span className="capitalize">{screenState} State</span>
          </button>
          {stateOpen && (
            <div className="absolute bottom-14 left-0 mb-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-2xl">
              <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Remote States (Rule 6)
                </span>
                <span className="text-[9px] font-semibold bg-teal-50 text-teal-700 px-1.5 py-0.5 rounded">
                  RLS / Query Simulator
                </span>
              </div>
              <div className="py-1">
                {SCREEN_STATES.map((st) => (
                  <button
                    key={st.id}
                    onClick={() => {
                      setScreenState(st.id)
                      setStateOpen(false)
                    }}
                    className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-xs transition-colors ${
                      screenState === st.id
                        ? "bg-teal-50 font-semibold text-teal-700"
                        : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <div>
                      <span className="block">{st.label}</span>
                      <span className="text-[10px] font-normal text-slate-400">{st.badge}</span>
                    </div>
                    {screenState === st.id && <Check size={14} className="text-teal-600 shrink-0" />}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="bg-slate-900 border-b border-white/5 sticky top-0 z-50 shadow-md">
      <div className="max-w-7xl mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2.5 mr-2">
            <div className="w-8 h-8 rounded-lg bg-teal-600 shadow-sm flex items-center justify-center">
              <span className="text-white font-bold text-sm">N</span>
            </div>
            <div>
              <p className="text-white font-semibold text-sm tracking-tight">AlumniCommons Platform</p>
              <p className="text-white/40 text-[10px]">Design Reference</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {PHASES.map((p) => (
              <button
                key={p.id}
                onClick={() => setPhase(p.id)}
                className={`flex flex-col items-start px-3.5 py-2 rounded-xl border transition-all duration-200
                  ${
                    phase === p.id
                      ? "bg-teal-500/10 border-teal-500/30 text-white shadow-sm"
                      : "border-transparent text-white/50 hover:text-white hover:bg-white/5"
                  }`}
              >
                <span className="text-[9px] font-semibold uppercase tracking-widest text-[#0d9488]">
                  {p.label}
                </span>
                <span className="text-xs font-semibold">{p.sub}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-4">
          <TenantSwitcher isDark={true} />

          <div className="flex items-center gap-3 bg-white/5 border border-white/10 rounded-xl p-1.5 px-3">
            <span className="text-[11px] font-semibold text-white/60 uppercase tracking-wider mr-1 flex items-center gap-1.5">
              <Activity size={13} className="text-teal-400" />
              Rule 6 Simulator:
            </span>
          <select
            value={screenState}
            onChange={(e) => setScreenState(e.target.value as ScreenState)}
            className="bg-slate-800 text-white text-xs font-semibold rounded-lg px-2.5 py-1 border border-white/15 outline-none cursor-pointer hover:bg-slate-700 transition"
          >
            {SCREEN_STATES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          {screenState !== "normal" && (
            <button
              onClick={() => setScreenState("normal")}
              title="Reset state to Normal"
              className="p-1 text-white/70 hover:text-white rounded hover:bg-white/10 transition"
            >
              <RefreshCw size={12} />
            </button>
          )}
        </div>
        </div>
      </div>
    </div>
  )
}
