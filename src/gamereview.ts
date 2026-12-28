import { Chess } from 'chess.js'
import { epd } from './explorer.ts'
import { isMate } from './score.ts'
import { openings } from './openings.ts'
import { difficulty, isEndgame, isFreeCapture, isSacrifice } from './brilliant.ts'

export type Label = 'brilliant' | 'great' | 'best' | 'excellent' | 'good' | 'book' | 'inaccuracy' | 'mistake' | 'miss' | 'blunder'
/** Ocjena iz perspektive strane na potezu; `second` je druga najbolja mogućnost, ako postoji. */
export type Look = { cp: number; best: string; pv: string[]; second?: number }
/** Rejting bijeloga i crnoga, ako je poznat. */
export type Elo = (number | undefined)[]
export type Row = { san: string; label: Label; before: number; after: number; accuracy: number; best: string; white: number }

/** Naziv i boja oznake. Zelena je samo ovdje, kao na Chess.comu; ostatak sučelja je nema. Crteži su u Badge.tsx. */
export const labels: Record<Label, [string, string]> = {
  brilliant: ['Brilliant', '#1fb4d2'], great: ['Great', '#4a7cf0'], best: ['Best', '#6fae45'], excellent: ['Excellent', '#86b85c'], good: ['Good', '#80998a'],
  book: ['Book', '#a98363'], inaccuracy: ['Inaccuracy', '#e8a62c'], mistake: ['Mistake', '#e87a38'], miss: ['Miss', '#d9707c'], blunder: ['Blunder', '#d9403a'],
}

/** Očekivani bodovi od 0 do 1 po Lichessovoj formuli; mat je siguran ishod. */
export function expected(cp: number): number {
  if (isMate(cp)) return cp > 0 ? 1 : 0
  return 0.5 + 0.5 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)
}

/** Točnost poteza u postocima po Lichessovoj formuli; bod više jer ni analiza nije savršena. */
export const accuracyOf = (before: number, after: number) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * Math.max(0, before - after) * 100) - 2.1669))

export function byLoss(loss: number): Label {
  return loss <= 0 ? 'best' : loss <= 0.02 ? 'excellent' : loss < 0.05 ? 'good' : loss < 0.1 ? 'inaccuracy' : loss < 0.2 ? 'mistake' : 'blunder'
}

/** Broj početnih poteza koji prolaze kroz imenovana otvaranja; dopušta najviše dva neimenovana poteza između njih. */
export function bookPlies(fens: string[]): number {
  let last = 0
  for (let i = 1; i < fens.length && i - last <= 3; i++) if (openings[epd(fens[i])]) last = i
  return last
}

/** Granice koje Chess.com ne objavljuje; ove su Linijina procjena. */
const winning = 0.7, losing = 0.3
/** Naša procjena: što jači igrač, to žrtva mora biti teža (`hard`, v. `difficulty`), a partija prije nje manje dobivena (`decided`, deset ili sedam pješaka). */
const demands = (rating = 1500) => (rating < 1500 ? { hard: 1, decided: expected(1000) } : { hard: rating < 2100 ? 2 : 3, decided: 0.93 })

type Moment = { fen: string; san: string; best: boolean; loss: number; before: number; after: number; second?: number; /** Rejting igrača; bez njega vrijede pravila za 1500. */ rating?: number }

/** Dobra žrtva: najbolji ili gotovo najbolji potez, pozicija nakon njega nije loša, a bez njega partija nije već dobivena. */
export function isBrilliant({ fen, san, best, loss, before, after, second, rating }: Moment): boolean {
  if (loss > 0.02 || after < 0.45 || second === undefined) return false
  const without = best ? second : before
  const { hard, decided } = demands(rating)
  if (without >= decided) return false
  // U završnici žrtva mora biti jedini dobar potez.
  if (isEndgame(fen) && !(best && before - second >= 0.1)) return false
  return isSacrifice(fen, san) && difficulty(fen, san) >= hard
}

const outcome = (points: number) => (points >= winning ? 2 : points > losing ? 1 : 0)

/** Presudan potez: jedini koji čuva ishod, ili kazna za protivnikovu pogrešku koja ga mijenja. `earlier` je moja pozicija prije te pogreške. */
export function isGreat({ fen, san, best, before, second }: Moment, earlier?: number): boolean {
  // Kad je mat već na ploči, šah tjera na potez ili se figura uzima besplatno, potez je očit.
  if (!best || second === undefined || before >= 1 || before < 0.4) return false
  const game = new Chess(fen)
  if (game.inCheck() || game.moves().length <= 2 || isFreeCapture(fen, san)) return false
  if (before - second >= 0.1 && outcome(second) < outcome(before)) return true
  const turned = earlier !== undefined && before - earlier >= 0.1 && outcome(before) > outcome(earlier)
  return turned && before - second >= 0.05
}

/** Žrtve vrijedi provjeriti dublje: plitka analiza ih često ne razumije. */
export const doubtful = (rows: Row[], fens: string[]) => rows.flatMap((r, i) => (r.label !== 'book' && r.before - r.after <= 0.25 && isSacrifice(fens[i], r.san) ? [i] : []))

export function reviewRows(moves: string[], looks: Look[], elo: Elo = []): Row[] {
  const game = new Chess()
  const played = moves.map((san) => game.move(san))
  const fens = [new Chess().fen(), ...played.map((m) => m.after)]
  const book = bookPlies(fens)
  const rows: Row[] = []
  for (const [i, move] of played.entries()) {
    const now = looks[i]
    const uci = move.from + move.to + (move.promotion ?? '')
    const before = expected(now.cp)
    const isBest = uci === now.best
    // Isti potez i dublja analiza znaju dati sitnu razliku; najbolji potez po definiciji ne gubi ništa.
    const after = isBest ? before : Math.min(before, 1 - expected(looks[i + 1].cp))
    const loss = before - after
    const second = now.second === undefined ? undefined : expected(now.second)
    const recapture = i > 0 && played[i - 1].captured !== undefined && played[i - 1].to === move.to
    const slip = i > 0 ? rows[i - 1].before - rows[i - 1].after : 0
    const moment: Moment = { fen: fens[i], san: move.san, best: isBest, loss, before, after, second, rating: elo[i % 2] }
    const earlier = i > 0 ? 1 - rows[i - 1].before : undefined
    let label = byLoss(loss)
    if (i < book && loss < 0.1 && !isMate(now.cp)) label = 'book'
    else if (isBrilliant(moment)) label = 'brilliant'
    else if (!recapture && isGreat(moment, earlier)) label = 'great'
    else if (loss >= 0.1 && slip >= 0.1 && before >= winning && (earlier ?? 1) < winning && after >= losing) label = 'miss'
    rows.push({ san: move.san, label, before, after, accuracy: accuracyOf(before, after), best: now.best, white: move.color === 'w' ? after : 1 - after })
  }
  return rows
}

const deviation = (list: number[]) => {
  const mean = list.reduce((sum, n) => sum + n, 0) / list.length
  return Math.sqrt(list.reduce((sum, n) => sum + (n - mean) ** 2, 0) / list.length)
}

/** Točnost cijele partije kao na Lichessu. Običan prosjek bi je napuhao: potezi u napetim dijelovima nose više, a harmonijska sredina ne da da dobri potezi sakriju grubu pogrešku. */
function gameAccuracy(rows: Row[], color: 'w' | 'b'): number {
  const win = [rows[0]?.before ?? 0.5, ...rows.map((r) => r.white)].map((p) => p * 100)
  const size = Math.max(2, Math.min(8, Math.floor(rows.length / 10)))
  let count = 0, weights = 0, weighted = 0, inverse = 0
  for (const [i, { accuracy }] of rows.entries()) {
    if ((i % 2 === 0) !== (color === 'w')) continue
    const from = Math.max(0, i - (size - 2))
    const weight = Math.max(0.5, Math.min(12, deviation(win.slice(from, from + size))))
    count++
    weights += weight
    weighted += accuracy * weight
    inverse += 1 / Math.max(1, accuracy)
  }
  return count ? (weighted / weights + count / inverse) / 2 : 0
}

export function summary(rows: Row[], color: 'w' | 'b') {
  const mine = rows.filter((_, i) => (i % 2 === 0) === (color === 'w'))
  const counts: Partial<Record<Label, number>> = {}
  for (const { label } of mine) counts[label] = (counts[label] ?? 0) + 1
  return { accuracy: gameAccuracy(rows, color), counts }
}

export type Reviewed = { fens: string[]; looks: Look[]; rows: Row[] }
/** Gotovi pregledi ostaju dok je stranica otvorena. */
export const ready = new Map<string, Reviewed>()
export const reviewOf = (id: string) => ready.get(id)
