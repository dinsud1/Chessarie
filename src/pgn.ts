import { Chess } from 'chess.js'
import type { Repertoire } from './repertoireStorage.ts'
import { isMark, markOfNag, nags, type Mark } from './marks.ts'
import { addMove, continuations, type Variations } from './variations.ts'

/** Uvozi poteze, podvarijante i komentare, a linije iz Lichess studije nazove po njihovu poglavlju. Postojeće grane, nazivi i komentari ostaju. */
export function importPgn(repertoire: Repertoire, pgn: string) {
  let variations = repertoire.variations
  const notes = { ...repertoire.notes }
  const marks: Record<string, Mark> = { ...repertoire.marks }
  const { chapters = [] } = repertoire
  const named = new Map<string, { name: string; path: string[] }>()
  let failed = 0
  for (const game of pgn.replace(/\r/g, '').split(/\n(?=\[Event )/)) {
    if (/^\[FEN /m.test(game)) { failed++; continue }
    const chapter = /^\[ChapterName "(.*)"\]$/m.exec(game)?.[1].replace(/\\(["\\])/g, '$1').trim()
    const body = game.replace(/^\s*\[.*\]\s*$/gm, '')
    // `lost` broji poteze od prvog koji se nije mogao pročitati: ostatak te varijante se preskače, a ostale ne.
    type Spot = { path: string[]; fens: string[]; lost: number }
    let now: Spot = { path: [], fens: [new Chess().fen()], lost: 0 }
    const stack: Spot[] = []
    let broken = false
    const close = () => { if (chapter && now.path.length) { const key = now.path.join(' '); if (!named.has(key)) named.set(key, { name: chapter, path: now.path }) } }
    for (const token of body.match(/\{[^}]*\}|;[^\n]*|\(|\)|[^\s(){};]+/g) ?? []) {
      const key = now.path.join(' ')
      if (token === '(') {
        stack.push(now)
        now = now.lost ? { ...now, lost: now.lost - 1 } : { path: now.path.slice(0, -1), fens: now.fens.slice(0, Math.max(1, now.fens.length - 1)), lost: 0 }
      } else if (token === ')') {
        close()
        now = stack.pop() ?? now
      } else if (token.startsWith('{')) {
        const text = token.slice(1, -1).replace(/\[%[^\]]*\]/g, '').trim()
        if (text && !now.lost && !notes[key]?.includes(text)) notes[key] = notes[key] ? `${notes[key]}\n${text}` : text
      } else if (/^(\$\d+|[!?]+)$/.test(token)) {
        const mark = isMark(token) ? token : markOfNag(token)
        if (mark && key && !now.lost) marks[key] ??= mark
      } else if (!/^(;.*|\*|1-0|0-1|1\/2-1\/2)$/.test(token)) {
        const suffix = /[!?]+$/.exec(token)?.[0]
        const san = token.replace(/[!?]+$/, '').replace(/^\d+\.+/, '').replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O')
        if (!san) continue
        if (now.lost) { now = { ...now, lost: now.lost + 1 }; continue }
        try {
          if (san === '--') throw new Error('Repertoar nema praznih poteza.')
          const move = new Chess(now.fens.at(-1)).move(san)
          variations = addMove(variations, now.path, move.san)
          now = { path: [...now.path, move.san], fens: [...now.fens, move.after], lost: 0 }
          if (isMark(suffix)) marks[now.path.join(' ')] ??= suffix
        } catch { broken = true; now = { ...now, lost: 1 } }
      }
    }
    close()
    if (broken) failed++
  }
  // Naziv dobiva samo linija koja ga još nema; put usred duže linije nije zasebna linija.
  const fresh = [...named.values()].filter(({ path }) => !Object.keys(continuations(variations, path)).length && !chapters.some((c) => c.path.every((san, i) => path[i] === san)))
  return { repertoire: { ...repertoire, variations, notes, ...(Object.keys(marks).length ? { marks } : {}), ...(fresh.length ? { chapters: [...chapters, ...fresh] } : {}) }, failed }
}

export function exportPgn({ variations, notes = {}, marks = {} }: Repertoire): string {
  const comment = (path: string[]) => {
    const text = notes[path.join(' ')]
    return text ? ` {${text.replaceAll('}', ')')}}` : ''
  }
  const move = (path: string[], numbered: boolean) => {
    const ply = path.length - 1
    const number = ply % 2 === 0 ? `${ply / 2 + 1}. ` : numbered ? `${(ply + 1) / 2}... ` : ''
    const mark = marks[path.join(' ')]
    return `${number}${path[ply]}${mark ? ` $${nags[mark]}` : ''}${comment(path)}`
  }
  const line = (node: Variations, path: string[], numbered: boolean): string => {
    const [main, ...others] = Object.keys(node)
    if (!main) return ''
    let text = ` ${move([...path, main], numbered)}`
    for (const san of others) {
      const next = [...path, san]
      text += ` (${move(next, true)}${line(continuations(variations, next), next, Boolean(comment(next)))})`
    }
    return text + line(node[main], [...path, main], others.length > 0 || Boolean(comment([...path, main])))
  }
  return `[Event "Chesserie repertoire"]\n\n${comment([]).trim()}${line(variations, [], true)} *\n`.replace('\n\n ', '\n\n')
}
