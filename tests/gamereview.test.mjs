import assert from 'node:assert/strict'
import test from 'node:test'
import { Chess } from 'chess.js'
import { accuracyOf, bookPlies, byLoss, expected, reviewRows, summary } from '../src/gamereview.ts'

const look = (cp, best, extra = {}) => ({ cp, best, pv: [best], ...extra })

test('labels follow the published limits', () => {
  assert.deepEqual([0, 0.02, 0.021, 0.0499, 0.05, 0.0999, 0.1, 0.1999, 0.2, 1].map(byLoss),
    ['best', 'excellent', 'good', 'good', 'inaccuracy', 'inaccuracy', 'mistake', 'mistake', 'blunder', 'blunder'])
})

test('expected points use the Lichess formula, mate is certain, and small slips cost far less than blunders', () => {
  assert.equal(expected(0), 0.5)
  assert.ok(Math.abs(expected(100) - 0.591) < 0.001)
  assert.deepEqual([expected(10000), expected(-10000)], [1, 0])
  assert.deepEqual([[0.6, 0.6], [0.5, 0.6], [0.6, 0.58], [0.6, 0.5], [0.6, 0.4], [1, 0]].map(([a, b]) => Math.round(accuracyOf(a, b))), [100, 100, 91, 13, -55, -80])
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

test('game accuracy is the average move, never below zero', () => {
  const rows = (...list) => list.flatMap((accuracy) => [{ accuracy, label: 'good' }, { accuracy: 100, label: 'best' }])
  assert.equal(summary(rows(100, 100, 100, -80), 'w').accuracy, 55)
  assert.equal(summary(rows(100, 100, 100, -80), 'b').accuracy, 100)
  assert.equal(summary(rows(-80, -80), 'w').accuracy, 0)
  assert.equal(summary([], 'w').accuracy, 0)
})
