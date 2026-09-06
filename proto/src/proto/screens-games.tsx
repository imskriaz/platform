"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, Brain, Crown, Gamepad2, Heart, Lightbulb, Medal, Maximize2, Minimize2, Play, RotateCcw, Shuffle, Sparkles, Timer, Trophy, Type, Users, Zap, MousePointerClick,
} from "lucide-react";
import { useApp } from "./store";
import { SiteShell } from "./site-shell";
import { Avatar, Btn, EmptyState, Field, Modal, PageHead, Pill, Select, Textarea, TextInput, cx } from "./ui";
import { useAccess, LockChip } from "./access";
import type { GameDef, PcLevel } from "./types";
import { gameQuizBanks, gameMemoryDecks, gameWordPuzzles, gameReactionTargets, gameTypingPassage } from "./data";

const KIND_META: Record<GameDef["kind"], { icon: React.ElementType; label: string; skill: string }> = {
  quiz: { icon: Lightbulb, label: "Quiz", skill: "Knowledge" },
  trivia: { icon: Brain, label: "Trivia", skill: "Knowledge" },
  memory: { icon: Shuffle, label: "Memory", skill: "Recall" },
  word: { icon: Type, label: "Word", skill: "Language" },
  reaction: { icon: MousePointerClick, label: "Reaction", skill: "Speed" },
  typing: { icon: Zap, label: "Typing", skill: "Speed" },
  chess: { icon: Crown, label: "Chess", skill: "Strategy" },
};

/* PC opponent levels — used solo-side for duels and head-to-head for chess */
const PC_LEVELS: { key: PcLevel; label: string; hint: string; strength: number }[] = [
  { key: "casual", label: "Casual", hint: "Plays friendly, forgiving moves", strength: 0.5 },
  { key: "sharp", label: "Sharp", hint: "Solid play — punishes mistakes", strength: 0.75 },
  { key: "master", label: "Master", hint: "Plays for the win", strength: 1 },
];

/** A simulated PC score for score-based duels (quiz, word, typing…). */
function pcScoreFor(level: PcLevel, game: GameDef): number {
  const ceiling = game.kind === "typing" ? 420 : game.kind === "memory" ? 700 : 1600;
  const s = PC_LEVELS.find((p) => p.key === level)!.strength;
  const wobble = 0.85 + Math.random() * 0.3;
  return Math.round(ceiling * s * wobble);
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ================= Quiz / trivia engine ================= */

function QuizGame({ game, onDone }: { game: GameDef; onDone: (score: number) => void }) {
  const bank = gameQuizBanks[game.id] ?? [];
  const questions = useMemo(() => shuffle(bank).slice(0, 8), [game.id]);
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);

  if (!questions.length) return <EmptyState icon={<Brain size={18} />} title="Question bank empty" body="This game's questions are being written." />;

  const q = questions[idx];
  const choose = (i: number) => {
    if (picked != null) return;
    setPicked(i);
    const right = i === q.correct;
    if (right) {
      setScore((s) => s + 100 + streak * 25);
      setStreak((s) => s + 1);
    } else setStreak(0);
    setTimeout(() => {
      if (idx + 1 >= questions.length) onDone(score + (right ? 100 + streak * 25 : 0));
      else { setIdx(idx + 1); setPicked(null); }
    }, 850);
  };

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center">
      <div className="mb-4 flex w-full items-center justify-between text-[12px] font-semibold" style={{ color: "var(--st-text-2)" }}>
        <span>Question {idx + 1} / {questions.length}</span>
        <span className="flex items-center gap-3">
          {streak > 1 && <Pill tone="accent">🔥 {streak} streak</Pill>}
          <span className="font-mono-technical font-bold" style={{ color: "var(--st-accent-strong)" }}>{score}</span>
        </span>
      </div>
      <div className="h-1 w-full overflow-hidden rounded-full" style={{ background: "var(--st-surface-2)" }}>
        <div className="h-full transition-all" style={{ width: `${((idx + (picked != null ? 1 : 0)) / questions.length) * 100}%`, background: "var(--st-accent)" }} />
      </div>
      <p className="mt-5 text-center text-[16.5px] font-bold leading-snug" style={{ color: "var(--st-text)" }}>{q.q}</p>
      <div className="mt-5 grid w-full gap-2.5">
        {q.a.map((a, i) => {
          const isCorrect = picked != null && i === q.correct;
          const isWrong = picked === i && i !== q.correct;
          return (
            <button key={i} type="button" onClick={() => choose(i)} disabled={picked != null}
              className={cx("t-anim flex items-center gap-3 rounded-[var(--st-radius-ctl)] border px-4 py-3 text-left text-[13.5px] font-semibold")}
              style={{
                borderColor: isCorrect ? "var(--st-success)" : isWrong ? "var(--st-danger)" : "var(--st-border-strong)",
                background: isCorrect ? "var(--st-success-subtle)" : isWrong ? "var(--st-danger-subtle)" : "var(--st-surface)",
                color: "var(--st-text)",
              }}>
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[11.5px] font-bold" style={{ background: "var(--st-surface-2)", color: "var(--st-text-2)" }}>
                {String.fromCharCode(65 + i)}
              </span>
              {a}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ================= Memory pairs engine ================= */

function MemoryGame({ game, onDone }: { game: GameDef; onDone: (score: number) => void }) {
  const deck = gameMemoryDecks[game.id] ?? [];
  const cards = useMemo(() => shuffle([...deck.flatMap((d, i) => [
    { key: `l${i}`, pair: i, text: d.left, side: "left" as const },
    { key: `r${i}`, pair: i, text: d.right, side: "right" as const },
  ])]), [game.id]);
  const [flipped, setFlipped] = useState<string[]>([]);
  const [matched, setMatched] = useState<number[]>([]);
  const [lives, setLives] = useState(3);
  const [moves, setMoves] = useState(0);

  const flip = (key: string, pair: number) => {
    if (flipped.length >= 2 || flipped.includes(key) || matched.includes(pair)) return;
    const next = [...flipped, key];
    setFlipped(next);
    if (next.length === 2) {
      setMoves((m) => m + 1);
      const [a, b] = next.map((k) => cards.find((c) => c.key === k)!);
      if (a.pair === b.pair) {
        setMatched((mm) => [...mm, a.pair]);
        setTimeout(() => setFlipped([]), 420);
      } else {
        setLives((l) => l - 1);
        setTimeout(() => setFlipped([]), 750);
      }
    }
  };

  useEffect(() => {
    if (matched.length === deck.length && deck.length) onDone(Math.max(120, 600 - moves * 15 + lives * 40));
    else if (lives <= 0) onDone(40);
  }, [matched.length, lives]);

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-3 flex items-center justify-between text-[12px] font-semibold" style={{ color: "var(--st-text-2)" }}>
        <span className="flex items-center gap-1">{Array.from({ length: 3 }).map((_, i) => (
          <Heart key={i} size={13} aria-hidden style={{ color: i < lives ? "var(--st-danger)" : "var(--st-border-strong)" }} fill={i < lives ? "var(--st-danger)" : "none"} />
        ))}</span>
        <span>{matched.length} / {deck.length} pairs · {moves} moves</span>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {cards.map((c) => {
          const open = flipped.includes(c.key) || matched.includes(c.pair);
          return (
            <button key={c.key} type="button" onClick={() => flip(c.key, c.pair)}
              className="t-anim grid min-h-[64px] place-items-center rounded-[var(--st-radius-ctl)] border px-1.5 py-2 text-center text-[11.5px] font-semibold leading-tight"
              style={{
                borderColor: open ? "var(--st-accent)" : "var(--st-border-strong)",
                background: matched.includes(c.pair) ? "var(--st-accent-subtle)" : open ? "var(--st-surface)" : "var(--st-surface-2)",
                color: open ? "var(--st-text)" : "transparent",
              }}>
              {open ? c.text : "◆"}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ================= Word scramble engine ================= */

function WordGame({ onDone }: { onDone: (score: number) => void }) {
  const puzzles = useMemo(() => shuffle(gameWordPuzzles).slice(0, 6), []);
  const [idx, setIdx] = useState(0);
  const [guess, setGuess] = useState("");
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(20);
  const [feedback, setFeedback] = useState<"none" | "right" | "wrong" | "skip">("none");

  useEffect(() => {
    if (feedback !== "none") return;
    const t = setInterval(() => setTimeLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [idx, feedback]);

  const scrambled = useMemo(() => shuffle(puzzles[idx].word.split("")).join(""), [idx]);

  const advance = (ok: boolean) => {
    const gained = ok ? 100 + Math.min(100, timeLeft * 5) : 0;
    setScore((s) => s + gained);
    setFeedback(ok ? "right" : "wrong");
    setTimeout(() => {
      if (idx + 1 >= puzzles.length) onDone(score + gained);
      else { setIdx(idx + 1); setGuess(""); setTimeLeft(20); setFeedback("none"); }
    }, 800);
  };

  useEffect(() => {
    if (timeLeft !== 0 || feedback !== "none") return;
    const timer = window.setTimeout(() => advance(false), 0);
    return () => window.clearTimeout(timer);
  }, [timeLeft, feedback]);

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center">
      <div className="mb-4 flex w-full items-center justify-between text-[12px] font-semibold" style={{ color: "var(--st-text-2)" }}>
        <span>Word {idx + 1} / {puzzles.length}</span>
        <span className="flex items-center gap-2">
          <Timer size={13} aria-hidden style={{ color: timeLeft <= 5 ? "var(--st-danger)" : undefined }} /> {timeLeft}s
          <span className="font-mono-technical font-bold" style={{ color: "var(--st-accent-strong)" }}>{score}</span>
        </span>
      </div>
      <div className="h-1 w-full overflow-hidden rounded-full" style={{ background: "var(--st-surface-2)" }}>
        <div className="h-full transition-all duration-1000" style={{ width: `${(timeLeft / 20) * 100}%`, background: timeLeft <= 5 ? "var(--st-danger)" : "var(--st-accent)" }} />
      </div>
      <p className="mt-6 select-none font-mono-technical text-[30px] font-bold tracking-[0.3em]" style={{ color: "var(--st-text)" }}>{scrambled}</p>
      <p className="mt-2 text-[13px]" style={{ color: "var(--st-text-2)" }}>Hint: {puzzles[idx].hint}</p>
      <form className="mt-5 flex w-full gap-2" onSubmit={(e) => { e.preventDefault(); if (guess.trim().toUpperCase() === puzzles[idx].word) advance(true); else setFeedback("wrong"); }}>
        <input
          value={guess}
          onChange={(e) => { setGuess(e.target.value); setFeedback("none"); }}
          placeholder="Type the unscrambled word…"
          aria-label="Your answer"
          className="h-11 flex-1 rounded-[var(--st-radius-ctl)] border bg-[var(--st-surface)] px-3.5 text-[14px] font-semibold uppercase tracking-wide outline-none"
          style={{ borderColor: feedback === "right" ? "var(--st-success)" : feedback === "wrong" ? "var(--st-danger)" : "var(--st-border-strong)", color: "var(--st-text)" }}
        />
        <Btn variant="primary" type="submit">Try</Btn>
      </form>
      <button type="button" className="t-anim mt-3 text-[12px] font-semibold text-[var(--st-muted)] hover:text-[var(--st-text-2)]" onClick={() => advance(false)}>Skip this word →</button>
    </div>
  );
}

/* ================= Reaction game engine ================= */

function ReactionGame({ onDone }: { onDone: (score: number) => void }) {
  const [round, setRound] = useState(0);
  const total = 8;
  const reactionBoard = useMemo(() => {
    const pool = shuffle(gameReactionTargets);
    return { target: pool[0] ?? null, decoys: pool.slice(1, 5) };
  }, [round]);
  const target = reactionBoard.target;
  const decoys = reactionBoard.decoys;
  const [score, setScore] = useState(0);
  const [flash, setFlash] = useState<"none" | "hit" | "miss">("none");

  const hit = (label: string) => {
    const ok = label === target?.label;
    setFlash(ok ? "hit" : "miss");
    if (ok) setScore((s) => s + 150);
    setTimeout(() => {
      setFlash("none");
      if (round + 1 >= total) onDone(score + (ok ? 150 : 0));
      else setRound(round + 1);
    }, 600);
  };

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center">
      <div className="mb-3 flex w-full items-center justify-between text-[12px] font-semibold" style={{ color: "var(--st-text-2)" }}>
        <span>Round {round + 1} / {total}</span>
        <span className="font-mono-technical font-bold" style={{ color: "var(--st-accent-strong)" }}>{score}</span>
      </div>
      <p className="text-[14px] font-bold" style={{ color: flash === "hit" ? "var(--st-success)" : flash === "miss" ? "var(--st-danger)" : "var(--st-text)" }}>
        {flash === "hit" ? "Direct hit! +150" : flash === "miss" ? "Wrong pin!" : "Tap the right landmark fast"}
      </p>
      <div className="mt-4 grid w-full grid-cols-2 gap-2.5 sm:grid-cols-3">
        {target && shuffle([target, ...decoys]).map((t) => (
          <button key={t.label} type="button" onClick={() => hit(t.label)}
            className="t-anim grid min-h-[64px] place-items-center rounded-[var(--st-radius-ctl)] border px-2 py-3 text-[13px] font-bold"
            style={{ borderColor: "var(--st-border-strong)", background: "var(--st-surface-2)", color: "var(--st-text)" }}>
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ================= Typing sprint engine ================= */

function TypingGame({ onDone }: { onDone: (score: number) => void }) {
  const [started, setStarted] = useState(false);
  const [typed, setTyped] = useState("");
  const [timeLeft, setTimeLeft] = useState(45);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!started) return;
    const t = setInterval(() => setTimeLeft((s) => {
      if (s <= 1) {
        clearInterval(t);
        const words = typed.trim().split(/\s+/).filter(Boolean).length;
        const correct = typed.split("").filter((c, i) => c === gameTypingPassage[i]).length;
        const accuracy = typed.length ? correct / typed.length : 0;
        onDone(Math.round((words * (0.5 + accuracy) * 10)));
        return 0;
      }
      return s - 1;
    }), 1000);
    return () => clearInterval(t);
  }, [started, typed]);

  return (
    <div className="mx-auto flex max-w-xl flex-col items-center">
      <div className="mb-3 flex w-full items-center justify-between text-[12px] font-semibold" style={{ color: "var(--st-text-2)" }}>
        <span className="flex items-center gap-1.5"><Timer size={13} aria-hidden /> {timeLeft}s left</span>
        <span>{typed.trim().split(/\s+/).filter(Boolean).length} words</span>
      </div>
      <p className="w-full rounded-[var(--st-radius-card)] border bg-[var(--st-surface-2)] p-4 text-[14px] leading-relaxed" style={{ borderColor: "var(--st-border)", color: "var(--st-text-2)" }}>
        {gameTypingPassage.split("").map((c, i) => (
          <span key={i} style={typed[i] != null ? {
            color: typed[i] === c ? "var(--st-success)" : "var(--st-danger)",
            background: typed[i] === c ? "transparent" : "var(--st-danger-subtle)",
            borderRadius: 2,
          } : undefined}>{c}</span>
        ))}
      </p>
      {!started ? (
        <Btn variant="primary" className="mt-4" icon={<Play size={14} aria-hidden />} onClick={() => { setStarted(true); inputRef.current?.focus(); }}>Start the sprint</Btn>
      ) : (
        <textarea ref={inputRef} value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus
          aria-label="Type the passage"
          className="mt-4 h-24 w-full resize-none rounded-[var(--st-radius-ctl)] border bg-[var(--st-surface)] p-3.5 text-[14px] outline-none"
          style={{ borderColor: "var(--st-border-strong)", color: "var(--st-text)" }} placeholder="Type the passage above…" />
      )}
    </div>
  );
}

/* ================= Chess duel engine (real moves, PC opponent) ================= */

type PieceCode = "p" | "n" | "b" | "r" | "q" | "k";
type Side = "w" | "b";
interface ChessPiece { t: PieceCode; c: Side }
type Board = (ChessPiece | null)[]; // 64 squares, index = rank*8+file, rank 0 = top (black side)

const PIECE_GLYPH: Record<PieceCode, { w: string; b: string }> = {
  p: { w: "♙", b: "♟" }, n: { w: "♘", b: "♞" }, b: { w: "♗", b: "♝" },
  r: { w: "♖", b: "♜" }, q: { w: "♕", b: "♛" }, k: { w: "♔", b: "♚" },
};
const PIECE_VALUE: Record<PieceCode, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

function initialBoard(): Board {
  const b: Board = new Array(64).fill(null);
  const back: PieceCode[] = ["r", "n", "b", "q", "k", "b", "n", "r"];
  for (let f = 0; f < 8; f++) {
    b[0 * 8 + f] = { t: back[f], c: "b" };
    b[1 * 8 + f] = { t: "p", c: "b" };
    b[6 * 8 + f] = { t: "p", c: "w" };
    b[7 * 8 + f] = { t: back[f], c: "w" };
  }
  return b;
}

/** pseudo-legal moves — capture-the-king rules keep it compact and decisive */
function legalMoves(board: Board, from: number): number[] {
  const p = board[from];
  if (!p) return [];
  const r = Math.floor(from / 8), f = from % 8;
  const out: number[] = [];
  const own = (i: number) => board[i]?.c === p.c;
  const push = (rr: number, ff: number) => {
    if (rr < 0 || rr > 7 || ff < 0 || ff > 7) return false;
    const i = rr * 8 + ff;
    if (!own(i)) out.push(i);
    return board[i] === null;
  };
  const ray = (dr: number, df: number) => {
    let rr = r + dr, ff = f + df;
    while (rr >= 0 && rr <= 7 && ff >= 0 && ff <= 7) {
      const i = rr * 8 + ff;
      if (own(i)) return;
      out.push(i);
      if (board[i]) return;
      rr += dr; ff += df;
    }
  };
  switch (p.t) {
    case "p": {
      const dir = p.c === "w" ? -1 : 1;
      const start = p.c === "w" ? 6 : 1;
      if (r + dir >= 0 && r + dir <= 7) {
        if (!board[(r + dir) * 8 + f]) out.push((r + dir) * 8 + f);
        const double = !board[(r + dir) * 8 + f] && r === start && !board[(r + 2 * dir) * 8 + f];
        if (double) out.push((r + 2 * dir) * 8 + f);
        for (const df of [-1, 1]) {
          const ff = f + df;
          if (ff >= 0 && ff <= 7) {
            const i = (r + dir) * 8 + ff;
            if (board[i] && board[i]!.c !== p.c) out.push(i);
          }
        }
      }
      break;
    }
    case "n": for (const [dr, df] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) push(r + dr, f + df); break;
    case "b": for (const [dr, df] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) ray(dr, df); break;
    case "r": for (const [dr, df] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) ray(dr, df); break;
    case "q": for (const [dr, df] of [[-1, -1], [-1, 1], [1, -1], [1, 1], [-1, 0], [1, 0], [0, -1], [0, 1]]) ray(dr, df); break;
    case "k": for (const [dr, df] of [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]]) push(r + dr, f + df); break;
  }
  return out;
}

function applyMove(board: Board, from: number, to: number): Board {
  const next = [...board];
  const p = { ...next[from]! };
  /* pawns promote on the last rank */
  const r = Math.floor(to / 8);
  if (p.t === "p" && (r === 0 || r === 7)) p.t = "q";
  next[to] = p;
  next[from] = null;
  return next;
}

/** PC move — greedy material capture with difficulty noise; casual wanders, master takes. */
function pcMove(board: Board, side: Side, level: PcLevel): { from: number; to: number } | null {
  let kingCapture: { from: number; to: number } | null = null;
  const moves: { from: number; to: number; gain: number }[] = [];
  board.forEach((p, i) => {
    if (!p || p.c !== side) return;
    for (const to of legalMoves(board, i)) {
      const victim = board[to];
      if (victim && victim.t === "k") { kingCapture = { from: i, to }; return; }
      moves.push({ from: i, to, gain: victim ? PIECE_VALUE[victim.t] - PIECE_VALUE[p.t] * 0.1 : -Math.random() });
    }
  });
  if (kingCapture) return kingCapture;
  if (!moves.length) return null;
  const strength = PC_LEVELS.find((x) => x.key === level)!.strength;
  moves.sort((a, b) => b.gain - a.gain);
  const noise = Math.floor((1 - strength) * moves.length * Math.random());
  return moves[Math.min(noise, moves.length - 1)];
}

function ChessGame({ pcLevel, pcName, onDone }: { pcLevel: PcLevel; pcName: string; onDone: (score: number, won: boolean) => void }) {
  const [board, setBoard] = useState<Board>(initialBoard);
  const [sel, setSel] = useState<number | null>(null);
  const [turn, setTurn] = useState<Side>("w");
  const [captured, setCaptured] = useState<{ w: PieceCode[]; b: PieceCode[] }>({ w: [], b: [] });
  const [status, setStatus] = useState<"play" | "win" | "loss">("play");
  const hints = sel != null ? legalMoves(board, sel) : [];
  const onDoneRef = useRef(onDone);
  useEffect(() => { onDoneRef.current = onDone; }, [onDone]);
  /* thinking indicator is derived, not stored — the computer's turn IS the thinking */
  const pcThinking = turn === "b" && status === "play";

  /* PC replies on its turn */
  useEffect(() => {
    if (turn !== "b" || status !== "play") return;
    const t = setTimeout(() => {
      const mv = pcMove(board, "b", pcLevel);
      if (!mv) { setStatus("win"); onDoneRef.current(500 + materialLead(board) * 30, true); return; }
      const victim = board[mv.to];
      if (victim) setCaptured((c) => ({ ...c, w: [...c.w, victim.t] }));
      const nb = applyMove(board, mv.from, mv.to);
      if (nb[mv.to]?.t === "k") { setStatus("loss"); onDoneRef.current(Math.max(60, materialLead(nb) * 30), false); return; }
      setBoard(nb);
      setTurn("w");
    }, 620);
    return () => { clearTimeout(t); };
  }, [turn, board, status, pcLevel]);

  const tap = (i: number) => {
    if (status !== "play" || turn !== "w" || pcThinking) return;
    const p = board[i];
    if (sel != null && hints.includes(i)) {
      const victim = board[i];
      if (victim) setCaptured((c) => ({ ...c, b: [...c.b, victim.t] }));
      const nb = applyMove(board, sel, i);
      if (victim?.t === "k") { setStatus("win"); onDone(900, true); return; }
      setBoard(nb);
      setSel(null);
      setTurn("b");
      return;
    }
    if (p?.c === "w") setSel(i === sel ? null : i);
    else setSel(null);
  };

  const lead = materialLead(board);
  return (
    <div className="mx-auto flex max-w-md flex-col items-center">
      <div className="mb-2 flex w-full flex-wrap items-center justify-between gap-2 text-[12px] font-semibold" style={{ color: "var(--st-text-2)" }}>
        <span className="flex items-center gap-1.5"><Crown size={13} aria-hidden style={{ color: "var(--st-accent)" }} /> You (white) vs {pcName}</span>
        <span className="font-mono-technical" style={{ color: lead > 0 ? "var(--st-success)" : lead < 0 ? "var(--st-danger)" : undefined }}>
          {lead > 0 ? `+${lead}` : lead < 0 ? lead : "even"} material
        </span>
      </div>
      <div className="grid w-full grid-cols-8 overflow-hidden rounded-[var(--st-radius-ctl)] border" style={{ borderColor: "var(--st-border-strong)" }} role="grid" aria-label="Chess board">
        {board.map((p, i) => {
          const dark = (Math.floor(i / 8) + i % 8) % 2 === 1;
          const isHint = hints.includes(i);
          const isSel = sel === i;
          return (
            <button key={i} type="button" onClick={() => tap(i)} aria-label={`${Math.floor(i / 8)}-${i % 8}${p ? ` ${p.c === "w" ? "white" : "black"} ${p.t}` : ""}`}
              className="relative grid aspect-square place-items-center text-[22px] leading-none sm:text-[26px]"
              style={{ background: isSel ? "var(--st-accent-subtle)" : dark ? "var(--st-surface-2)" : "var(--st-surface)", color: p?.c === "b" ? "var(--st-text)" : "var(--st-text-2)" }}>
              {p ? PIECE_GLYPH[p.t][p.c] : ""}
              {isHint && <span aria-hidden className="absolute h-2.5 w-2.5 rounded-full" style={{ background: board[i] ? "var(--st-danger)" : "var(--st-accent)", opacity: 0.85 }} />}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex w-full items-center justify-between text-[11.5px] font-semibold" style={{ color: "var(--st-text-2)" }}>
        <span>{status === "play" ? (pcThinking ? `${pcName} is thinking…` : turn === "w" ? "Your move — tap a piece" : "Waiting for the computer") : status === "win" ? "You captured the king!" : "The computer took your king"}</span>
        <span className="font-mono-technical">{captured.b.map((t, i) => <span key={i}>{PIECE_GLYPH[t].b}</span>)} · {captured.w.map((t, i) => <span key={i}>{PIECE_GLYPH[t].w}</span>)}</span>
      </div>
      {status !== "play" && (
        <Btn variant="primary" className="mt-3" icon={<RotateCcw size={14} aria-hidden />}
          onClick={() => { setBoard(initialBoard()); setSel(null); setTurn("w"); setCaptured({ w: [], b: [] }); setStatus("play"); }}>
          Reset the board
        </Btn>
      )}
    </div>
  );
}

function materialLead(board: Board): number {
  let s = 0;
  board.forEach((p) => { if (p) s += (p.c === "w" ? 1 : -1) * (p.t === "k" ? 0 : PIECE_VALUE[p.t]); });
  return s;
}

/* =================== GAMES & QUIZZES (skill play — points land in /rewards) =================== */

/** Games & quizzes are one earning activity among many; the central points economy
 *  (balance, ledger, redeem) lives on /rewards. Points land there from here. */
export function GamesScreen() {
  const { signedIn, navigate } = useApp();
  return (
    <SiteShell wide>
      <PageHead title="Games" description="Play, learn and earn — every game builds a skill: strategy, recall, speed or knowledge of the network." />
      {!signedIn && (
        <Btn variant="primary" size="sm" className="mb-4" onClick={() => navigate("/login")}>Sign in to play & earn</Btn>
      )}
      <GamesBody />
    </SiteShell>
  );
}

interface DuelSetup { pcLevel: PcLevel; pcName: string }

/** Opponent picker — solo, a practice computer at three strengths, or match a fellow alum. */
function OpponentPicker({ game, canDuel, blocker, onSolo, onDuel, onClose }: {
  game: GameDef;
  canDuel: boolean;
  blocker: string | null;
  onSolo: () => void;
  onDuel: (level: PcLevel, name: string, matchedAlum: boolean) => void;
  onClose: () => void;
}) {
  const [match, setMatch] = useState<"idle" | "searching" | "none">("idle");

  const findAlum = () => {
    setMatch("searching");
    window.setTimeout(() => {
      setMatch("none");
      onDuel("sharp", "Practice computer", false);
    }, 1500);
  };

  return (
    <Modal open onClose={onClose} title={`Play ${game.title}`} description="Choose how you want to play — solo for practice, or a duel." size="sm"
      footer={<Btn variant="quiet" onClick={onClose}>Cancel</Btn>}>
      <div className="flex flex-col gap-3">
        <button type="button" onClick={onSolo}
          className="t-anim flex items-center gap-3 rounded-[var(--st-radius-card)] border p-3.5 text-left hover:shadow-[var(--st-shadow-md)]"
          style={{ borderColor: "var(--st-border)", background: "var(--st-surface)" }}>
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}>
            <Play size={16} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>Play solo</span>
            <span className="mt-0.5 block text-[12px]" style={{ color: "var(--st-text-2)" }}>Relaxed practice — still earns points.</span>
          </span>
        </button>

        <div>
          <p className="mb-1.5 flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-wider" style={{ color: "var(--st-muted)" }}>
            Duel an opponent {!canDuel && <LockChip label={blocker ?? "Bronze level"} />}
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {PC_LEVELS.map((p) => (
              <button key={p.key} type="button" disabled={!canDuel}
                onClick={() => onDuel(p.key, `Computer — ${p.label}`, false)}
                className="t-anim rounded-[var(--st-radius-ctl)] border p-2.5 text-left disabled:cursor-not-allowed disabled:opacity-55"
                style={{ borderColor: "var(--st-border-strong)", background: "var(--st-surface)" }}>
                <span className="block text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>{p.label}</span>
                <span className="mt-0.5 block text-[11px] leading-snug" style={{ color: "var(--st-text-2)" }}>{p.hint}</span>
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px]" style={{ color: "var(--st-muted)" }}>Ranked duels open at Bronze level — your points add up fastest here.</p>
        </div>

        <button type="button" disabled={!canDuel || match === "searching"} onClick={findAlum}
          className="t-anim flex items-center gap-3 rounded-[var(--st-radius-card)] border p-3.5 text-left disabled:cursor-not-allowed disabled:opacity-55"
          style={{ borderColor: match === "searching" ? "var(--st-accent)" : "var(--st-border)", background: "var(--st-surface)" }}>
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--st-radius-ctl)]" style={{ background: "var(--st-accent-subtle)", color: "var(--st-accent-strong)" }}>
            <Users size={16} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-bold" style={{ color: "var(--st-text)" }}>
              {match === "searching" ? "Finding a fellow alum…" : "Find an alumni opponent"}
            </span>
            <span className="mt-0.5 block text-[12px]" style={{ color: "var(--st-text-2)" }}>
              {match === "searching" ? "Matching you with an online member" : "We match you with another alum — or the computer steps in"}
            </span>
          </span>
          {match === "searching" && <span aria-hidden className="h-3 w-3 animate-ping rounded-full" style={{ background: "var(--st-accent)" }} />}
        </button>
      </div>
    </Modal>
  );
}

/** "Suggest a game or quiz" — members shape the arcade; ideas earn +5 points. */
function IdeaModal({ onClose }: { onClose: () => void }) {
  const { submitGameIdea } = useApp();
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<string>("quiz");
  const [category, setCategory] = useState<string>("Skill");
  const [description, setDescription] = useState("");

  return (
    <Modal open onClose={onClose} title="Suggest a game or quiz" description="Your idea goes to the games team for review — you earn 5 points for contributing." size="sm"
      footer={<>
        <Btn variant="quiet" onClick={onClose}>Cancel</Btn>
        <Btn variant="primary" disabled={!title.trim() || !description.trim()}
          onClick={() => { submitGameIdea({ title: title.trim(), kind: kind as GameDef["kind"], category, description: description.trim() }); onClose(); }}>
          Submit idea
        </Btn>
      </>}>
      <div className="flex flex-col gap-3.5">
        <Field label="Working title" required htmlFor="gi-title" hint="What players would call it">
          <TextInput id="gi-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Startup Finance Trivia" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type" htmlFor="gi-kind">
            <Select id="gi-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              {Object.entries(KIND_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
            </Select>
          </Field>
          <Field label="Category" htmlFor="gi-cat">
            <Select id="gi-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
              {["Skill", "Brain", "Skill duels", "Alumni trivia"].map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="How it works" required htmlFor="gi-desc" hint="Rules, rounds, and what it trains">
          <Textarea id="gi-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Rapid true/false on burn rate, runway and cap tables…" />
        </Field>
      </div>
    </Modal>
  );
}

/** Standalone game detail route. Every game has a stable deep link (`/games/:id`)
 * and an isolated play surface so it can be shared, bookmarked and extended
 * without coupling it to the arcade listing. */
export function GameDetailScreen({ id }: { id: string }) {
  const { gameList, signedIn, navigate, recordGamePlay, toast } = useApp();
  const access = useAccess();
  const game = gameList.find((g) => g.id === id);
  const [pending, setPending] = useState(false);
  const [duel, setDuel] = useState<DuelSetup | null>(null);
  const [result, setResult] = useState<{ score: number; points: number; ok: boolean; pcScore?: number; wonDuel?: boolean } | null>(null);
  const [fullScreen, setFullScreen] = useState(false);
  const [runningSession, setRunningSession] = useState<number | null>(null);
  const sessionSequence = useRef(0);
  const playSurface = useRef<HTMLDivElement>(null);
  const nativeFullScreen = useRef(false);

  const exitFullScreen = useCallback(() => {
    setFullScreen(false);
    if (document.fullscreenElement === playSurface.current) {
      void document.exitFullscreen().catch(() => { /* The browser may already be exiting. */ });
    }
  }, []);

  const toggleFullScreen = async () => {
    if (fullScreen) { exitFullScreen(); return; }
    setFullScreen(true);
    try {
      await playSurface.current?.requestFullscreen?.();
    } catch {
      // Keep the same expanded play surface when native fullscreen is unavailable.
    }
  };

  useEffect(() => {
    const onFullScreenChange = () => {
      const active = document.fullscreenElement === playSurface.current && document.fullscreenElement !== null;
      if (nativeFullScreen.current && !active) setFullScreen(false);
      nativeFullScreen.current = active;
    };
    document.addEventListener("fullscreenchange", onFullScreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFullScreenChange);
      if (nativeFullScreen.current && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      sessionSequence.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!fullScreen) return;
    const surface = playSurface.current;
    if (!surface) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const siblings: { element: HTMLElement; inert: boolean }[] = [];
    for (let node: HTMLElement | null = surface; node?.parentElement; node = node.parentElement) {
      for (const sibling of Array.from(node.parentElement.children)) {
        if (sibling instanceof HTMLElement && sibling !== node) {
          siblings.push({ element: sibling, inert: sibling.inert });
          sibling.inert = true;
        }
      }
    }
    surface.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); exitFullScreen(); }
      if (event.key !== "Tab") return;
      const controls = Array.from(surface.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex='0']"))
        .filter((element) => element.getClientRects().length > 0 && !element.closest("[inert]"));
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (!first) { event.preventDefault(); surface.focus(); }
      else if (event.shiftKey && (document.activeElement === first || document.activeElement === surface)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      siblings.forEach(({ element, inert }) => { element.inert = inert; });
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [fullScreen, exitFullScreen]);

  if (!game) {
    return (
      <SiteShell wide>
        <EmptyState icon={<Gamepad2 size={18} aria-hidden />} title="Game not found" body="This game may have been removed from the arcade."
          action={<Btn variant="primary" onClick={() => navigate("/games")}>Back to Games</Btn>} />
      </SiteShell>
    );
  }

  const start = (setup: DuelSetup | null) => {
    if (!signedIn) { navigate("/login"); return; }
    if (game.status !== "live") { toast("info", `${game.title} is coming soon to the arcade`); return; }
    // Chess always needs an opponent; solo chess uses the casual practice PC.
    setDuel(setup ?? (game.kind === "chess" ? { pcLevel: "casual", pcName: "Practice computer" } : null));
    setPending(false);
    setResult(null);
    setRunningSession(++sessionSequence.current);
    exitFullScreen();
  };
  const quit = () => {
    sessionSequence.current += 1;
    setRunningSession(null);
    setDuel(null);
    exitFullScreen();
  };
  const finish = (score: number) => {
    if (runningSession === null || runningSession !== sessionSequence.current) return;
    sessionSequence.current += 1;
    const pcScore = duel && game.kind !== "chess" ? pcScoreFor(duel.pcLevel, game) : undefined;
    const res = recordGamePlay(game.id, score);
    setResult({ score, points: res.points, ok: res.ok, pcScore, wonDuel: pcScore !== undefined ? score >= pcScore : undefined });
    setDuel(null);
    setRunningSession(null);
    exitFullScreen();
  };

  const gameEngine = runningSession !== null ? <React.Fragment key={runningSession}>
    {game.kind === "quiz" && <QuizGame game={game} onDone={finish} />}
    {game.kind === "trivia" && <QuizGame game={game} onDone={finish} />}
    {game.kind === "memory" && <MemoryGame game={game} onDone={finish} />}
    {game.kind === "word" && <WordGame onDone={finish} />}
    {game.kind === "reaction" && <ReactionGame onDone={finish} />}
    {game.kind === "typing" && <TypingGame onDone={finish} />}
    {game.kind === "chess" && duel && <ChessGame pcLevel={duel.pcLevel} pcName={duel.pcName} onDone={finish} />}
  </React.Fragment> : null;

  return (
    <SiteShell wide>
      <div className="mb-3 flex items-center gap-2">
        <Btn variant="quiet" size="sm" icon={<ArrowLeft size={14} aria-hidden />} onClick={() => navigate("/games")}>All games</Btn>
      </div>
      {runningSession === null && !result && <div className="rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-5" style={{ borderColor: "var(--st-border)" }}>
        <div className="flex flex-wrap items-start gap-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-white" style={{ background: `hsl(${game.hue} 55% 40%)` }}>
            {React.createElement(KIND_META[game.kind].icon, { size: 22, 'aria-hidden': true })}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2"><Pill tone="accent">{KIND_META[game.kind].label}</Pill><Pill tone={game.difficulty === "Easy" ? "success" : game.difficulty === "Medium" ? "warning" : "danger"}>{game.difficulty}</Pill>{game.status === "soon" && <Pill tone="muted">Coming soon</Pill>}</div>
            <h1 className="mt-1.5 text-[22px] font-bold" style={{ color: "var(--st-text)" }}>{game.title}</h1>
            <p className="mt-1 text-[13.5px] text-[var(--st-text-2)]">{game.description}</p>
            <p className="mt-2 text-[11.5px] font-semibold text-[var(--st-muted)]">+{game.pointsPerPlay} points per play · daily cap {game.pointsCap} · {game.plays.toLocaleString()} plays</p>
          </div>
          {!result && <Btn variant="primary" disabled={game.status !== "live"} onClick={() => setPending(true)} icon={<Play size={14} aria-hidden />}>{game.status === "live" ? "Play now" : "Coming soon"}</Btn>}
        </div>
      </div>}

      {(runningSession !== null || result) && (
        <div ref={playSurface} tabIndex={-1} className={cx("grid min-w-0 gap-4 lg:grid-cols-[220px_minmax(0,1fr)]", fullScreen ? "fixed inset-0 z-[110] h-full w-full overflow-y-auto bg-[var(--st-bg)] p-4 sm:p-6" : "mt-4")} role={fullScreen ? "dialog" : undefined} aria-modal={fullScreen ? "true" : undefined} aria-label={fullScreen ? `${game.title} full screen` : undefined}>
          <aside className="min-w-0 rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-4" style={{ borderColor: "var(--st-border)" }}>
            <div className="flex items-center gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white" style={{ background: `hsl(${game.hue} 55% 40%)` }}>{React.createElement(KIND_META[game.kind].icon, { size: 19, 'aria-hidden': true })}</span><div className="min-w-0"><p className="truncate text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{game.title}</p><p className="text-[11.5px] text-[var(--st-muted)]">{KIND_META[game.kind].label} · {game.difficulty}</p></div></div>
            <p className="mt-3 text-[12px] leading-relaxed text-[var(--st-text-2)]">{game.description}</p>
            <p className="mt-3 text-[11.5px] font-semibold text-[var(--st-muted)]">+{game.pointsPerPlay} points · {game.plays.toLocaleString()} plays</p>
            <div className="mt-4 flex flex-col gap-2"><Btn variant="quiet" size="sm" icon={<ArrowLeft size={13} aria-hidden />} onClick={() => { quit(); navigate("/games"); }}>All games</Btn>{runningSession !== null && <Btn variant="secondary" size="sm" onClick={quit}>Quit game</Btn>}</div>
          </aside>
          <div className="min-w-0 rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-5" style={{ borderColor: "var(--st-accent)" }}>
          {result ? (
            <div className="mx-auto flex max-w-lg flex-col items-center py-3 text-center">
              <Trophy size={30} aria-hidden style={{ color: result.ok ? "var(--st-accent)" : "var(--st-muted)" }} />
              <p className="mt-2 text-[17px] font-bold text-[var(--st-text)]">{result.ok ? `+${result.points} points earned!` : "Daily cap reached"}</p>
              <p className="mt-1 text-[13px] text-[var(--st-text-2)]">Score {result.score.toLocaleString()} in {game.title}.</p>
              {result.pcScore !== undefined && <Pill tone={result.wonDuel ? "success" : "danger"}>{result.wonDuel ? "You win the duel" : "Opponent wins"} · {result.score.toLocaleString()} vs {result.pcScore.toLocaleString()}</Pill>}
              <div className="mt-4 flex gap-2"><Btn variant="primary" onClick={() => setPending(true)} icon={<RotateCcw size={14} aria-hidden />}>Play again</Btn><Btn variant="secondary" onClick={() => navigate("/games")}>Back to games</Btn></div>
            </div>
          ) : (
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><p className="text-[14.5px] font-bold text-[var(--st-text)]">{game.title}{duel && <span className="ml-2 text-[12px] font-semibold text-[var(--st-muted)]">Duel vs {duel.pcName}</span>}</p><Btn variant="secondary" size="sm" icon={fullScreen ? <Minimize2 size={13} aria-hidden /> : <Maximize2 size={13} aria-hidden />} onClick={toggleFullScreen}>{fullScreen ? "Exit full screen" : "Full screen"}</Btn></div>
              {gameEngine}
            </div>
          )}
          </div>
        </div>
      )}


      {pending && <OpponentPicker game={game} canDuel={access.can("games.duel")} blocker={access.blockers("games.duel")[0] ?? null} onSolo={() => start(null)} onDuel={(level, name) => start({ pcLevel: level, pcName: name })} onClose={() => setPending(false)} />}
    </SiteShell>
  );
}

export function GamesBody() {
  const { gameList, signedIn, navigate, recordGamePlay, gameLeaderboard, memberList, currentMember, myGamePlaysToday, toast, query } = useApp();
  const access = useAccess();
  const [pending, setPending] = useState<GameDef | null>(null); // opponent picker open
  const [active, setActive] = useState<GameDef | null>(null);
  const [duel, setDuel] = useState<DuelSetup | null>(null);
  const [result, setResult] = useState<{ game: GameDef; score: number; points: number; ok: boolean; duel?: DuelSetup | null; pcScore?: number; wonDuel?: boolean } | null>(null);
  const [ideaOpen, setIdeaOpen] = useState(false);
  /* ?idea=1 deep link renders the modal directly — the URL is the state */
  const ideaDeepLink = query.idea === "1" && signedIn;

  const duelBlocker = access.can("games.duel") ? null : access.blockers("games.duel")[0] ?? null;

  const leaders = useMemo(() => {
    return [...gameLeaderboard]
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map((l) => ({ ...l, member: memberList.find((m) => m.id === l.memberId) }));
  }, [gameLeaderboard, memberList]);

  const settle = useCallback((game: GameDef, score: number, duelSetup: DuelSetup | null, pcScore?: number) => {
    const res = recordGamePlay(game.id, score);
    setResult({ game, score, points: res.points, ok: res.ok, duel: duelSetup, pcScore, wonDuel: duelSetup ? (pcScore !== undefined ? score >= pcScore : undefined) : undefined });
    setActive(null);
    setDuel(null);
  }, [recordGamePlay]);

  const finish = useCallback((score: number) => {
    if (!active) return;
    const pc = duel ? pcScoreFor(duel.pcLevel, active) : undefined;
    settle(active, score, duel, pc);
  }, [active, duel, settle]);

  const chessFinish = useCallback((score: number, _won: boolean) => {
    if (!active) return;
    settle(active, score, duel, undefined);
  }, [active, duel, settle]);

  const start = (g: GameDef) => {
    if (g.status !== "live") { toast("info", `${g.title} is coming soon to the arcade`); return; }
    if (!signedIn) { navigate("/login"); return; }
    setResult(null);
    setPending(g);
  };

  const beginPlay = (g: GameDef, setup: DuelSetup | null) => {
    setPending(null);
    setDuel(setup ?? (g.kind === "chess" ? { pcLevel: "casual", pcName: "Practice computer" } : null));
    setActive(g);
  };

  const byCategory = useMemo(() => {
    const cats = new Map<string, GameDef[]>();
    gameList.forEach((g) => cats.set(g.category, [...(cats.get(g.category) ?? []), g]));
    return [...cats.entries()];
  }, [gameList]);

  return (
    <div className="flex flex-col gap-4">
      {/* compact hero — one row: what this is + your points + suggest */}
      <div className="flex flex-wrap items-center gap-3 rounded-[var(--st-radius-card)] border p-3.5" style={{ borderColor: "var(--st-border)", background: "linear-gradient(135deg, color-mix(in srgb, var(--st-accent) 10%, var(--st-surface)), var(--st-surface))" }}>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white" style={{ background: "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" }}>
          <Gamepad2 size={20} aria-hidden />
        </span>
        <p className="min-w-0 flex-1 text-[13px]" style={{ color: "var(--st-text-2)" }}>
          <span className="font-bold" style={{ color: "var(--st-text)" }}>Games</span> — sharpen strategy, recall and knowledge. Play solo or duel the computer; every play earns points toward your level.
        </p>
        {signedIn && (
          <div className="flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5" style={{ borderColor: "var(--st-border-strong)", background: "var(--st-surface)" }}>
            <Sparkles size={13} aria-hidden style={{ color: "var(--st-accent)" }} />
            <span className="font-mono-technical text-[12.5px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{currentMember?.points ?? 0}</span>
            <span className="text-[11px] font-semibold" style={{ color: "var(--st-text-2)" }}>points</span>
          </div>
        )}
        {signedIn && <Btn variant="secondary" size="sm" className="shrink-0" icon={<Lightbulb size={13} aria-hidden />} onClick={() => setIdeaOpen(true)}>Suggest a game</Btn>}
      </div>

        {/* play surface */}
        {(active || result) && (
          <div className="rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-5" style={{ borderColor: "var(--st-accent)" }}>
            {result ? (
              <div className="mx-auto flex max-w-lg flex-col items-center py-4 text-center">
                <span className="grid h-14 w-14 place-items-center rounded-full text-white" style={{ background: result.ok ? "linear-gradient(135deg, var(--st-accent), var(--st-accent-strong))" : "var(--st-surface-2)" }}>
                  {result.ok ? <Trophy size={26} aria-hidden /> : <Medal size={26} aria-hidden />}
                </span>
                <p className="mt-3 text-[17px] font-bold" style={{ color: "var(--st-text)" }}>
                  {result.ok ? `+${result.points} points earned!` : "Daily cap reached"}
                </p>
                {result.duel && (
                  <div className="mt-2.5 inline-flex flex-wrap items-center justify-center gap-2 rounded-[var(--st-radius-ctl)] border px-3 py-2" style={{ borderColor: "var(--st-border-strong)", background: "var(--st-surface-2)" }}>
                    <span className="text-[12.5px] font-bold" style={{ color: "var(--st-text)" }}>Duel vs {result.duel.pcName}</span>
                    {result.pcScore !== undefined ? (
                      <>
                        <span className="font-mono-technical text-[12.5px] font-bold" style={{ color: result.wonDuel ? "var(--st-success)" : "var(--st-danger)" }}>
                          You {result.score.toLocaleString()} · {result.duel.pcName.split(" — ")[0]} {result.pcScore.toLocaleString()}
                        </span>
                        <Pill tone={result.wonDuel ? "success" : "danger"}>{result.wonDuel ? "You win the duel" : "Opponent wins"}</Pill>
                      </>
                    ) : (
                      <span className="text-[12px]" style={{ color: "var(--st-text-2)" }}>{result.game.kind === "chess" ? result.score > 400 ? "Board won — points banked" : "Board lost — practice and retry" : "Duel settled"}</span>
                    )}
                  </div>
                )}
                <p className="mt-1 max-w-md text-[13px]" style={{ color: "var(--st-text-2)" }}>
                  {result.ok
                    ? `Score ${result.score.toLocaleString()} in ${result.game.title}. Your balance is updated and the point log has the receipt.`
                    : `You've earned the maximum points from ${result.game.title} today — come back tomorrow or try another game.`}
                </p>
                <div className="mt-4 flex gap-2">
                  <Btn variant="primary" icon={<RotateCcw size={14} aria-hidden />} onClick={() => start(result.game)}>Play again</Btn>
                  <Btn variant="secondary" onClick={() => setResult(null)}>Back to games</Btn>
                </div>
              </div>
            ) : active ? (
              <div className="py-2">
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    {React.createElement(KIND_META[active.kind].icon, { size: 16, style: { color: "var(--st-accent)" } })}
                    <p className="text-[14.5px] font-bold" style={{ color: "var(--st-text)" }}>{active.title}</p>
                    <Pill tone="muted">{KIND_META[active.kind].label}</Pill>
                    <Pill tone="accent">{KIND_META[active.kind].skill}</Pill>
                    {duel && <Pill tone="warning">Duel vs {duel.pcName}</Pill>}
                  </div>
                  <button type="button" onClick={() => { setActive(null); setDuel(null); }} className="t-anim text-[12px] font-semibold text-[var(--st-muted)] hover:text-[var(--st-text-2)]">Quit game</button>
                </div>
                {active.kind === "quiz" && <QuizGame game={active} onDone={finish} />}
                {active.kind === "trivia" && <QuizGame game={active} onDone={finish} />}
                {active.kind === "memory" && <MemoryGame game={active} onDone={finish} />}
                {active.kind === "word" && <WordGame onDone={finish} />}
                {active.kind === "reaction" && <ReactionGame onDone={finish} />}
                {active.kind === "typing" && <TypingGame onDone={finish} />}
                {active.kind === "chess" && duel && <ChessGame pcLevel={duel.pcLevel} pcName={duel.pcName} onDone={chessFinish} />}
              </div>
            ) : null}
          </div>
        )}

        {/* game grid — one card per game, grouped by what it trains */}
        {byCategory.map(([cat, games]) => (
          <section key={cat} className="flex flex-col gap-3">
            <h2 className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>{cat}</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {games.map((g) => {
                const Meta = KIND_META[g.kind].icon;
                const playsToday = signedIn ? myGamePlaysToday(g.id) : 0;
                return (
                  <button key={g.id} type="button" onClick={() => navigate(`/games/${g.id}`)}
                    className="t-anim group flex flex-col rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-4 text-left hover:shadow-[var(--st-shadow-md)]"
                    style={{ borderColor: g.status === "live" ? "var(--st-border)" : "var(--st-border)", opacity: g.status === "soon" ? 0.72 : 1 }}>
                    <div className="flex items-start gap-3">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[var(--st-radius-ctl)] text-white" style={{ background: `hsl(${g.hue} 55% 40%)` }}>
                        <Meta size={19} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-[14px] font-bold" style={{ color: "var(--st-text)" }}>{g.title}</span>
                          <Pill tone={g.difficulty === "Easy" ? "success" : g.difficulty === "Medium" ? "warning" : "danger"}>{g.difficulty}</Pill>
                          {g.status === "soon" && <Pill tone="muted">soon</Pill>}
                        </span>
                        <span className="mt-0.5 line-clamp-2 block text-[12px] leading-snug" style={{ color: "var(--st-text-2)" }}>{g.description}</span>
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] font-semibold" style={{ color: "var(--st-muted)" }}>
                      <span className="flex items-center gap-1"><Sparkles size={11} aria-hidden style={{ color: "var(--st-accent)" }} /> +{g.pointsPerPlay} pts/play · cap {g.pointsCap}</span>
                      <span>{g.plays.toLocaleString()} plays</span>
                      <span className="flex items-center gap-1"><Heart size={11} aria-hidden /> {g.likes}</span>
                      {signedIn && playsToday > 0 && <Pill tone="accent">{playsToday} today</Pill>}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        ))}

        {/* leaderboard */}
        <section className="rounded-[var(--st-radius-card)] border bg-[var(--st-surface)] p-4" style={{ borderColor: "var(--st-border)" }}>
          <div className="flex items-center gap-2">
            <Trophy size={16} aria-hidden style={{ color: "var(--st-accent)" }} />
            <h2 className="text-[15px] font-bold" style={{ color: "var(--st-text)" }}>Leaderboard</h2>
          </div>
          <div className="mt-3 flex flex-col">
            {leaders.map((l, i) => (
              <div key={`${l.memberId}-${l.gameId}-${i}`} className="flex items-center gap-3 border-b py-2.5 last:border-0" style={{ borderColor: "var(--st-border)" }}>
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[11.5px] font-bold"
                  style={{ background: i === 0 ? "var(--st-accent)" : "var(--st-surface-2)", color: i === 0 ? "#fff" : "var(--st-text-2)" }}>
                  {i + 1}
                </span>
                <Avatar name={l.member?.name ?? "Member"} hue={l.member?.hue ?? 140} size={30} src={l.member?.avatarUrl} />
                <span className="flex min-w-0 flex-1 items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate text-[13px] font-semibold" style={{ color: "var(--st-text)" }}>{l.member?.name ?? "Member"}</span>
                  <span className="shrink-0 truncate text-[11.5px]" style={{ color: "var(--st-text-2)" }}>{gameList.find((g) => g.id === l.gameId)?.title ?? "Multiple games"}</span>
                </span>
                <span className="font-mono-technical text-[13px] font-bold" style={{ color: "var(--st-accent-strong)" }}>{l.score.toLocaleString()}</span>
              </div>
            ))}
          </div>
        </section>

      {pending && (
        <OpponentPicker
          game={pending}
          canDuel={access.can("games.duel")}
          blocker={duelBlocker}
          onSolo={() => beginPlay(pending, null)}
          onDuel={(level, name) => beginPlay(pending, { pcLevel: level, pcName: name })}
          onClose={() => setPending(null)} />
      )}
      {(ideaOpen || ideaDeepLink) && <IdeaModal onClose={() => { setIdeaOpen(false); if (query.idea) navigate("/games"); }} />}
    </div>
  );
}
