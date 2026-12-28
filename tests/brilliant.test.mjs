import assert from 'node:assert/strict'
import test from 'node:test'
import { Chess } from 'chess.js'
import { difficulty, isFreeCapture, isSacrifice } from '../src/brilliant.ts'
import { isBrilliant, isGreat } from '../src/gamereview.ts'

const at = (moves) => { const g = new Chess(); for (const m of moves.split(' ')) g.move(m); return g.fen() }
const opera = at('e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5')
const legal = at('e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6')
const byrne = at('Nf3 Nf6 c4 g6 Nc3 Bg7 d4 O-O Bf4 d5 Qb3 dxc4 Qxc4 c6 e4 Nbd7 Rd1 Nb6 Qc5 Bg4 Bg5 Na4 Qa3 Nxc3 bxc3 Nxe4 Bxe7 Qb6 Bc4 Nxc3 Bc5 Rfe8+ Kf1')

test('famous sacrifices are recognised', () => {
  assert.equal(isSacrifice(opera, 'Nxb5'), true)
  assert.equal(isSacrifice(legal, 'Nxe5'), true)
  assert.equal(isSacrifice(byrne, 'Be6'), true)
  // Kvaliteta za skakača na c3.
  assert.equal(isSacrifice('2r3k1/pp3ppp/8/8/8/2N5/PPP2PPP/1K1R4 b - - 0 1', 'Rxc3'), true)
})

test('trades, protected pieces, lost pieces and promotions are not sacrifices', () => {
  assert.equal(isSacrifice(at('e4 e5 Nf3 Nc6 Bb5 a6'), 'Bxc6'), false)
  assert.equal(isSacrifice(at('e4 e5 Bc4 Nc6 Qh5 Nf6'), 'Qxf7#'), false)
  assert.equal(isSacrifice(at('e4 d5 exd5'), 'Qxd5'), false)
  // Lovac na a7 je zarobljen: bijeli ga gubi što god odigrao.
  assert.equal(isSacrifice('8/Bkp5/1p6/8/8/8/8/6K1 w - - 0 1', 'Kf2'), false)
  assert.equal(isSacrifice('1n2k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'axb8=Q+'), false)
})

test('Brilliant needs a sound sacrifice in a game that is not already won', () => {
  const move = { fen: opera, san: 'Nxb5', best: true, loss: 0, before: 0.8, after: 0.8, second: 0.61 }
  assert.equal(isBrilliant(move), true)
  assert.equal(isBrilliant({ ...move, best: false, loss: 0.02 }), true)
  assert.equal(isBrilliant({ ...move, best: false, loss: 0.08 }), false)
  assert.equal(isBrilliant({ ...move, before: 0.4, after: 0.4 }), false)
  assert.equal(isBrilliant({ ...move, before: 1, after: 1, second: 0.95 }), false)
  // U završnici žrtva mora biti jedini dobar potez.
  const ending = { ...move, fen: '2r3k1/pp3ppp/8/8/8/2N5/PPP2PPP/1K1R4 b - - 0 1', san: 'Rxc3' }
  assert.equal(isBrilliant({ ...ending, second: 0.75 }), false)
  assert.equal(isBrilliant({ ...ending, second: 0.6 }), true)
})

test('a sacrifice must be harder to find the higher the rating', () => {
  // Dama za lovca, a odmah zatim pada protivnikova dama.
  const queen = at('e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Ne5 Bf4 Qf6 Qd2 Bc5 Nb5 a6 Nxc7+ Kd8 Nxa8 Ne7 Nc3 Ng4 e5 Bxf2+')
  assert.deepEqual([difficulty(queen, 'Qxf2'), difficulty(opera, 'Nxb5'), difficulty(byrne, 'Be6')], [1, 2, 3])
  const shown = (move) => [undefined, 1300, 1499, 1500, 2099, 2100].map((rating) => isBrilliant({ best: true, loss: 0, before: 0.98, after: 0.98, second: 0.92, ...move, rating }))
  assert.deepEqual(shown({ fen: queen, san: 'Qxf2' }), [false, true, true, false, false, false])
  assert.deepEqual(shown({ fen: opera, san: 'Nxb5' }), [true, true, true, true, true, false])
  assert.deepEqual(shown({ fen: byrne, san: 'Be6' }), [true, true, true, true, true, true])
  // Uz 7,6 pješaka prednosti i bez tog poteza jači igrač to već dobiva.
  assert.deepEqual(shown({ fen: byrne, san: 'Be6', second: 0.943 }), [false, true, true, false, false, false])
  assert.equal(isSacrifice(at('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 d4 exd4'), 'Qxd4'), false)
})

test('Great decides the outcome and is not an obvious capture, check evasion or mate', () => {
  const quiet = { fen: at('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5'), san: 'd5', best: true, loss: 0, before: 0.5, after: 0.5, second: 0.25 }
  assert.equal(isGreat(quiet), true)
  assert.equal(isGreat({ ...quiet, second: 0.4 }), false)
  assert.equal(isGreat({ ...quiet, best: false }), false)
  assert.equal(isGreat({ ...quiet, before: 1, second: 0.5 }), false)
  // Kazna za pogrešku: izjednačena pozicija postaje dobivena.
  assert.equal(isGreat({ ...quiet, before: 0.78, second: 0.72 }, 0.5), true)
  assert.equal(isGreat({ ...quiet, before: 0.78, second: 0.77 }, 0.5), false)
  const free = '4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 1'
  assert.equal(isFreeCapture(free, 'Nxd5'), true)
  assert.equal(isGreat({ ...quiet, fen: free, san: 'Nxd5', before: 0.9, second: 0.1 }), false)
})
