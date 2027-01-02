import { useState } from 'react'
import { login } from './account.ts'
import { ask } from './dialog.ts'
import type { Repertoire, RepertoireSide } from './repertoireStorage.ts'
import { importRepertoire, PrivateStudy } from './studies.ts'

type Props = { side: RepertoireSide; onSide: (side: RepertoireSide) => void; onAdd: (name: string, repertoire: Repertoire) => void; onCancel: () => void }

/** Uvoz iz Lichess studije ili PGN-a; uvijek kao zaseban repertoar, pa postojeći ostaju kakvi jesu. */
export default function ImportRepertoire({ side, onSide, onAdd, onCancel }: Props) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Error | null>(null)

  async function load(input: string, file?: string) {
    setBusy(true)
    setProblem(null)
    try {
      const { name, repertoire, failed } = await importRepertoire(input)
      if (failed) await ask(`${failed} ${failed === 1 ? 'chapter was' : 'chapters were'} not read completely, because of a set-up position or a move that is not legal. Everything else was imported.`, ['OK'])
      return onAdd(name === 'Imported repertoire' && file ? file.replace(/\.\w+$/, '').slice(0, 60) : name, repertoire)
    } catch (error) { setProblem(error instanceof Error ? error : new Error('The repertoire could not be imported.')) }
    setBusy(false)
  }

  return (
    <section className="variation-panel" aria-label="Import a repertoire">
      <div className="colors" role="group" aria-label="Colour">
        {(['w', 'b'] as const).map((color) => <button type="button" key={color} aria-pressed={side === color} onClick={() => onSide(color)}><span className={`turn ${color}`} aria-hidden="true" /><span><b>{color === 'w' ? 'White' : 'Black'}</b></span></button>)}
      </div>
      <textarea rows={5} aria-label="Repertoire to import" placeholder="Paste a Lichess study link or a PGN" value={text} disabled={busy} onChange={(e) => setText(e.target.value)} />
      <div className="move-toolbar">
        <button type="button" className="primary" disabled={busy || !text.trim()} onClick={() => void load(text)}>{busy ? 'Importing…' : `Import for ${side === 'w' ? 'White' : 'Black'}`}</button>
        <label className="file-button">Open a PGN file<input type="file" accept=".pgn,.txt" disabled={busy} onChange={async (e) => { const box = e.target; const file = box.files?.[0]; const content = await file?.text(); box.value = ''; if (file && content !== undefined) void load(content, file.name) }} /></label>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
      {problem && <p role="alert">{problem.message}</p>}
      {problem instanceof PrivateStudy && <>
        <p>If it is yours, let Chesserie read your private studies, then paste the link again. You can also export its PGN on Lichess and open it here.</p>
        <div className="move-toolbar"><button type="button" onClick={() => void login('study:read')}>Allow on Lichess</button></div>
      </>}
      <p className="saved">All chapters, side lines, notes and move marks are imported as a new repertoire. Your other repertoires stay as they are. From Chess.com and other sites, export a PGN and open it here.</p>
    </section>
  )
}
