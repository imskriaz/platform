'use client';
import React from "react"
import {
  Loader2,
  AlertCircle,
  ShieldAlert,
  WifiOff,
  RefreshCw,
  FolderOpen,
  PlusCircle,
  ArrowLeft,
  CheckCircle2,
} from "lucide-react"

export type ScreenState = "normal" | "loading" | "empty" | "error" | "forbidden" | "offline"

interface RemoteStateWrapperProps {
  state: ScreenState
  onReset?: () => void
  onRetry?: () => void
  children: React.ReactNode
  screenName?: string
}

export function RemoteStateWrapper({
  state,
  onReset,
  onRetry,
  children,
  screenName = "Remote Screen",
}: RemoteStateWrapperProps) {
  const handleRetry = () => {
    if (onRetry) onRetry()
    else if (onReset) onReset()
  }

  if (state === "loading") {
    return (
      <div className="flex h-full min-h-[500px] w-full flex-col bg-slate-50 p-6 animate-pulse">
        <div className="mb-6 flex items-center justify-between border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-100 text-teal-600">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
            <div>
              <div className="h-4 w-32 rounded bg-slate-200" />
              <div className="mt-1 h-3 w-48 rounded bg-slate-200/60" />
            </div>
          </div>
          <div className="flex gap-2">
            <div className="h-8 w-24 rounded-lg bg-slate-200" />
            <div className="h-8 w-8 rounded-lg bg-slate-200" />
          </div>
        </div>
        <div className="grid flex-1 grid-cols-1 gap-6 md:grid-cols-3">
          <div className="col-span-2 space-y-4">
            <div className="h-32 w-full rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-slate-200" />
                <div className="space-y-1.5 flex-1">
                  <div className="h-3.5 w-1/4 rounded bg-slate-200" />
                  <div className="h-2.5 w-1/3 rounded bg-slate-200/60" />
                </div>
              </div>
              <div className="mt-4 space-y-2">
                <div className="h-3 w-3/4 rounded bg-slate-200" />
                <div className="h-3 w-1/2 rounded bg-slate-200/80" />
              </div>
            </div>
            <div className="h-48 w-full rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="space-y-2">
                <div className="h-4 w-1/3 rounded bg-slate-200" />
                <div className="h-28 w-full rounded-lg bg-slate-100" />
              </div>
            </div>
          </div>
          <div className="space-y-4">
            <div className="h-40 rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
              <div className="h-4 w-1/2 rounded bg-slate-200" />
              <div className="h-3 w-full rounded bg-slate-100" />
              <div className="h-3 w-full rounded bg-slate-100" />
              <div className="h-3 w-4/5 rounded bg-slate-100" />
            </div>
            <div className="h-32 rounded-xl border border-slate-200 bg-white p-4 shadow-xs" />
          </div>
        </div>
      </div>
    )
  }

  if (state === "empty") {
    return (
      <div className="flex h-full min-h-[500px] w-full flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-teal-50 border border-teal-100 text-teal-600 shadow-sm">
          <FolderOpen size={32} />
        </div>
        <h3 className="mt-4 text-base font-bold text-slate-900">No Data Found for {screenName}</h3>
        <p className="mt-1.5 max-w-sm text-sm text-slate-500 leading-relaxed">
          There are currently no records or entities registered under this tenant view. Create your first entry to get started.
        </p>
        <div className="mt-6 flex items-center gap-3">
          <button
            onClick={handleRetry}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-teal-700"
          >
            <PlusCircle size={16} />
            Create New Entry
          </button>
          {onReset && (
            <button
              onClick={onReset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Reset View
            </button>
          )}
        </div>
      </div>
    )
  }

  if (state === "error") {
    return (
      <div className="flex h-full min-h-[500px] w-full flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-red-50 border border-red-100 text-red-600 shadow-sm">
          <AlertCircle size={32} />
        </div>
        <h3 className="mt-4 text-base font-bold text-slate-900">Failed to Load {screenName}</h3>
        <p className="mt-1.5 max-w-md text-sm text-slate-500 leading-relaxed">
          A remote endpoint exception occurred while syncing state from TanStack Query. The operation was aborted after 3 failed retries.
        </p>
        <div className="mt-4 rounded-lg bg-red-50/50 border border-red-100 px-3 py-2 font-mono text-[11px] text-red-700">
          ERR_TENANT_CONTEXT_TIMED_OUT (HTTP 502 Bad Gateway)
        </div>
        <div className="mt-6 flex items-center gap-3">
          <button
            onClick={handleRetry}
            className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-red-700"
          >
            <RefreshCw size={15} className="animate-spin-once" />
            Retry Request
          </button>
          {onReset && (
            <button
              onClick={onReset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Cancel
            </button>
          )}
        </div>
      </div>
    )
  }

  if (state === "forbidden") {
    return (
      <div className="flex h-full min-h-[500px] w-full flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-50 border border-amber-100 text-amber-600 shadow-sm">
          <ShieldAlert size={32} />
        </div>
        <h3 className="mt-4 text-base font-bold text-slate-900">403 Forbidden: Tenant Access Denied</h3>
        <p className="mt-1.5 max-w-md text-sm text-slate-500 leading-relaxed">
          Your active session lacks required role authorizations or fails Row-Level Security (RLS) evaluation for this organization realm.
        </p>
        <div className="mt-4 rounded-lg bg-amber-50/70 border border-amber-200 px-3 py-2 text-xs text-amber-800 font-medium">
          🔒 Tenant context must resolve via verified hostname/auth claims.
        </div>
        <div className="mt-6 flex items-center gap-3">
          {onReset && (
            <button
              onClick={onReset}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
            >
              <ArrowLeft size={16} />
              Return to Authorized View
            </button>
          )}
        </div>
      </div>
    )
  }

  if (state === "offline") {
    return (
      <div className="flex flex-col h-full w-full">
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2 text-amber-900 flex items-center justify-between text-xs font-medium shrink-0">
          <div className="flex items-center gap-2">
            <WifiOff size={15} className="text-amber-700 animate-pulse" />
            <span>
              <strong>Offline Mode Active:</strong> Network connectivity lost. Viewing cached local state from TanStack Query.
            </span>
          </div>
          <button
            onClick={handleRetry}
            className="inline-flex items-center gap-1 rounded bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-amber-700"
          >
            <RefreshCw size={11} />
            Reconnect & Retry
          </button>
        </div>
        <div className="flex-1 overflow-auto opacity-80 pointer-events-auto">
          {children}
        </div>
      </div>
    )
  }

  return <>{children}</>
}
