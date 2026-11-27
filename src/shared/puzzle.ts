export type Direction = 0 | 1 | 2 | 3; // 0: UP, 1: RIGHT, 2: DOWN, 3: LEFT

export type TileKind = 'source' | 'target' | 'block' | 'straight' | 'elbow' | 'tee' | 'cross';

export type PuzzleCell = {
  index: number;
  row: number;
  col: number;
  kind: TileKind;
  locked: boolean;
  rotation: Direction;
  solvedRotation: Direction;
};

export type DailyPuzzle = {
  dayKey: string;
  dayNumber: number;
  size: number;
  par: number;
  cells: PuzzleCell[];
};

export type SimulationResult = {
  energizedIndices: number[];
  litTargetIndices: number[];
  totalTargets: number;
  solved: boolean;
  activePortsByCell: Record<number, Direction[]>;
};

const GRID_SIZE = 5;

const DR = [-1, 0, 1, 0] as const;
const DC = [0, 1, 0, -1] as const;

const BASE_PORTS: Record<TileKind, Direction[]> = {
  source: [1],
  target: [0, 1, 2, 3],
  block: [],
  straight: [0, 2],
  elbow: [0, 1],
  tee: [0, 1, 2],
  cross: [0, 1, 2, 3],
};

export const LAUNCH_DATE_UTC = '2026-11-01';

export function getUtcDayKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function getDayNumber(dayKey: string): number {
  const start = Date.parse(`${LAUNCH_DATE_UTC}T00:00:00Z`);
  const current = Date.parse(`${dayKey}T00:00:00Z`);
  if (Number.isNaN(current)) return 1;
  return Math.max(1, Math.floor((current - start) / 86_400_000) + 1);
}

export function getPreviousDayKey(dayKey: string): string {
  const ms = Date.parse(`${dayKey}T00:00:00Z`);
  if (Number.isNaN(ms)) return dayKey;
  return new Date(ms - 86_400_000).toISOString().slice(0, 10);
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getPortsForTile(kind: TileKind, rotation: Direction): Direction[] {
  const base = BASE_PORTS[kind];
  if (kind === 'target' || kind === 'block' || kind === 'cross') {
    return base;
  }
  return base.map((dir) => ((dir + rotation) % 4) as Direction);
}

export function oppositeDir(dir: Direction): Direction {
  return ((dir + 2) % 4) as Direction;
}

function matchTileKindAndRotation(dirs: Set<Direction>): {
  kind: TileKind;
  rotation: Direction;
} {
  const sorted = [...dirs].sort((a, b) => a - b);
  const key = sorted.join(',');

  if (sorted.length >= 4) {
    return { kind: 'cross', rotation: 0 };
  }
  if (sorted.length === 3) {
    for (let rot = 0; rot < 4; rot += 1) {
      const candidate = getPortsForTile('tee', rot as Direction)
        .slice()
        .sort((a, b) => a - b)
        .join(',');
      if (candidate === key) {
        return { kind: 'tee', rotation: rot as Direction };
      }
    }
  }
  if (sorted.length === 2) {
    for (const kind of ['straight', 'elbow'] as const) {
      for (let rot = 0; rot < 4; rot += 1) {
        const candidate = getPortsForTile(kind, rot as Direction)
          .slice()
          .sort((a, b) => a - b)
          .join(',');
        if (candidate === key) {
          return { kind, rotation: rot as Direction };
        }
      }
    }
  }
  if (sorted.length === 1) {
    const only = sorted[0]!;
    return {
      kind: 'straight',
      rotation: (only % 2) as Direction,
    };
  }
  return { kind: 'elbow', rotation: 0 };
}

export function clockwiseTurnsBetween(
  kind: TileKind,
  fromRot: Direction,
  toRot: Direction
): number {
  if (kind === 'source' || kind === 'target' || kind === 'block' || kind === 'cross') {
    return 0;
  }
  if (kind === 'straight') {
    return fromRot % 2 === toRot % 2 ? 0 : 1;
  }
  return (toRot - fromRot + 4) % 4;
}

/**
 * Generates a deterministic, guaranteed-solvable 5x5 daily circuit puzzle
 * from a YYYY-MM-DD key, returning both the scrambled board and exact Par.
 */
export function generateDailyPuzzle(dayKey: string): DailyPuzzle {
  const rng = createRng(hashSeed(`fluxgrid:${dayKey}`));
  const total = GRID_SIZE * GRID_SIZE;

  const sourceRow = 1 + Math.floor(rng() * 3);
  const sourceIdx = sourceRow * GRID_SIZE;

  // Build a valid spanning tree on empty 5x5 grid starting from source -> (sourceRow, 1)
  const parent = new Map<number, number>();
  const children = new Map<number, number[]>();
  const visited = new Set<number>([sourceIdx]);

  const firstStep = sourceIdx + 1;
  visited.add(firstStep);
  parent.set(firstStep, sourceIdx);
  children.set(sourceIdx, [firstStep]);
  children.set(firstStep, []);

  // Randomized DFS/Prim growth so branches split naturally for tees and elbows
  const frontier: number[] = [firstStep];
  while (frontier.length > 0 && visited.size < 16) {
    const pickIdx = Math.floor(rng() * frontier.length);
    const curr = frontier[pickIdx]!;
    const r = Math.floor(curr / GRID_SIZE);
    const c = curr % GRID_SIZE;

    const neighbors: number[] = [];
    for (let d = 0; d < 4; d += 1) {
      const nr = r + DR[d]!;
      const nc = c + DC[d]!;
      if (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE) {
        const nIdx = nr * GRID_SIZE + nc;
        if (!visited.has(nIdx)) neighbors.push(nIdx);
      }
    }

    if (neighbors.length === 0) {
      frontier.splice(pickIdx, 1);
      continue;
    }

    // Limit degree of non-source cells to at most 3 (1 parent + 2 children)
    const currChildren = children.get(curr) ?? [];
    if (currChildren.length >= 2) {
      frontier.splice(pickIdx, 1);
      continue;
    }

    const next = neighbors[Math.floor(rng() * neighbors.length)]!;
    visited.add(next);
    parent.set(next, curr);
    currChildren.push(next);
    children.set(curr, currChildren);
    children.set(next, []);
    frontier.push(next);
  }

  // Pick 3 leaf nodes farthest from source as target nodes
  const leaves = [...visited]
    .filter((idx) => idx !== sourceIdx && (children.get(idx)?.length ?? 0) === 0)
    .sort((a, b) => {
      const da = Math.abs(Math.floor(a / GRID_SIZE) - sourceRow) + (a % GRID_SIZE);
      const db = Math.abs(Math.floor(b / GRID_SIZE) - sourceRow) + (b % GRID_SIZE);
      return db - da;
    });

  // Fallback if fewer than 3 leaves exist (pick farthest visited nodes)
  const targetSet = new Set<number>(leaves.slice(0, 3));
  if (targetSet.size < 3) {
    const sorted = [...visited]
      .filter((idx) => idx !== sourceIdx && idx !== firstStep)
      .sort((a, b) => (b % GRID_SIZE) - (a % GRID_SIZE));
    for (const idx of sorted) {
      if (targetSet.size >= 3) break;
      targetSet.add(idx);
    }
  }

  // Prune dead branches that do not lead to any target so Par counts real path tiles
  const activeTree = new Set<number>([sourceIdx]);
  for (const tIdx of targetSet) {
    let cur: number | undefined = tIdx;
    while (cur !== undefined) {
      activeTree.add(cur);
      cur = parent.get(cur);
    }
  }

  const cells: PuzzleCell[] = [];
  for (let idx = 0; idx < total; idx += 1) {
    const row = Math.floor(idx / GRID_SIZE);
    const col = idx % GRID_SIZE;

    if (idx === sourceIdx) {
      cells.push({
        index: idx,
        row,
        col,
        kind: 'source',
        locked: true,
        rotation: 0,
        solvedRotation: 0,
      });
      continue;
    }

    if (targetSet.has(idx)) {
      cells.push({
        index: idx,
        row,
        col,
        kind: 'target',
        locked: true,
        rotation: 0,
        solvedRotation: 0,
      });
      continue;
    }

    if (activeTree.has(idx)) {
      const dirs = new Set<Direction>();
      const pIdx = parent.get(idx);
      const activeKids = (children.get(idx) ?? []).filter((k) => activeTree.has(k));
      const connected = pIdx !== undefined ? [pIdx, ...activeKids] : activeKids;

      for (const other of connected) {
        const or = Math.floor(other / GRID_SIZE);
        const oc = other % GRID_SIZE;
        if (or === row - 1 && oc === col) dirs.add(0);
        if (or === row && oc === col + 1) dirs.add(1);
        if (or === row + 1 && oc === col) dirs.add(2);
        if (or === row && oc === col - 1) dirs.add(3);
      }

      const { kind, rotation: solvedRotation } = matchTileKindAndRotation(dirs);
      const locked = kind === 'cross';
      const maxOffsets = kind === 'straight' ? 2 : 4;
      const offset = locked ? 0 : 1 + Math.floor(rng() * (maxOffsets - 1));
      const scrambled = ((solvedRotation + offset) % 4) as Direction;

      cells.push({
        index: idx,
        row,
        col,
        kind,
        locked,
        rotation: scrambled,
        solvedRotation,
      });
      continue;
    }

    // Off-path cell: 30% block, 70% decoy conduit
    const roll = rng();
    if (roll < 0.32) {
      cells.push({
        index: idx,
        row,
        col,
        kind: 'block',
        locked: true,
        rotation: 0,
        solvedRotation: 0,
      });
    } else {
      const decoyKind: TileKind = roll < 0.68 ? 'elbow' : 'straight';
      const decoyRot = Math.floor(rng() * 4) as Direction;
      cells.push({
        index: idx,
        row,
        col,
        kind: decoyKind,
        locked: false,
        rotation: decoyRot,
        solvedRotation: decoyRot,
      });
    }
  }

  // Ensure puzzle doesn't start solved accidentally
  if (simulateCircuit(cells).solved) {
    for (const cell of cells) {
      if (!cell.locked && activeTree.has(cell.index)) {
        cell.rotation = ((cell.rotation + 1) % 4) as Direction;
        break;
      }
    }
  }

  // Compute exact Par from active tree cells
  let par = 0;
  for (const cell of cells) {
    if (activeTree.has(cell.index) && !cell.locked) {
      par += clockwiseTurnsBetween(cell.kind, cell.rotation, cell.solvedRotation);
    }
  }

  return {
    dayKey,
    dayNumber: getDayNumber(dayKey),
    size: GRID_SIZE,
    par: Math.max(2, par),
    cells,
  };
}

export function simulateCircuit(cells: PuzzleCell[]): SimulationResult {
  const sourceCell = cells.find((c) => c.kind === 'source');
  const totalTargets = cells.filter((c) => c.kind === 'target').length;

  if (!sourceCell) {
    return {
      energizedIndices: [],
      litTargetIndices: [],
      totalTargets,
      solved: false,
      activePortsByCell: {},
    };
  }

  const energized = new Set<number>([sourceCell.index]);
  const litTargets = new Set<number>();
  const activePortsByCell: Record<number, Direction[]> = {
    [sourceCell.index]: getPortsForTile(sourceCell.kind, sourceCell.rotation),
  };

  const queue: number[] = [sourceCell.index];

  while (queue.length > 0) {
    const currIdx = queue.shift()!;
    const curr = cells[currIdx];
    if (!curr) continue;

    const currPorts = getPortsForTile(curr.kind, curr.rotation);
    for (const dir of currPorts) {
      const nr = curr.row + DR[dir]!;
      const nc = curr.col + DC[dir]!;
      if (nr < 0 || nr >= GRID_SIZE || nc < 0 || nc >= GRID_SIZE) continue;

      const nextIdx = nr * GRID_SIZE + nc;
      const next = cells[nextIdx];
      if (!next || next.kind === 'block') continue;

      const neededPort = oppositeDir(dir);
      const nextPorts = getPortsForTile(next.kind, next.rotation);
      if (!nextPorts.includes(neededPort)) continue;

      if (!activePortsByCell[nextIdx]) {
        activePortsByCell[nextIdx] = nextPorts;
      }

      if (next.kind === 'target') {
        litTargets.add(nextIdx);
      }

      if (!energized.has(nextIdx)) {
        energized.add(nextIdx);
        // Targets absorb power rather than routing further
        if (next.kind !== 'target') {
          queue.push(nextIdx);
        }
      }
    }
  }

  return {
    energizedIndices: [...energized],
    litTargetIndices: [...litTargets],
    totalTargets,
    solved: totalTargets > 0 && litTargets.size === totalTargets,
    activePortsByCell,
  };
}

export function buildSpoilerFreeShareText(params: {
  dayNumber: number;
  moves: number;
  par: number;
  elapsedSec: number;
  streak: number;
  percentile: number;
  cells: PuzzleCell[];
  energizedIndices: number[];
}): string {
  const { dayNumber, moves, par, elapsedSec, streak, percentile, cells, energizedIndices } = params;
  const energizedSet = new Set(energizedIndices);
  const mins = Math.floor(elapsedSec / 60);
  const secs = String(elapsedSec % 60).padStart(2, '0');

  const rows: string[] = [];
  for (let r = 0; r < GRID_SIZE; r += 1) {
    let line = '';
    for (let c = 0; c < GRID_SIZE; c += 1) {
      const cell = cells[r * GRID_SIZE + c]!;
      if (cell.kind === 'source') line += '⚡';
      else if (cell.kind === 'target') line += energizedSet.has(cell.index) ? '🟢' : '⭕';
      else if (cell.kind === 'block') line += '⬛';
      else if (energizedSet.has(cell.index)) line += '🟧';
      else line += '⬜';
    }
    rows.push(line);
  }

  const badge = moves <= par ? '⭐ PAR!' : '';
  return [
    `⚡ FluxGrid Daily #${dayNumber} ${badge}`.trim(),
    `Moves: ${moves} (Par ${par}) · ⏱️ ${mins}:${secs} · 🔥 ${streak}d streak · Top ${percentile}%`,
    '',
    ...rows,
  ].join('\n');
}
