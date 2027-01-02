import assert from 'node:assert/strict'
import test from 'node:test'
import { exportPgn, importPgn } from '../src/pgn.ts'
import { addStarter } from '../src/library.ts'
import { parseWorkspace, serializeWorkspace } from '../src/repertoireStorage.ts'
import { importRepertoire, PrivateStudy } from '../src/studies.ts'

const empty = { history: [], variations: {} }

test('imports variations and comments, then exports the same tree', () => {
  const { repertoire, failed } = importPgn(empty, '[Event "x"]\n\n{uvod} 1.e4! e5 (1... c5 {Sicilijanka} 2. Nf3 (2. c3 d5) 2... d6) 2. Nf3 $1 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. 0-0 *\n')
  assert.equal(failed, 0)
  assert.deepEqual(Object.keys(repertoire.variations.e4), ['e5', 'c5'])
  assert.deepEqual(Object.keys(repertoire.variations.e4.c5), ['Nf3', 'c3'])
  assert.equal(repertoire.notes['e4 c5'], 'Sicilijanka')
  assert.deepEqual(importPgn(empty, exportPgn(repertoire)).repertoire, repertoire)
})

test('an illegal move is reported and earlier moves are kept', () => {
  const { repertoire, failed } = importPgn(empty, '1. d4 d5 2. Ke5')
  assert.equal(failed, 1)
  assert.deepEqual(repertoire.variations, { d4: { d5: {} } })
})

const study = `[Event "My rep: Main \\"line\\""]
[StudyName "My rep"]
[ChapterName "Main \\"line\\""]

{ Intro [%cal Gd2d4] } 1. e4 e5 (1... c5 2. Nf3) 2. Nf3 -- (2... Nc6 3. Bb5) 3. d4 exd4 *


[Event "My rep: Gambit"]
[StudyName "My rep"]
[ChapterName "Gambit"]

{ Second intro } 1. e4 e5 2. f4 $6 { Sharp } *


[Event "My rep: Endgame"]
[StudyName "My rep"]
[ChapterName "Endgame"]
[FEN "8/8/8/4k3/8/4K3/4P3/8 w - - 0 1"]

1. Kd3 *
`

test('study chapters name their lines, and one unreadable move loses only the rest of its variation', () => {
  const { repertoire, failed } = importPgn(empty, study.replaceAll('\n', '\r\n'))
  assert.equal(failed, 2)
  assert.deepEqual(repertoire.variations, { e4: { e5: { Nf3: { Nc6: { Bb5: {} } }, f4: {} }, c5: { Nf3: {} } } })
  assert.deepEqual(repertoire.chapters.map((c) => [c.name, c.path.join(' ')]), [['Main "line"', 'e4 c5 Nf3'], ['Main "line"', 'e4 e5 Nf3 Nc6 Bb5'], ['Gambit', 'e4 e5 f4']])
  assert.equal(repertoire.notes[''], 'Intro\nSecond intro')
  assert.deepEqual([repertoire.notes['e4 e5 f4'], repertoire.marks['e4 e5 f4']], ['Sharp', '?!'])
  const mine = { history: [], variations: { e4: { e5: {} } }, chapters: [{ name: 'Mine', path: ['e4', 'e5'] }] }
  assert.deepEqual(importPgn(mine, study).repertoire.chapters.map((c) => c.name), ['Mine', 'Main "line"'])
})

test('a repertoire comes from a study link or a PGN, and a private study asks for permission', async () => {
  const calls = []
  const site = (status) => async (url, { headers }) => { calls.push([url, headers.Authorization]); return new Response(study, { status: headers.Authorization ? 200 : status }) }
  const found = await importRepertoire('https://lichess.org/study/abcdEFGH/12345678', 'secret', site(200))
  assert.deepEqual([found.name, found.failed, calls], ['My rep', 2, [['https://lichess.org/api/study/abcdEFGH.pgn', undefined]]])
  assert.equal((await importRepertoire('lichess.org/study/abcdEFGH', 'secret', site(401))).name, 'My rep')
  await assert.rejects(importRepertoire('lichess.org/study/abcdEFGH', '', site(401)), PrivateStudy)
  await assert.rejects(importRepertoire('lichess.org/study/abcdEFGH', '', site(404)), /no study/)
  await assert.rejects(importRepertoire('https://www.chess.com/library/x', '', site(200)), /export a PGN/)
  await assert.rejects(importRepertoire('hello', '', site(200)), /No moves/)
  assert.equal((await importRepertoire('1. e4 e5', '', site(200))).name, 'Imported repertoire')
})

test('an imported repertoire is added next to the existing ones', () => {
  const ws = { activeSide: 'w', repertoires: { w: { history: [], variations: { d4: {} }, notes: { d4: 'mine' } }, b: empty } }
  const { variations, ...extra } = importPgn(empty, study).repertoire
  const next = addStarter(ws, 'w', 'My rep', variations, extra)
  assert.deepEqual(next.others, [{ name: 'Main repertoire', side: 'w', repertoire: ws.repertoires.w }])
  assert.equal(next.repertoires.w.chapters.length, 3)
  assert.deepEqual(parseWorkspace(serializeWorkspace(next)), next)
})
