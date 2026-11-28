import './index.css';

import { showToast } from '@devvit/web/client';
import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  CompletePuzzleResponse,
  DailyStateResponse,
  ShareCommentResponse,
} from '../shared/api';
import {
  buildSpoilerFreeShareText,
  generateDailyPuzzle,
  getDayNumber,
  getPreviousDayKey,
  getUtcDayKey,
  simulateCircuit,
  type Direction,
  type PuzzleCell,
} from '../shared/puzzle';
import { CircuitTile } from './components/CircuitTile';
import {
  playCircuitSolved,
  playHintPing,
  playNodeLit,
  playRotateClick,
} from './lib/sound';

type MoveRecord = {
  index: number;
  prevRotation: Direction;
};

type BoardMode = 'daily' | 'archive' | 'practice';

function notify(message: string): void {
  try {
    showToast(message);
  } catch {
    // Fallback outside Devvit iframe
  }
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function getRecentArchiveDays(todayKey: string, count = 6): string[] {
  const days: string[] = [];
  let cursor = todayKey;
  for (let i = 0; i < count; i += 1) {
    cursor = getPreviousDayKey(cursor);
    days.push(cursor);
  }
  return days;
}

export const App = () => {
  const todayKey = useMemo(() => getUtcDayKey(), []);
  const archiveDays = useMemo(() => getRecentArchiveDays(todayKey, 6), [todayKey]);

  const [mode, setMode] = useState<BoardMode>('daily');
  const [archiveDayKey, setArchiveDayKey] = useState<string>(archiveDays[0] ?? todayKey);
  const [practiceCounter, setPracticeCounter] = useState(1);
  const [muted, setMuted] = useState(false);

  const activeSeedKey =
    mode === 'daily'
      ? todayKey
      : mode === 'archive'
        ? archiveDayKey
        : `practice-${todayKey}-${practiceCounter}`;
  const basePuzzle = useMemo(() => generateDailyPuzzle(activeSeedKey), [activeSeedKey]);

  const [cells, setCells] = useState<PuzzleCell[]>(() => basePuzzle.cells);
  const [visualAngles, setVisualAngles] = useState<number[]>(() =>
    basePuzzle.cells.map((c) => c.rotation * 90)
  );
  const [history, setHistory] = useState<MoveRecord[]>([]);
  const [moves, setMoves] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [hintCellIndex, setHintCellIndex] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  const [serverState, setServerState] = useState<DailyStateResponse | null>(null);
  const [hasShared, setHasShared] = useState(false);
  const [isSharingComment, setIsSharingComment] = useState(false);

  const submittedSeedRef = useRef<string | null>(null);
  const prevLitCountRef = useRef<number>(0);
  const solvedCardRef = useRef<HTMLElement | null>(null);

  const loadBoard = useCallback((puzzleCells: PuzzleCell[]) => {
    setCells(puzzleCells.map((c) => ({ ...c })));
    setVisualAngles(puzzleCells.map((c) => c.rotation * 90));
    setHistory([]);
    setMoves(0);
    setHintsUsed(0);
    setHintCellIndex(null);
    setElapsedSec(0);
    prevLitCountRef.current = simulateCircuit(puzzleCells).litTargetIndices.length;
  }, []);

  const switchBoard = useCallback(
    (nextMode: BoardMode, nextArchiveDay: string, nextCounter: number) => {
      const nextSeed =
        nextMode === 'daily'
          ? todayKey
          : nextMode === 'archive'
            ? nextArchiveDay
            : `practice-${todayKey}-${nextCounter}`;
      const nextPuzzle = generateDailyPuzzle(nextSeed);
      setMode(nextMode);
      setArchiveDayKey(nextArchiveDay);
      setPracticeCounter(nextCounter);
      submittedSeedRef.current = null;
      loadBoard(nextPuzzle.cells);
    },
    [todayKey, loadBoard]
  );

  useEffect(() => {
    let active = true;
    fetch(`/api/daily?dayKey=${encodeURIComponent(todayKey)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: DailyStateResponse | null) => {
        if (!active || !data || data.type !== 'daily_state') return;
        setServerState(data);
        setHasShared(data.hasSharedComment);
      })
      .catch(() => {
        // Standalone local preview without Devvit server
      });
    return () => {
      active = false;
    };
  }, [todayKey]);

  const simulation = useMemo(() => simulateCircuit(cells), [cells]);
  const energizedSet = useMemo(
    () => new Set(simulation.energizedIndices),
    [simulation.energizedIndices]
  );

  // Elapsed timer stops as soon as the circuit locks in
  useEffect(() => {
    if (simulation.solved) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [simulation.solved]);

  // Smoothly reveal victory card when circuit locks
  useEffect(() => {
    if (!simulation.solved) return;
    const timer = window.setTimeout(() => {
      solvedCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [simulation.solved]);

  // Persist daily win to Devvit Redis when solved
  useEffect(() => {
    if (mode !== 'daily' || !simulation.solved) return;
    if (submittedSeedRef.current === activeSeedKey) return;
    submittedSeedRef.current = activeSeedKey;

    fetch('/api/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dayKey: todayKey,
        moves: Math.max(1, moves),
        par: basePuzzle.par,
        elapsedSec: Math.max(1, elapsedSec),
        hintsUsed,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: CompletePuzzleResponse | null) => {
        if (!data || data.type !== 'complete_ok') return;
        setServerState((prev) =>
          prev
            ? {
                ...prev,
                completion: data.completion,
                streak: data.streak,
                bestStreak: data.bestStreak,
                totalSolved: data.totalSolved,
                community: data.community,
              }
            : {
                type: 'daily_state',
                postId: 'local',
                username: 'player',
                dayKey: todayKey,
                dayNumber: basePuzzle.dayNumber,
                streak: data.streak,
                bestStreak: data.bestStreak,
                totalSolved: data.totalSolved,
                completion: data.completion,
                hasSharedComment: false,
                community: data.community,
              }
        );
      })
      .catch(() => {
        // Offline / preview safe
      });
  }, [
    mode,
    simulation.solved,
    activeSeedKey,
    todayKey,
    moves,
    basePuzzle.par,
    basePuzzle.dayNumber,
    elapsedSec,
    hintsUsed,
  ]);

  const handleRotate = (idx: number) => {
    if (simulation.solved) return;
    const target = cells[idx];
    if (!target || target.locked) return;

    const nextCells = cells.map((c, i) =>
      i === idx ? { ...c, rotation: ((c.rotation + 1) % 4) as Direction } : c
    );
    const nextSim = simulateCircuit(nextCells);
    const nextMoves = moves + 1;

    playRotateClick(muted);
    if (nextSim.solved) {
      playCircuitSolved(muted, nextMoves <= basePuzzle.par);
    } else if (nextSim.litTargetIndices.length > prevLitCountRef.current) {
      playNodeLit(muted, nextSim.litTargetIndices.length);
    }
    prevLitCountRef.current = nextSim.litTargetIndices.length;

    setHistory((prev) => [...prev, { index: idx, prevRotation: target.rotation }]);
    setCells(nextCells);
    setVisualAngles((prev) => prev.map((deg, i) => (i === idx ? deg + 90 : deg)));
    setMoves(nextMoves);
    if (hintCellIndex === idx) {
      setHintCellIndex(null);
    }
  };

  const handleUndo = () => {
    if (simulation.solved || history.length === 0) return;
    const last = history[history.length - 1]!;
    const nextCells = cells.map((c, i) =>
      i === last.index ? { ...c, rotation: last.prevRotation } : c
    );
    prevLitCountRef.current = simulateCircuit(nextCells).litTargetIndices.length;

    playRotateClick(muted);
    setHistory((prev) => prev.slice(0, -1));
    setCells(nextCells);
    setVisualAngles((prev) => prev.map((deg, i) => (i === last.index ? deg - 90 : deg)));
    setMoves((m) => Math.max(0, m - 1));
  };

  const handleReset = () => {
    loadBoard(basePuzzle.cells);
  };

  const handleHint = () => {
    if (simulation.solved) return;
    const misaligned = cells.find((c) => {
      if (c.locked) return false;
      if (c.kind === 'straight') return c.rotation % 2 !== c.solvedRotation % 2;
      return c.rotation !== c.solvedRotation;
    });
    if (!misaligned) {
      notify('All path tiles are already aligned!');
      return;
    }
    playHintPing(muted);
    setHintCellIndex(misaligned.index);
    setHintsUsed((h) => h + 1);
    notify(`Hint: Try rotating row ${misaligned.row + 1}, col ${misaligned.col + 1}`);
  };

  const shareText = useMemo(() => {
    const completion = serverState?.completion;
    const finalMoves = mode === 'daily' && completion ? completion.moves : Math.max(1, moves);
    const finalElapsed = mode === 'daily' && completion ? completion.elapsedSec : elapsedSec;
    const percentile = completion?.percentile ?? 50;
    const streak = serverState?.streak ?? 1;

    return buildSpoilerFreeShareText({
      dayNumber: mode === 'archive' ? getDayNumber(archiveDayKey) : basePuzzle.dayNumber,
      moves: finalMoves,
      par: basePuzzle.par,
      elapsedSec: finalElapsed,
      streak,
      percentile,
      cells,
      energizedIndices: simulation.energizedIndices,
    });
  }, [
    serverState,
    mode,
    archiveDayKey,
    moves,
    elapsedSec,
    basePuzzle.dayNumber,
    basePuzzle.par,
    cells,
    simulation.energizedIndices,
  ]);

  const handleCopyShare = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      notify('Result grid copied to clipboard!');
    } catch {
      notify('Copy failed — select and copy manually.');
    }
  };

  const handleShareComment = async () => {
    if (hasShared || isSharingComment) return;
    setIsSharingComment(true);
    try {
      const res = await fetch('/api/share-comment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dayKey: todayKey,
          shareText,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { message?: string } | null;
        notify(err?.message ?? 'Could not post comment right now.');
        return;
      }
      const data = (await res.json()) as ShareCommentResponse;
      if (data.type === 'share_ok') {
        setHasShared(true);
        notify('Score grid posted to the Reddit thread!');
      }
    } catch {
      notify('Network error posting comment.');
    } finally {
      setIsSharingComment(false);
    }
  };

  const community = serverState?.community;
  const username = serverState?.username ?? 'player';
  const streak = serverState?.streak ?? 0;
  const headerTitle =
    mode === 'daily'
      ? `FluxGrid Daily #${basePuzzle.dayNumber}`
      : mode === 'archive'
        ? `Archive #${getDayNumber(archiveDayKey)}`
        : `Practice #${practiceCounter}`;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center px-3 py-3 sm:px-5">
      <div className="w-full max-w-lg flex flex-col gap-2.5">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-2 bg-slate-900/90 border border-slate-800 rounded-2xl px-3 py-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-[#ff5414] flex items-center justify-center font-bold text-white shadow-sm">
              ⚡
            </div>
            <div>
              <div className="text-sm font-extrabold tracking-tight text-white leading-tight">
                {headerTitle}
              </div>
              <div className="text-[11px] text-slate-400">
                u/{username} · {streak > 0 ? `🔥 ${streak}d streak` : 'New streak awaits'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              title={muted ? 'Unmute sound effects' : 'Mute sound effects'}
              aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
              className="w-7 h-7 rounded-lg bg-slate-950 border border-slate-800 text-xs flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
            >
              {muted ? '🔇' : '🔊'}
            </button>

            <div className="flex items-center gap-0.5 bg-slate-950 p-0.5 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => switchBoard('daily', archiveDayKey, practiceCounter)}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition ${
                  mode === 'daily' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Daily
              </button>
              <button
                type="button"
                onClick={() => switchBoard('archive', archiveDayKey, practiceCounter)}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition ${
                  mode === 'archive' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Archive
              </button>
              <button
                type="button"
                onClick={() => switchBoard('practice', archiveDayKey, practiceCounter)}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition ${
                  mode === 'practice'
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Practice
              </button>
            </div>
          </div>
        </header>

        {/* Archive Day Picker */}
        {mode === 'archive' && (
          <div className="flex items-center justify-between gap-2 bg-slate-900/70 border border-slate-800 rounded-xl px-3 py-1.5 text-xs">
            <span className="text-slate-400 font-medium">Past Daily Circuits:</span>
            <div className="flex items-center gap-1 overflow-x-auto">
              {archiveDays.map((d) => {
                const num = getDayNumber(d);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => switchBoard('archive', d, practiceCounter)}
                    className={`px-2 py-0.5 rounded-md font-mono text-[11px] cursor-pointer ${
                      archiveDayKey === d
                        ? 'bg-orange-500 text-white font-bold'
                        : 'bg-slate-950 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    #{num}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* HUD Bar */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl py-1.5 px-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
              Nodes Lit
            </div>
            <div
              className={`text-base font-extrabold mt-0.5 ${
                simulation.solved ? 'text-emerald-400' : 'text-orange-400'
              }`}
            >
              {simulation.litTargetIndices.length} / {simulation.totalTargets}
            </div>
          </div>

          <div className="bg-slate-900/80 border border-slate-800 rounded-xl py-1.5 px-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
              Moves (Par {basePuzzle.par})
            </div>
            <div className="text-base font-extrabold mt-0.5 text-white">{moves}</div>
          </div>

          <div className="bg-slate-900/80 border border-slate-800 rounded-xl py-1.5 px-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
              Time
            </div>
            <div className="text-base font-extrabold mt-0.5 font-mono text-slate-200">
              {formatDuration(elapsedSec)}
            </div>
          </div>
        </div>

        {/* Interactive 5x5 Circuit Board */}
        <div
          className={`p-2.5 rounded-2xl border transition-colors ${
            simulation.solved
              ? 'bg-emerald-950/20 border-emerald-500/60 shadow-lg shadow-emerald-950/40'
              : 'bg-slate-900/70 border-slate-800'
          }`}
        >
          <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
            {cells.map((cell) => (
              <CircuitTile
                key={`${activeSeedKey}-${cell.index}`}
                cell={cell}
                visualAngle={visualAngles[cell.index] ?? 0}
                energized={energizedSet.has(cell.index)}
                allSolved={simulation.solved}
                hinted={hintCellIndex === cell.index}
                onRotate={handleRotate}
              />
            ))}
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={simulation.solved || history.length === 0}
              onClick={handleUndo}
              className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              ↩ Undo
            </button>
            <button
              type="button"
              disabled={simulation.solved}
              onClick={handleHint}
              className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-amber-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              💡 Hint {hintsUsed > 0 ? `(${hintsUsed})` : ''}
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              ↻ Reset
            </button>
          </div>

          {mode === 'practice' && (
            <button
              type="button"
              onClick={() => switchBoard('practice', archiveDayKey, practiceCounter + 1)}
              className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white cursor-pointer"
            >
              Next Board →
            </button>
          )}
        </div>

        {/* Solved Summary + Reddit Community Card */}
        {simulation.solved && (
          <section
            ref={solvedCardRef}
            className="bg-slate-900 border border-emerald-500/40 rounded-2xl p-3.5 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-emerald-400">
                  {moves <= basePuzzle.par ? '⭐ Circuit Locked On Par!' : '✅ All 3 Nodes Powered!'}
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  {mode === 'daily' && serverState?.completion
                    ? `Top ${serverState.completion.percentile}% of players today · 🔥 ${serverState.streak}-day streak`
                    : `Completed in ${moves} moves (${formatDuration(elapsedSec)})`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => switchBoard('practice', archiveDayKey, practiceCounter + 1)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
              >
                Play Practice
              </button>
            </div>

            <pre className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 text-[11px] leading-relaxed font-mono text-slate-200 whitespace-pre-wrap">
              {shareText}
            </pre>

            <div className="flex flex-wrap gap-2">
              {mode === 'daily' && (
                <button
                  type="button"
                  disabled={hasShared || isSharingComment}
                  onClick={handleShareComment}
                  className="flex-1 py-2 px-3 rounded-xl bg-[#ff5414] hover:bg-[#e4480e] disabled:opacity-50 text-white text-xs font-bold cursor-pointer disabled:cursor-not-allowed"
                >
                  {hasShared
                    ? '✓ Shared in Comments'
                    : isSharingComment
                      ? 'Posting...'
                      : '💬 Post Score to Comments'}
                </button>
              )}
              <button
                type="button"
                onClick={handleCopyShare}
                className="flex-1 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold cursor-pointer"
              >
                📋 Copy Grid
              </button>
            </div>

            {community && community.totalSolvers > 0 && mode === 'daily' && (
              <div className="border-t border-slate-800 pt-2.5 flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>
                    Community Solvers: <strong className="text-white">{community.totalSolvers}</strong>
                  </span>
                  <span>
                    Avg Moves: <strong className="text-white">{community.averageMoves}</strong>
                  </span>
                  <span>
                    Par Solves: <strong className="text-emerald-400">{community.parSolvers}</strong>
                  </span>
                </div>

                {community.leaderboard.length > 0 && (
                  <div className="bg-slate-950/70 rounded-xl border border-slate-800/80 p-2.5 flex flex-col gap-1">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">
                      Today’s Fastest Engineers
                    </div>
                    {community.leaderboard.map((row) => (
                      <div
                        key={row.username}
                        className="flex items-center justify-between text-xs py-0.5"
                      >
                        <span className="text-slate-200">
                          <span className="text-slate-500 font-mono mr-1.5">#{row.rank}</span>
                          u/{row.username}
                        </span>
                        <span className="font-mono text-slate-300">
                          {row.moves}m · {formatDuration(row.elapsedSec)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* How to play footer */}
        <p className="text-center text-[11px] text-slate-500 pb-2">
          Tap any tile to rotate 90° clockwise. Connect ⚡ to all 3 green nodes in as few moves as possible.
        </p>
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
