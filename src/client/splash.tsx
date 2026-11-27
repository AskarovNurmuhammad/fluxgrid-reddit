import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { DailyStateResponse } from '../shared/api';
import { generateDailyPuzzle, getUtcDayKey } from '../shared/puzzle';

function getContextUsername(): string | undefined {
  try {
    return (context as { username?: string } | undefined)?.username;
  } catch {
    return undefined;
  }
}

export const Splash = () => {
  const dayKey = getUtcDayKey();
  const puzzle = generateDailyPuzzle(dayKey);
  const [dailyMeta, setDailyMeta] = useState<DailyStateResponse | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/daily?dayKey=${encodeURIComponent(dayKey)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: DailyStateResponse | null) => {
        if (active && data?.type === 'daily_state') {
          setDailyMeta(data);
        }
      })
      .catch(() => {
        // Ignore transient offline preview error
      });
    return () => {
      active = false;
    };
  }, [dayKey]);

  const username = dailyMeta?.username ?? getContextUsername() ?? 'player';
  const solvers = dailyMeta?.community.totalSolvers ?? 0;
  const streak = dailyMeta?.streak ?? 0;
  const solvedToday = Boolean(dailyMeta?.completion);

  return (
    <div className="flex flex-col items-center justify-between min-h-screen bg-slate-950 text-slate-100 px-5 py-6 select-none">
      <div className="flex items-center justify-between w-full max-w-md text-xs text-slate-400">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900 border border-slate-800 font-semibold text-orange-400">
          ⚡ Daily #{puzzle.dayNumber}
        </span>
        <span className="inline-flex items-center gap-2">
          {streak > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-amber-950/70 border border-amber-700/60 text-amber-300 font-semibold">
              🔥 {streak}d streak
            </span>
          )}
          <span className="text-slate-400">u/{username}</span>
        </span>
      </div>

      <div className="flex flex-col items-center text-center gap-3 my-2">
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-500 flex items-center justify-center shadow-lg shadow-orange-500/25">
          <svg viewBox="0 0 64 64" className="w-10 h-10">
            <path
              d="M36 8 L16 36 H30 L26 56 L48 28 H34 Z"
              fill="#ffffff"
            />
          </svg>
        </div>

        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            FluxGrid Daily
          </h1>
          <p className="text-sm text-slate-300 mt-1 max-w-xs">
            Rotate the 5×5 circuit tiles to power all 3 nodes simultaneously. Everyone gets the same puzzle today!
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-300 bg-slate-900/90 border border-slate-800 rounded-xl px-4 py-2">
          <span>
            Par: <strong className="text-white">{puzzle.par} moves</strong>
          </span>
          <span className="text-slate-700">|</span>
          <span>
            Solved today: <strong className="text-emerald-400">{solvers}</strong>
          </span>
        </div>
      </div>

      <div className="flex flex-col items-center gap-2 w-full max-w-xs">
        <button
          type="button"
          onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
          className="w-full py-3 px-6 rounded-xl bg-[#ff5414] hover:bg-[#e4480e] active:scale-[0.98] transition text-white font-bold text-base shadow-lg shadow-orange-600/30 cursor-pointer"
        >
          {solvedToday ? 'View Today’s Result & Practice' : 'Play Today’s Puzzle'}
        </button>
        <span className="text-[11px] text-slate-500">
          New circuit resets daily at 00:00 UTC · Share your grid in comments
        </span>
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
