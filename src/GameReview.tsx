import { Fragment, useEffect, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { idea } from './candidates'
import { classify } from './classify.ts'
import { forget, likeLichess, see } from './engine'
import Badge from './Badge.tsx'
import LineMoves from './LineMoves.tsx'
import { after, peekable, type Peek } from './peek.ts'
import { mated } from './score.ts'
import ScorePill from './ScorePill.tsx'
import { byLoss, doubtful, expected, labels, lichessAccuracy, ready, reviewRows, summary, type Label, type Look, type Reviewed } from './gamereview.ts'
import type { GameReport } from './games.ts'
import { kindNames } from './insights.ts'
import type { Puzzle } from './backup'

/** Jedan prolaz kroz sve pozicije partije, zadanim redom. */
async function pass(fens: string[], order: number[], depth: number, progress: (done: number, total: number) => void, stopped: () => boolean): Promise<Look[] | null> {
  const looks: Look[] = []
  forget()
  for (const [n, i] of order.entries()) {
    if (stopped()) return null
    progress(n, fens.length)
    const position = new Chess(fens[i])
    looks[i] = position.isGameOver() ? { cp: position.isCheckmate() ? -mated : 0, best: '', pv: [] } : await see(fens[i], depth).catch(() => see(fens[i], 13)) // Engine rijetko zapne u dubljoj analizi; tada ide ponovno, pliće.
  }
  return looks
}

async function build(report: GameReport, depth: number, progress: (done: number, total: number) => void, stopped: () => boolean): Promise<Reviewed | null> {
  const game = new Chess()
  const fens = [game.fen()]
  for (const san of report.moves) { game.move(san); fens.push(game.fen()) }
  const looks = await pass(fens, [...fens.keys()], depth, progress, stopped)
  if (!looks) return null
  // Žrtve plitka analiza često krivo ocijeni, pa se pozicije prije i poslije njih gledaju dublje.
  for (const ply of depth < 18 ? doubtful(reviewRows(report.moves, looks, report.elo), fens).slice(0, 8) : []) {
    for (const at of [ply, ply + 1]) {
      if (stopped()) return null
      if (!new Chess(fens[at]).isGameOver()) looks[at] = await see(fens[at], 18).catch(() => looks[at])
    }
  }
  const done = { fens, looks, depth, rows: reviewRows(report.moves, looks, report.elo) }
  ready.set(report.id, done)
  return done
}

/** Dublja analiza: drugi prolaz ide od kraja partije, pa griješi drukčije od prvog; prosjek oba bliži je Chess.comu. */
async function deepen(report: GameReport, data: Reviewed, progress: (done: number, total: number) => void, stopped: () => boolean): Promise<Reviewed | null> {
  const again = await pass(data.fens, [...data.fens.keys()].reverse(), 13, progress, stopped)
  if (!again) return null
  const done = { ...data, deep: reviewRows(report.moves, data.looks, report.elo, again) }
  ready.set(report.id, done)
  return done
}

const sans = (fen: string, pv: string[]) => {
  const game = new Chess(fen)
  return pv.slice(0, 8).map((m) => game.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }).san)
}
/** Oznake koje se ističu u popisu poteza; ostale bi samo smetale. */
const loud: Label[] = ['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder']
const weakLabels: Label[] = ['inaccuracy', 'mistake', 'miss', 'blunder']

const tried = new Map<string, Look>()
async function lookAt(fen: string): Promise<Look> {
  const known = tried.get(fen)
  if (known) return known
  const position = new Chess(fen)
  const found = position.isGameOver() ? { cp: position.isCheckmate() ? -mated : 0, best: '', pv: [] } : await see(fen, 15)
  tried.set(fen, found)
  return found
}

type TriedProps = { from: string; extra: string[]; fen: string; onPeek: (peek: Peek | null) => void; onExtra: (line: string[]) => void; onBack: () => void }

/** Probna linija iz partije: ocjena zadnjeg poteza i najbolji nastavak. */
function Tried({ from, extra, fen, onPeek, onExtra, onBack }: TriedProps) {
  const [found, setFound] = useState<{ fen: string; now: Look; label: Label } | null>(null)
  const [problem, setProblem] = useState(false)
  const line = extra.join(' ')
  useEffect(() => {
    let alive = true
    const before = after(from, line.split(' ').slice(0, -1)).fen()
    const timer = setTimeout(() => {
      void (async () => {
        const [was, now] = [await lookAt(before), await lookAt(fen)]
        const move = new Chess(before).move(line.split(' ').at(-1)!)
        const best = move.from + move.to + (move.promotion ?? '') === was.best
        if (alive) { setFound({ fen, now, label: best ? 'best' : byLoss(Math.max(0, expected(was.cp) - (1 - expected(now.cp)))) }); setProblem(false) }
      })().catch(() => { if (alive) setProblem(true) })
    }, 200)
    return () => { alive = false; clearTimeout(timer) }
  }, [from, line, fen])
  const ready = found?.fen === fen ? found : null
  const cp = ready ? ready.now.cp * (fen.split(' ')[1] === 'w' ? 1 : -1) : 0
  return <>
    <div className="verdict">{ready && <Badge label={ready.label} />}<span><b>{ready ? `${extra.at(-1)}: ${labels[ready.label][0].toLowerCase()}` : extra.at(-1)}</b><p>{problem ? 'Stockfish did not start.' : ready ? 'You are trying a line that was not played.' : 'Stockfish is looking at your move…'}</p></span>{ready && <ScorePill cp={cp} />}</div>
    <div className="best-line"><small>Your line</small><LineMoves on={fen} from={from} line={extra} onPeek={onPeek} onPlay={onExtra} /></div>
    {ready && ready.now.pv.length > 0 && <div className="best-line"><small>Best reply</small><LineMoves on={fen} from={fen} line={sans(fen, ready.now.pv)} onPeek={onPeek} onPlay={(next) => onExtra([...extra, ...next])} /></div>}
    <div className="move-toolbar"><button type="button" className="primary" onClick={onBack}>Back to the game</button></div>
  </>
}

const depths = [[13, '13 (fastest)'], [16, '16 (recommended)'], [18, '18 (slow)'], [likeLichess, 'Like Lichess (1 million positions per move)']] as const
const depthKey = 'linija:review-depth'
const readDepth = () => { try { return depths.find(([d]) => String(d) === localStorage.getItem(depthKey))?.[0] ?? 16 } catch { return 16 } }

type Props = { report: GameReport; ply: number; extra: string[]; fen: string; onPeek: (peek: Peek | null) => void; onLine: (ply: number, extra: string[]) => void; onPly: (ply: number) => void; onReady: () => void; onRetry: (puzzle: Puzzle) => void; onClose: () => void }

export default function GameReview({ report, ply, extra, fen, onPeek, onLine, onPly, onReady, onRetry, onClose }: Props) {
  const [data, setData] = useState(() => ready.get(report.id))
  const [status, setStatus] = useState('')
  const [depth, setDepth] = useState<number>(() => data?.depth ?? readDepth())
  // Svaki početak i prekid analize mijenja broj, pa stara analiza zna da mora stati.
  const run = useRef(0)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const mine = ++run.current
    const stopped = () => run.current !== mine
    if (ready.get(report.id)?.depth !== depth) {
      build(report, depth, (done, total) => { if (!stopped()) setStatus(`Stockfish is reviewing the game: ${Math.round((100 * done) / total)}%`) }, stopped)
        .then((found) => { if (found && !stopped()) { setData(found); setStatus(''); onReady() } }, () => { if (!stopped()) setStatus('Stockfish did not start.') })
    }
    return () => { run.current = mine + 1 }
  }, [report, depth]) // eslint-disable-line react-hooks/exhaustive-deps
  function changeDepth(next: number) {
    setDepth(next); setData(undefined); setStatus('')
    try { localStorage.setItem(depthKey, String(next)) } catch { /* vrijedi do osvježavanja */ }
  }
  async function goDeeper(from: Reviewed) {
    const mine = run.current
    const stopped = () => run.current !== mine
    try {
      const found = await deepen(report, from, (done, total) => { if (!stopped()) setStatus(`Deeper analysis: ${Math.round((100 * done) / total)}%`) }, stopped)
      if (found && !stopped()) { setData(found); setStatus('') }
    } catch { if (!stopped()) setStatus('The deeper analysis stopped. Try again.') }
  }
  // Lista se samo popis poteza, a ne cijela ploha, da objašnjenje ostane vidljivo.
  useEffect(() => {
    const [box, now] = [list.current, list.current?.querySelector<HTMLElement>('[aria-current]')]
    if (box) box.scrollTop = now ? now.offsetTop - box.offsetTop - box.clientHeight / 2 : 0
  }, [ply])

  const [white, black] = report.title.replace(/ (1-0|0-1|1\/2-1\/2|\*)?$/, '').split(' – ')
  const picker = <label>Depth <select value={depth} onChange={(e) => changeDepth(Number(e.target.value))}>{depths.map(([d, name]) => <option key={d} value={d}>{name}</option>)}</select></label>
  if (!data) return <section className="variation-panel" aria-label="Game review"><p>{report.title}</p><p role="status">{status || 'Preparing the review…'}</p><div className="move-toolbar"><button type="button" onClick={onClose}>Back to games</button>{picker}</div></section>

  const { rows, fens, looks, deep } = data
  const row = rows[ply - 1]
  const mine = !report.foreign && ply > 0 && (ply % 2 === 1) === (report.color === 'w')
  const bestSan = row?.best ? new Chess(fens[ply - 1]).move({ from: row.best.slice(0, 2), to: row.best.slice(2, 4), promotion: row.best[4] }).san : ''
  const weak = row && weakLabels.includes(row.label)
  const kind = weak && row.label !== 'inaccuracy' ? classify(fens[ply - 1], fens[ply], looks[ply - 1], looks[ply]) : 'other'
  const percent = (n: number) => `${Math.round(n * 100)}%`
  const why = !row ? '' : row.label === 'book' ? 'A move from a known opening.'
    : weak ? `${bestSan} is better${idea(fens[ply - 1], bestSan) && ` (${idea(fens[ply - 1], bestSan)})`}. The expected score fell from ${percent(row.before)} to ${percent(row.after)}.${kind !== 'other' ? ` ${kindNames[kind][0]}.` : ''}`
    : [idea(fens[ply - 1], row.san) && `It ${idea(fens[ply - 1], row.san)}.`, bestSan && bestSan !== row.san && `Stockfish’s first choice is ${bestSan}.`, row.label === 'great' && 'It was the move that decided the outcome here: everything else was clearly weaker.', row.label === 'brilliant' && `A sound sacrifice: the opponent can take the piece, ${row.after >= 0.7 ? 'and the sacrifice still wins.' : 'and the position still holds.'}${report.elo?.[(ply + 1) % 2] ? ` Hard to find for a player rated ${report.elo[(ply + 1) % 2]}.` : ''}`].filter(Boolean).join(' ')
  const sides = [summary(rows, 'w'), summary(rows, 'b')]
  const accuracy = deep ? [summary(deep, 'w').accuracy, summary(deep, 'b').accuracy] : lichessAccuracy(report.evals ?? looks.map((look, i) => (i % 2 ? -look.cp : look.cp)))
  const points = [0.5, ...rows.map((r) => r.white)]
  const x = (i: number) => (100 * i) / (points.length - 1 || 1)
  const cp = looks[ply].cp * (fens[ply].split(' ')[1] === 'w' ? 1 : -1)
  const article = row && (['best', 'great'].includes(row.label) ? row.label === 'best' ? 'is the best move' : 'is a great move' : row.label === 'book' ? 'is a book move' : ['excellent', 'inaccuracy'].includes(row.label) ? `is ${row.label === 'excellent' ? 'excellent' : 'an inaccuracy'}` : ['brilliant', 'good'].includes(row.label) ? `is ${row.label}` : `is a ${row.label}`)
  const bestLine = weak || (bestSan && bestSan !== row?.san) ? sans(fens[ply - 1], looks[ply - 1].pv) : []

  return (
    <section className="variation-panel review" aria-label="Game review">
      {extra.length > 0 ? <Tried key={ply} from={fens[ply]} extra={extra} fen={fen} onPeek={onPeek} onExtra={(line) => onLine(ply, line)} onBack={() => onPly(ply)} />
        : row ? <div className="verdict" key={ply}><Badge label={row.label} /><span><b>{row.san} {article}</b>{why && <p>{why}</p>}</span><ScorePill cp={cp} /></div>
        : <div className="players">{[white, black].map((name, i) => <div key={i}><span><i className={`turn ${i ? 'b' : 'w'}`} aria-hidden="true" />{name}</span><b>{deep ? accuracy[i].toFixed(1) : `${Math.round(accuracy[i])}%`}</b><small>{deep ? 'Accuracy, Chess.com style' : report.evals ? 'Accuracy from Lichess' : 'Accuracy, Lichess style'}</small></div>)}</div>}
      {bestLine.length > 0 && !extra.length && <div className="best-line"><small>Best line</small><LineMoves on={fen} from={fens[ply - 1]} line={bestLine} onPeek={onPeek} onPlay={(line) => onLine(ply - 1, line)} /></div>}
      <div className="move-toolbar">
        {ply === 0 && <button type="button" className="primary" onClick={() => onPly(1)}>Start review</button>}
        {ply === 0 && !deep && <button type="button" disabled={status.endsWith('%')} onClick={() => void goDeeper(data)}>Deeper analysis</button>}
        {ply === 0 && picker}
        {mine && weak && row.best && <button type="button" className="primary" onClick={() => onRetry({ fen: fens[ply - 1], best: row.best, played: row.san, game: report.id, why: `From ${report.title}: find a better move.` })}>Try again</button>}
      </div>
      {ply === 0 && <p className="saved" role="status">{status || (deep ? 'Our estimate of Chess.com’s accuracy, after a second look at every move. Chess.com does not publish its formula, so its number can differ.' : `${report.evals ? 'Lichess has already analysed this game, so accuracy uses its evaluations. Move labels are ours.' : 'Accuracy uses the Lichess formula. Greater depth gets closer to Lichess’s own number and takes longer.'} Deeper analysis looks at every move again and estimates accuracy the way Chess.com does.`)}</p>}
      <svg className="graph" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="Evaluation graph, White at the bottom" onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); onPly(Math.round(((e.clientX - b.left) / b.width) * rows.length)) }}>
        <path d={`M0 40${points.map((p, i) => `L${x(i)} ${40 - 40 * p}`).join('')}L100 40Z`} />
        <line x1="0" x2="100" y1="20" y2="20" /><line className="now" x1={x(ply)} x2={x(ply)} y1="0" y2="40" />
        {rows.map((r, i) => loud.includes(r.label) && r.label !== 'inaccuracy' && <path key={i} className="spot" d={`M${x(i + 1)} ${40 - 40 * r.white}h0`} style={{ stroke: labels[r.label][1] }} />)}
      </svg>
      {ply === 0 && <div className="tally">
        {(Object.keys(labels) as Label[]).map((l) => <div key={l} data-none={!sides.some((s) => s.counts[l]) || undefined}><span>{labels[l][0]}</span><b style={{ color: labels[l][1] }}>{sides[0].counts[l] ?? 0}</b><Badge label={l} /><b style={{ color: labels[l][1] }}>{sides[1].counts[l] ?? 0}</b></div>)}
      </div>}
      <div className="moves" ref={list}>{rows.map((r, i) => <Fragment key={i}>{i % 2 === 0 && <small>{i / 2 + 1}.</small>}<button type="button" aria-current={ply === i + 1 ? 'step' : undefined} {...peekable(() => onPeek({ on: fen, from: fens[i], line: [r.san] }), () => onPeek(null))} onClick={() => onPly(i + 1)}>{r.san}{loud.includes(r.label) && <Badge label={r.label} />}</button></Fragment>)}</div>
      {ply > 0 && <button type="button" className="quiet" onClick={() => onPly(0)}>Show the summary</button>}
      {!extra.length && <p className="saved">Play any move on the board to see what would have happened. The game itself does not change.</p>}
      <p className="saved">Labels follow the rules Chess.com has published. Their exact limits depend on rating and are not public, so results can differ. Brilliant is our own estimate: the higher the player’s rating, the harder the sacrifice must be.</p>
      <button type="button" className="quiet" onClick={onClose}>Back to games</button>
    </section>
  )
}
