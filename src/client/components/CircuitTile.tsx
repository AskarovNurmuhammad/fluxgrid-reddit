import type { PuzzleCell } from '../../shared/puzzle';

type CircuitTileProps = {
  cell: PuzzleCell;
  visualAngle: number;
  energized: boolean;
  allSolved: boolean;
  hinted: boolean;
  onRotate: (index: number) => void;
};

export const CircuitTile = ({
  cell,
  visualAngle,
  energized,
  allSolved,
  hinted,
  onRotate,
}: CircuitTileProps) => {
  const strokeColor = allSolved && energized ? '#10b981' : energized ? '#ff6b2b' : '#475569';
  const glowColor =
    allSolved && energized
      ? 'drop-shadow(0 0 6px rgba(16, 185, 129, 0.75))'
      : energized
        ? 'drop-shadow(0 0 6px rgba(255, 107, 43, 0.7))'
        : 'none';

  const baseBg =
    cell.kind === 'block'
      ? 'bg-slate-950/90 border-slate-800/80 cursor-default'
      : cell.locked
        ? energized
          ? 'bg-slate-900 border-amber-500/60 cursor-default'
          : 'bg-slate-900 border-slate-700 cursor-default'
        : hinted
          ? 'bg-amber-950/50 border-amber-400 ring-2 ring-amber-400/70 cursor-pointer'
          : energized
            ? allSolved
              ? 'bg-emerald-950/35 border-emerald-500/60 cursor-pointer hover:border-emerald-400'
              : 'bg-orange-950/30 border-orange-500/50 cursor-pointer hover:border-orange-400'
            : 'bg-slate-800/85 border-slate-700 cursor-pointer hover:border-slate-500 hover:bg-slate-800';

  return (
    <button
      type="button"
      disabled={cell.locked}
      onClick={() => onRotate(cell.index)}
      aria-label={`Tile ${cell.row + 1},${cell.col + 1} ${cell.kind}${cell.locked ? ' locked' : ''}`}
      className={`flux-tile-btn relative aspect-square w-full rounded-xl border flex items-center justify-center overflow-hidden select-none ${baseBg}`}
    >
      {cell.kind === 'block' ? (
        <div className="w-6 h-6 rounded-md bg-slate-800/80 border border-slate-700/70 flex items-center justify-center">
          <div className="w-2 h-2 rounded-xs bg-slate-600" />
        </div>
      ) : (
        <svg
          viewBox="0 0 100 100"
          className="w-full h-full flux-rotor"
          style={{
            transform: `rotate(${visualAngle}deg)`,
            filter: glowColor,
          }}
        >
          {cell.kind === 'source' && (
            <>
              <line
                x1="50"
                y1="50"
                x2="100"
                y2="50"
                stroke={strokeColor}
                strokeWidth="14"
                strokeLinecap="round"
              />
              <circle cx="50" cy="50" r="24" fill="#ff5414" stroke="#fed7aa" strokeWidth="4" />
              <path
                d="M53 35 L42 52 H51 L47 65 L59 48 H50 Z"
                fill="#ffffff"
              />
            </>
          )}

          {cell.kind === 'target' && (
            <>
              <line x1="50" y1="0" x2="50" y2="24" stroke={strokeColor} strokeWidth="10" strokeLinecap="round" />
              <line x1="100" y1="50" x2="76" y2="50" stroke={strokeColor} strokeWidth="10" strokeLinecap="round" />
              <line x1="50" y1="100" x2="50" y2="76" stroke={strokeColor} strokeWidth="10" strokeLinecap="round" />
              <line x1="0" y1="50" x2="24" y2="50" stroke={strokeColor} strokeWidth="10" strokeLinecap="round" />
              <circle
                cx="50"
                cy="50"
                r="23"
                fill={energized ? '#10b981' : '#1e293b'}
                stroke={energized ? '#a7f3d0' : '#64748b'}
                strokeWidth="5"
              />
              <circle
                cx="50"
                cy="50"
                r="9"
                fill={energized ? '#ecfdf5' : '#475569'}
              />
            </>
          )}

          {cell.kind === 'straight' && (
            <>
              <line
                x1="50"
                y1="0"
                x2="50"
                y2="100"
                stroke={strokeColor}
                strokeWidth="14"
                strokeLinecap="round"
              />
              <circle cx="50" cy="50" r="9" fill={energized ? '#fde68a' : '#64748b'} />
            </>
          )}

          {cell.kind === 'elbow' && (
            <>
              <path
                d="M 50 0 L 50 50 L 100 50"
                fill="none"
                stroke={strokeColor}
                strokeWidth="14"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="50" cy="50" r="9" fill={energized ? '#fde68a' : '#64748b'} />
            </>
          )}

          {cell.kind === 'tee' && (
            <>
              <path
                d="M 50 0 L 50 100 M 50 50 L 100 50"
                fill="none"
                stroke={strokeColor}
                strokeWidth="14"
                strokeLinecap="round"
              />
              <circle cx="50" cy="50" r="10" fill={energized ? '#fde68a' : '#64748b'} />
            </>
          )}

          {cell.kind === 'cross' && (
            <>
              <line x1="50" y1="0" x2="50" y2="100" stroke={strokeColor} strokeWidth="14" />
              <line x1="0" y1="50" x2="100" y2="50" stroke={strokeColor} strokeWidth="14" />
              <circle cx="50" cy="50" r="11" fill={energized ? '#fde68a' : '#64748b'} />
            </>
          )}
        </svg>
      )}
    </button>
  );
};
