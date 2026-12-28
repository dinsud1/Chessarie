import assert from 'node:assert/strict'
import test from 'node:test'
import { Chess } from 'chess.js'
import { accuracyOf, bookPlies, byLoss, expected, reviewRows, summary } from '../src/gamereview.ts'

const look = (cp, best, extra = {}) => ({ cp, best, pv: [best], ...extra })

test('labels follow the published limits', () => {
  assert.deepEqual([0, 0.02, 0.021, 0.0499, 0.05, 0.0999, 0.1, 0.1999, 0.2, 1].map(byLoss),
    ['best', 'excellent', 'good', 'good', 'inaccuracy', 'inaccuracy', 'mistake', 'mistake', 'blunder', 'blunder'])
})

test('expected points and accuracy use the Lichess formulas, mate is certain', () => {
  assert.equal(expected(0), 0.5)
  assert.ok(Math.abs(expected(100) - 0.591) < 0.001)
  assert.deepEqual([expected(10000), expected(-10000)], [1, 0])
  assert.ok(Math.abs(accuracyOf(0.6, 0.6) - 100) < 0.01)
  assert.ok(Math.abs(accuracyOf(0.6, 0.5) - 64.58) < 0.05)
  assert.equal(accuracyOf(1, 0), 0)
})

test('book stops after the named openings', () => {
  const fens = (moves) => { const g = new Chess(); return [g.fen(), ...moves.map((m) => { g.move(m); return g.fen() })] }
  assert.equal(bookPlies(fens(['e4', 'c5', 'Nf3', 'd6'])), 4)
  assert.equal(bookPlies(fens(['a3', 'h5', 'h4', 'a5', 'Ra2'])) < 5, true)
})

test('mate, black moves and counts are handled from the mover perspective', () => {
  // Budalin mat: 2.g4?? dopušta mat, a crni ga nalazi.
  const rows = reviewRows(['f3', 'e5', 'g4', 'Qh4#'], [look(20, 'e2e4'), look(60, 'e7e5'), look(-60, 'g1h3'), look(10000, 'd8h4', { second: 100 }), look(-10000, '')])
  assert.equal(rows[2].label, 'blunder')
  assert.equal(rows[2].after, 0)
  // Mat u jednom je najbolji potez, ali nije pohvala.
  assert.equal(rows[3].label, 'best')
  assert.equal(rows[3].white, 0)
  assert.equal(rows[3].accuracy > 99.9, true)
  const [white, black] = [summary(rows, 'w'), summary(rows, 'b')]
  assert.equal(white.counts.blunder, 1)
  assert.ok(white.accuracy < black.accuracy)
})

test('game accuracy matches the number Lichess publishes for the same evaluations', () => {
  // Ocjene i postoci: lichess.org/PrzUVkOi
  const evals = [18, 43, 51, 52, 68, 55, 25, 60, 64, 103, 47, 99, 75, 85, 88, 83, 85, 80, 75, 134, 37, 52, 38, 47, 47, 65, 67, 73, 71, 61, -42, -45, -50, -42, -42, -57, -60, -71, -173, 81, -222, -224, -231, -87, -100, -10, -413, 529, 515]
  const win = [15, ...evals].map((cp) => expected(Math.max(-1000, Math.min(1000, cp))))
  const rows = evals.map((_, i) => {
    const [before, after] = i % 2 ? [1 - win[i], 1 - win[i + 1]] : [win[i], win[i + 1]]
    return { before, after, accuracy: accuracyOf(before, after), white: win[i + 1], label: 'good' }
  })
  assert.deepEqual(['w', 'b'].map((side) => Math.round(summary(rows, side).accuracy)), [76, 53])
  assert.equal(summary([], 'w').accuracy, 0)
})
