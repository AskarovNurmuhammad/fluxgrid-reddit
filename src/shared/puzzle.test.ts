import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSpoilerFreeShareText,
  generateDailyPuzzle,
  getDayNumber,
  simulateCircuit,
} from './puzzle.ts';

describe('FluxGrid daily puzzle engine', () => {
  it('generates deterministic daily puzzles per date seed', () => {
    const a = generateDailyPuzzle('2026-11-27');
    const b = generateDailyPuzzle('2026-11-27');
    const c = generateDailyPuzzle('2026-11-28');

    assert.deepEqual(a.cells, b.cells);
    assert.equal(a.par, b.par);
    assert.notDeepEqual(a.cells, c.cells);
    assert.equal(getDayNumber('2026-11-27'), 27);
  });

  it('starts unsolved and reaches solved state when rotated to solvedRotation', () => {
    for (const day of ['2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-12-08']) {
      const puzzle = generateDailyPuzzle(day);
      const initialSim = simulateCircuit(puzzle.cells);
      assert.equal(initialSim.totalTargets, 3, `${day} must have 3 target nodes`);
      assert.equal(initialSim.solved, false, `${day} must not start already solved`);

      const solvedCells = puzzle.cells.map((cell) => ({
        ...cell,
        rotation: cell.solvedRotation,
      }));
      const solvedSim = simulateCircuit(solvedCells);
      assert.equal(solvedSim.solved, true, `${day} must be solvable at solvedRotation`);
      assert.equal(solvedSim.litTargetIndices.length, 3);
    }
  });

  it('builds a spoiler-free 5x5 emoji share grid', () => {
    const puzzle = generateDailyPuzzle('2026-11-27');
    const solvedCells = puzzle.cells.map((cell) => ({
      ...cell,
      rotation: cell.solvedRotation,
    }));
    const sim = simulateCircuit(solvedCells);

    const share = buildSpoilerFreeShareText({
      dayNumber: puzzle.dayNumber,
      moves: puzzle.par,
      par: puzzle.par,
      elapsedSec: 34,
      streak: 3,
      percentile: 18,
      cells: solvedCells,
      energizedIndices: sim.energizedIndices,
    });

    assert.match(share, /FluxGrid Daily #27/);
    assert.match(share, /⚡/);
    assert.match(share, /🟢/);
  });
});
