import assert from 'node:assert/strict'
import test from 'node:test'
import { Chess } from 'chess.js'
import { accuracyOf, bookPlies, byLoss, expected, lichessAccuracy, lossOf, reviewRows, summary, tiltOf } from '../src/gamereview.ts'

const look = (cp, best, extra = {}) => ({ cp, best, pv: [best], ...extra })

test('labels follow the published limits', () => {
  assert.deepEqual([0, 0.02, 0.021, 0.0499, 0.05, 0.0999, 0.1, 0.1999, 0.2, 1].map(byLoss),
    ['best', 'excellent', 'good', 'good', 'inaccuracy', 'inaccuracy', 'mistake', 'mistake', 'blunder', 'blunder'])
})

test('expected points use the Lichess formula, mate is certain, and small slips cost far less than blunders', () => {
  assert.equal(expected(0), 0.5)
  assert.ok(Math.abs(expected(100) - 0.591) < 0.001)
  assert.deepEqual([expected(10000), expected(-10000)], [1, 0])
  const costs = [[50, 50], [0, 80], [100, 70], [100, 0], [100, -100], [19990, 900], [19990, -19990]].map(([a, b]) => Math.round(accuracyOf(lossOf(a, b))))
  assert.deepEqual(costs, [100, 100, 85, 24, -40, 30, -75])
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
  assert.equal(rows[3].accuracy, 100 + tiltOf(1))
  const [white, black] = [summary(rows, 'w'), summary(rows, 'b')]
  assert.equal(white.counts.blunder, 1)
  assert.ok(white.accuracy < black.accuracy)
})

test('the only legal move does not count towards accuracy', () => {
  // 1.e4 f6 2.Qh5+: g6 je jedini potez.
  const rows = reviewRows(['e4', 'f6', 'Qh5+', 'g6'], [look(20, 'e2e4'), look(-20, 'e7e5'), look(80, 'd2d4'), look(-50, 'g7g6'), look(50, 'h5e2')])
  assert.equal(rows[3].accuracy, undefined)
  assert.equal(summary(rows, 'b').accuracy, rows[1].accuracy)
})

test('accuracy averages the loss of both passes, labels come from the first', () => {
  const first = [look(100, 'd2d4'), look(-100, '')], second = [look(100, 'd2d4'), look(0, '')]
  const row = reviewRows(['e4'], first, [], second)[0]
  assert.equal(row.accuracy, accuracyOf(lossOf(100, 0) / 2) + tiltOf(1 / (1 + Math.exp(-0.39))))
  assert.equal(row.label, reviewRows(['e4'], first)[0].label)
})

test('accuracy is stricter when one side is better but not yet winning, equally for both sides', () => {
  assert.deepEqual([0.5, 0.68, 0.32, 1, 1.06].map(tiltOf).map((n) => Math.round(n * 10) / 10), [3.8, -7.4, -7.4, -4.8, -4.8])
  assert.ok(Math.abs(tiltOf(0.55) - 2.15) < 1e-9)
})

test('game accuracy is the average move, from 0 to 100', () => {
  const rows = (...list) => list.flatMap((accuracy) => [{ accuracy, label: 'good' }, { accuracy: 100, label: 'best' }])
  assert.equal(summary(rows(100, 100, 100, -80), 'w').accuracy, 55)
  assert.equal(summary(rows(100, 100, 100, -80), 'b').accuracy, 100)
  assert.equal(summary(rows(-80, -80), 'w').accuracy, 0)
  assert.equal(summary(rows(103, 103), 'w').accuracy, 100)
  assert.equal(summary([], 'w').accuracy, 0)
})

test('Lichess accuracy matches the percentages Lichess itself gives for the same evaluations', () => {
  // Ocjene i postotak: https://lichess.org/wGuqqJ5C
  const cps = [15, 23, 82, 62, 65, 71, 72, 65, 70, 17, 36, 40, 50, 12, 8, 8, -1, 0, 59, -25, 676, 530, 501, 511, 525, 444, 864, 559, 583, 559, 809, 626, 771, 719, 738, 743, 934, 957, 1214, 1254, 20000, 2154]
  assert.deepEqual(lichessAccuracy(cps).map(Math.round), [90, 71])
  assert.deepEqual(lichessAccuracy([15]), [0, 0])
  assert.deepEqual(lichessAccuracy([15, 15, 15]), [100, 100])
})
