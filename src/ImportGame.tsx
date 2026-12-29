import { useState } from 'react'
import { pastedFen, problem as wrongPosition } from './free.ts'
import { importGames, type GameReport } from './games.ts'
import { isMe, readMe } from './me.ts'

// Uvezene partije ostaju dok je stranica otvorena, i kad prijeđeš u drugu karticu.
let kept: GameReport[] = []

/** Pregled bilo koje partije. Ništa se ne sprema, pa tuđe partije ne diraju tvoju statistiku. */
export default function ImportGame({ onReview, onPosition }: { onReview: (report: GameReport) => void; onPosition: (fen: string) => void }) {
  const [list, setList] = useState(kept)
  const [open, setOpen] = useState(kept.length > 0)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [most, setMost] = useState(20)

  async function load(input: string) {
    setProblem('')
    const fen = pastedFen(input)
    if (fen) {
      const wrong = wrongPosition(fen)
      return wrong ? setProblem(wrong) : onPosition(fen)
    }
    setBusy(true)
    try {
      const me = readMe(localStorage)
      const found = await importGames(input, (name) => isMe(me, name))
      kept = [...found, ...kept.filter((old) => !found.some((g) => g.id === old.id))]
      setList(kept)
      if (found.length === 1) return onReview(found[0])
      setText('')
    } catch (error) { setProblem(error instanceof Error ? error.message : 'The game could not be opened.') }
    setBusy(false)
  }

  return (
    <section className="variation-panel" aria-label="Import a game">
      <div className="move-toolbar"><button type="button" className={open ? undefined : 'primary'} aria-expanded={open} onClick={() => setOpen(!open)}>Import game</button></div>
      {open && <>
        <textarea rows={4} aria-label="Game or position to import" placeholder="Paste a PGN, the moves, a FEN position or a Lichess game link" value={text} disabled={busy} onChange={(e) => setText(e.target.value)} />
        <div className="move-toolbar">
          <button type="button" className="primary" disabled={busy || !text.trim()} onClick={() => void load(text)}>{busy ? 'Opening…' : pastedFen(text) ? 'Analyse position' : 'Review game'}</button>
          <label className="file-button">Open a PGN file<input type="file" accept=".pgn,.txt" disabled={busy} onChange={async (e) => { const box = e.target; const file = await box.files?.[0]?.text(); box.value = ''; if (file !== undefined) void load(file) }} /></label>
        </div>
        {problem && <p role="alert">{problem}</p>}
        <p className="saved">Your own game or anyone else’s. Imported games are not added to your statistics. A FEN opens on the Board with the engine on.</p>
        {list.slice(0, most).map((r) => (
          <article className="game" key={r.id}>
            <span className="result">{/(1-0|0-1|1\/2-1\/2)$/.exec(r.title)?.[0].replaceAll('1/2', '½') ?? '–'}</span>
            <span className="san"><b>{r.title.replace(/ (1-0|0-1|1\/2-1\/2|\*)?$/, '')}</b><small>{Math.ceil(r.moves.length / 2)} moves{r.day && `, ${r.day.replaceAll('.', '-')}`}</small></span>
            <button type="button" onClick={() => onReview(r)}>Review</button>
          </article>
        ))}
        {list.length > most && <button type="button" onClick={() => setMost(most + 50)}>Show more games</button>}
      </>}
    </section>
  )
}
