"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp, BrainCircuit, Calendar, FileText, Lightbulb, Loader2, PenSquare, Search, Sparkles,
  Square, Trophy, Users, Zap,
} from "lucide-react";
import { useApp } from "./store";
import { SiteShell } from "./site-shell";
import { Avatar, Btn, Pill, cx } from "./ui";
import type { AiChatTurn } from "./types";

/* ---------------- markdown-lite renderer (bold, bullets, code, headings) ---------------- */

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = regex.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const token = m[0];
    if (token.startsWith("**")) {
      parts.push(<strong key={`${keyPrefix}-b${i}`} className="font-bold" style={{ color: "var(--st-text)" }}>{token.slice(2, -2)}</strong>);
    } else {
      parts.push(<code key={`${keyPrefix}-c${i}`} className="rounded bg-[var(--st-surface-2)] px-1.5 py-0.5 font-mono-technical text-[12px]" style={{ color: "var(--st-accent-strong)" }}>{token.slice(1, -1)}</code>);
    }
    last = m.index + token.length;
    i += 1;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function MarkdownLite({ text }: { text: string }) {
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  let listBuffer: string[] = [];
  const flush = (key: string) => {
    if (!listBuffer.length) return;
    blocks.push(
      <ul key={`ul-${key}`} className="my-1.5 flex flex-col gap-1 pl-1">
        {listBuffer.map((li, i) => (
          <li key={i} className="flex gap-2 text-[13.5px] leading-relaxed" style={{ color: "var(--st-text-2)" }}>
            <span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--st-accent)" }} />
            <span>{renderInline(li, `${key}-${i}`)}</span>
          </li>
        ))}
      </ul>,
    );
    listBuffer = [];
  };
  lines.forEach((raw, idx) => {
    const line = raw.trimEnd();
    if (/^[-*•]\s+/.test(line)) {
      listBuffer.push(line.replace(/^[-*•]\s+/, ""));
      return;
    }
    flush(String(idx));
    if (!line.trim()) return;
    if (/^#{1,3}\s+/.test(line)) {
      blocks.push(<p key={idx} className="mt-2 text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{line.replace(/^#{1,3}\s+/, "")}</p>);
    } else if (/^\d+[.)]\s+/.test(line)) {
      blocks.push(<p key={idx} className="text-[13.5px] leading-relaxed" style={{ color: "var(--st-text-2)" }}>{renderInline(line, String(idx))}</p>);
    } else {
      blocks.push(<p key={idx} className="text-[13.5px] leading-relaxed" style={{ color: "var(--st-text-2)" }}>{renderInline(line, String(idx))}</p>);
    }
  });
  flush("end");
  return <div className="flex flex-col gap-1">{blocks}</div>;
}

/* ---------------- suggested tools (daily work drivers) ---------------- */

const TOOLS: { icon: React.ElementType; label: string; prompt: string; hint: string }[] = [
  { icon: PenSquare, label: "Draft an announcement", hint: "Committee-ready copy in one pass", prompt: "Draft a short announcement for the Dhaka Chapter autumn mixer on 11 Oct — include the lightning-talk line-up and ticket prices." },
  { icon: Search, label: "Find people & companies", hint: "Who to talk to, fast", prompt: "Which alumni work at Delta Systems, and what is the company hiring for right now?" },
  { icon: FileText, label: "Polish my CV bullets", hint: "Quantified, ATS-safe", prompt: "Rewrite these CV bullets so they quantify impact: 'worked on payments', 'helped mentor juniors', 'made dashboard'." },
  { icon: Calendar, label: "Plan my reunion week", hint: "Agenda & logistics", prompt: "Plan my Silver-Jubilee reunion week: the gala, the 5K charity run, and the town hall — what should I book first?" },
  { icon: Trophy, label: "Prep for the trivia game", hint: "Arcade warm-up", prompt: "Quiz me with 5 questions about RUAA history and campus lore — one at a time, then score me." },
  { icon: Lightbulb, label: "Summarise a thread", hint: "Long debates, short takeaways", prompt: "Summarise what I should know before the reunion format town hall on 18 Sep." },
  { icon: Users, label: "Mentor session agenda", hint: "30 minutes that count", prompt: "Build a 30-minute mentorship session agenda for a final-year student who wants to break into cloud engineering." },
];

/* ---------------- the screen ---------------- */

export function AssistantScreen() {
  const { aiTurns, pushAiTurn, patchAiTurn, resetAiChat, chargeAiMessage, currentMember, signedIn, navigate, aiPointsPerMessage, aiUsageForMe } = useApp();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const taRef = useRef<HTMLTextAreaElement | null>(null);

  const visibleTurns = useMemo(() => aiTurns.filter((t) => t.role === "assistant" || t.text.trim()), [aiTurns]);
  const pointsSpent = aiUsageForMe.reduce((s, u) => s + u.pointsCost, 0);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [aiTurns.length, typed]);

  /* typewriter reveal for the latest assistant reply */
  const reveal = (full: string, turnId: string) => {
    let i = 0;
    const step = Math.max(2, Math.ceil(full.length / 90));
    const timer = setInterval(() => {
      i += step;
      if (i >= full.length) {
        clearInterval(timer);
        setTyped(null);
        patchAiTurn(turnId, { streaming: false });
      } else {
        setTyped(full.slice(0, i));
      }
    }, 16);
  };

  const send = async (text?: string) => {
    const message = (text ?? input).trim();
    if (!message || busy) return;
    if (!signedIn) {
      navigate("/login");
      return;
    }
    const charge = chargeAiMessage();
    if (!charge.ok) {
      pushAiTurn({ id: `ai-${Date.now()}`, role: "assistant", text: `I couldn't process that — ${charge.reason ?? "not enough points"}. Open the Games arcade to top up, or come back tomorrow for the free daily message.`, date: "Just now", error: true });
      return;
    }
    setInput("");
    setBusy(true);
    const userTurn: AiChatTurn = { id: `ai-${Date.now()}`, role: "user", text: message, date: "Just now" };
    pushAiTurn(userTurn);
    const replyId = `ai-${Date.now() + 1}`;
    pushAiTurn({ id: replyId, role: "assistant", text: "", date: "Just now", streaming: true });

    const history = aiTurns
      .filter((t) => !t.error && t.text.trim() && !t.streaming)
      .map((t) => ({ role: t.role, content: t.text }));

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: [...history, { role: "user", content: message }] }),
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const data = await res.json();
      const content: string = data.content ?? "";
      patchAiTurn(replyId, { text: content });
      setBusy(false);
      reveal(content, replyId);
    } catch {
      patchAiTurn(replyId, { text: "The assistant is unreachable right now — the model service didn't respond. Your points were returned; try again in a moment.", error: true, streaming: false });
      setBusy(false);
    }
  };

  if (!signedIn) {
    return (
      <SiteShell>
        <div className="mx-auto flex max-w-xl flex-col items-center py-16 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-2xl text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}>
            <BrainCircuit size={26} aria-hidden />
          </span>
          <h1 className="mt-4 text-[22px] font-bold" style={{ color: "var(--st-text)" }}>RUAA AI Assistant</h1>
          <p className="mt-2 text-[14px]" style={{ color: "var(--st-text-2)" }}>
            A points-powered assistant for the whole network: draft announcements, find alumni, plan events and summarise threads.
            Sign in to start — every message costs {aiPointsPerMessage} reward points.
          </p>
          <div className="mt-5 flex gap-2">
            <Btn variant="primary" onClick={() => navigate("/login")}>Sign in to chat</Btn>
            <Btn variant="secondary" onClick={() => navigate("/games")}>Earn points in the arcade</Btn>
          </div>
        </div>
      </SiteShell>
    );
  }

  return (
    <SiteShell wide>
      <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
        {/* left rail: tools + usage */}
        <aside className="flex flex-col gap-3 self-start lg:sticky lg:top-[calc(var(--st-header-h)+16px)]">
          <Btn variant="secondary" block icon={<PenSquare size={14} aria-hidden />} onClick={() => { resetAiChat(); setTyped(null); }}>New conversation</Btn>
          <div className="rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-2" style={{ borderColor: "var(--st-border)" }}>
            <p className="px-2 pb-1.5 pt-1 text-[10.5px] font-bold uppercase tracking-wider text-[var(--st-muted)]">Daily tools</p>
            <div className="flex flex-col">
              {TOOLS.map((t) => (
                <button key={t.label} type="button" disabled={busy}
                  onClick={() => send(t.prompt)}
                  className="t-anim flex items-start gap-2.5 rounded-[var(--st-radius-ctl)] px-2 py-2 text-left hover:bg-[var(--st-surface-2)] disabled:opacity-50">
                  <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
                    <t.icon size={15} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[12.5px] font-semibold" style={{ color: "var(--st-text)" }}>{t.label}</span>
                    <span className="block truncate text-[11px] text-[var(--st-text-2)]">{t.hint}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-3" style={{ borderColor: "var(--st-border)" }}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11.5px] font-bold" style={{ color: "var(--st-text)" }}>Usage meter</p>
              <Pill tone="accent">{aiPointsPerMessage} pts / message</Pill>
            </div>
            <div className="mt-2.5 flex items-center justify-between text-[12px]" style={{ color: "var(--st-text-2)" }}>
              <span>Points balance</span>
              <span className="font-mono-technical font-bold" style={{ color: "var(--st-accent-strong)" }}>{currentMember?.points ?? 0}</span>
            </div>
            <div className="mt-1 flex items-center justify-between text-[12px]" style={{ color: "var(--st-text-2)" }}>
              <span>Spent on AI here</span>
              <span className="font-mono-technical font-bold">{pointsSpent}</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: "var(--st-surface-2)" }}>
              <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, (pointsSpent / Math.max(1, pointsSpent + (currentMember?.points ?? 0))) * 100)}%`, background: "linear-gradient(90deg, var(--st-accent), var(--st-accent-strong))" }} />
            </div>
            <p className="mt-2 text-[11px] leading-snug text-[var(--st-muted)]">Earn more: games, posts, events and mentorship all pay points into the same balance.</p>
          </div>
        </aside>

        {/* chat column */}
        <section className="flex min-h-[70vh] flex-col overflow-hidden rounded-[var(--st-radius-card)] border bg-[var(--st-surface)]" style={{ borderColor: "var(--st-border)" }}>
          <header className="flex items-center gap-2.5 border-b px-4 py-3" style={{ borderColor: "var(--st-border)" }}>
            <span className="grid h-8 w-8 place-items-center rounded-[10px] text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}>
              <Sparkles size={16} aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-bold" style={{ color: "var(--st-text)" }}>RUAA Assistant</p>
              <p className="text-[11.5px] text-[var(--st-text-2)]">Connected to network people, events, jobs, courses & points</p>
            </div>
            <span className="hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold sm:flex" style={{ background: "var(--st-surface-2)", color: "var(--st-text-2)" }}>
              <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: busy ? "var(--st-warning)" : "var(--st-success)" }} />
              {busy ? "Thinking…" : "Ready"}
            </span>
          </header>

          <div className="flex-1 overflow-y-auto px-4 py-5">
            <div className="mx-auto flex max-w-[760px] flex-col gap-5">
              {visibleTurns.map((turn) => (
                <div key={turn.id} className={cx("flex gap-3", turn.role === "user" ? "justify-end" : "")}>
                  {turn.role === "assistant" && (
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}>
                      <Sparkles size={15} aria-hidden />
                    </span>
                  )}
                  <div className={cx("max-w-[85%] rounded-[var(--st-radius-card)] px-4 py-3", turn.role === "user" ? "rounded-br-sm text-white" : "rounded-tl-sm border")}
                    style={turn.role === "user"
                      ? { background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }
                      : { borderColor: turn.error ? "var(--st-danger)" : "var(--st-border)", background: turn.error ? "var(--st-danger-subtle, rgba(190,18,60,0.06))" : "var(--st-surface-2)" }}>
                    {turn.role === "user" ? (
                      <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed">{turn.text}</p>
                    ) : turn.streaming ? (
                      <span className="flex items-center gap-2 text-[13px]" style={{ color: "var(--st-text-2)" }}>
                        <Loader2 size={14} className="animate-spin" aria-hidden /> Thinking
                        <span className="flex gap-0.5" aria-hidden>
                          <span className="st-dot-anim h-1 w-1 rounded-full" style={{ background: "var(--st-accent)" }} />
                          <span className="st-dot-anim h-1 w-1 rounded-full" style={{ background: "var(--st-accent)", animationDelay: "0.15s" }} />
                          <span className="st-dot-anim h-1 w-1 rounded-full" style={{ background: "var(--st-accent)", animationDelay: "0.3s" }} />
                        </span>
                      </span>
                    ) : (
                      <MarkdownLite text={typed !== null && turn.id === aiTurns[aiTurns.length - 1]?.id ? typed : turn.text} />
                    )}
                  </div>
                  {turn.role === "user" && (
                    <Avatar name={currentMember?.name ?? "Me"} hue={currentMember?.hue ?? 140} size={32} src={currentMember?.avatarUrl} />
                  )}
                </div>
              ))}
              <div ref={endRef} />
            </div>
          </div>

          {/* composer */}
          <div className="border-t px-4 py-3" style={{ borderColor: "var(--st-border)" }}>
            <div className="mx-auto max-w-[760px]">
              <div className="flex items-end gap-2 rounded-[var(--st-radius-card)] border bg-[var(--st-surface-2)] px-3 py-2" style={{ borderColor: busy ? "var(--st-accent)" : "var(--st-border-strong)" }}>
                <textarea
                  ref={taRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
                  rows={1}
                  placeholder="Ask about members, events, jobs — or ask it to draft something for you…"
                  aria-label="Message the RUAA assistant"
                  className="max-h-32 min-h-[24px] flex-1 resize-none bg-transparent text-[13.5px] outline-none placeholder:text-[var(--st-muted)]"
                  style={{ color: "var(--st-text)" }}
                />
                <button type="button" onClick={() => (busy ? undefined : send())} disabled={busy || !input.trim()}
                  aria-label={busy ? "Generating reply" : "Send message"}
                  className="t-anim grid h-9 w-9 shrink-0 place-items-center rounded-full text-white disabled:opacity-40"
                  style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}>
                  {busy ? <Square size={13} aria-hidden /> : <ArrowUp size={16} aria-hidden />}
                </button>
              </div>
              <div className="mt-1.5 flex items-center justify-between px-1 text-[11px] text-[var(--st-muted)]">
                <span className="flex items-center gap-1"><Zap size={10} aria-hidden /> {aiPointsPerMessage} points per message · Enter to send, Shift+Enter for a new line</span>
                <span className="hidden items-center gap-1 sm:flex"><BrainCircuit size={10} aria-hidden /> GLM · RUAA context loaded</span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </SiteShell>
  );
}
