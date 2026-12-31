import assert from 'node:assert/strict'
import test from 'node:test'
import { applyGames, chessComAccuracy, downloadGames, habits, importGames, reviewGames } from '../src/games.ts'

const book = (variations, side) => [{ name: 'Glavni', side, repertoire: { history: [], variations } }]
const rep = { w: book({ e4: { e5: { Nf3: {} } } }, 'w'), b: book({ e4: { c5: {} } }, 'b') }
const game = (white, black, moves) => `[Event "x"]\n[White "${white}"]\n[Black "${black}"]\n\n${moves} *\n`

test('reports own deviation, opponent gap and end of preparation', () => {
  const pgn = [game('Ja', 'a', '1. e4 e5 2. Bc4'), game('b', 'ja', '1. d4 d5'), game('ja', 'c', '1. e4 e5 2. Nf3 Nc6')].join('\n')
  assert.deepEqual(reviewGames(pgn, 'ja', rep).map((r) => [r.kind, r.played]), [['you', 'Bc4'], ['gap', 'd4'], ['end', 'Nc6']])
})

test('downloads the last two Chess.com months and explains failures', async () => {
  const base = 'https://api.chess.com/pub/player/ja/games'
  const pages = {
    [`${base}/archives`]: JSON.stringify({ archives: ['10', '11', '12'].map((m) => `${base}/2026/${m}`) }),
    [`${base}/2026/11/pgn`]: game('ja', 'a', '1. e4 e5'),
    [`${base}/2026/12/pgn`]: game('b', 'ja', '1. d4 d5'),
  }
  const load = async (url) => new Response(pages[url] ?? '', { status: url in pages ? 200 : 404 })
  assert.deepEqual(reviewGames(await downloadGames('Chess.com', ' Ja ', load), 'ja', rep).map((r) => r.color), ['b', 'w'])
  await assert.rejects(downloadGames('Lichess', 'nitko', load), /no user with that name/)
  await assert.rejects(downloadGames('Lichess', 'ja', async () => { throw new TypeError('x') }), /is not reachable/)
})

test('picks the repertoire that follows the game longest and counts repeated deviations', () => {
  const books = { ...rep, w: [...rep.w, ...book({ d4: { d5: { c4: {} } } }, 'w')] }
  const reports = reviewGames([game('ja', 'a', '1. d4 d5 2. Nf3'), game('ja', 'b', '1. d4 d5 2. Nf3 Nf6'), game('ja', 'c', '1. e4 c5')].join('\n'), 'ja', books)
  assert.deepEqual(reports.map((r) => [r.book, r.kind]), [[1, 'you'], [1, 'you'], [0, 'gap']])
  assert.deepEqual(habits(reports, 'you').map((h) => [h.report.played, h.count]), [['Nf3', 2]])
})

test('hits from new games count as reviews once, and only when due', () => {
  const reports = reviewGames([game('ja', 'a', '1. e4 e5 2. Nf3 Nc6'), game('ja', 'b', '1. e4 e5 2. Bc4')].join('\n'), 'ja', rep)
  const first = applyGames({}, reports, rep, [], 1000)
  assert.equal(first.hits, 2)
  assert.deepEqual(Object.keys(first.cards), ['w  > e4', 'w e4 e5 > Nf3'])
  assert.equal(applyGames(first.cards, reports, rep, first.seen, 1e15).hits, 0)
  assert.equal(applyGames(first.cards, reports, rep, [], 1000).hits, 0)
})

test('imports any game for review, own or foreign, from PGN, moves or a Lichess link', async () => {
  const mine = (name) => name.toLowerCase() === 'ja'
  const [foreign, own] = await importGames([game('a', 'b', '1. e4 {hi} e5 (1... c5) 2. Nf3'), game('c', 'Ja', '1. d4 d5')].join('\n'), mine)
  assert.deepEqual([foreign.foreign, foreign.color, foreign.moves, foreign.title], [true, 'w', ['e4', 'e5', 'Nf3'], 'a – b *'])
  assert.deepEqual([own.foreign, own.color], [undefined, 'b'])
  assert.equal((await importGames('\ufeff1. e4 e5 2. Nf3 ½-½', mine))[0].title, 'White – Black 1/2-1/2')
  const load = async (url) => new Response(url === 'https://lichess.org/game/export/q7ZvsdUF' ? game('a', 'b', '1. e4') : '', { status: url.endsWith('q7ZvsdUF') ? 200 : 404 })
  assert.deepEqual((await importGames('https://lichess.org/q7ZvsdUF/black#12', mine, load))[0].moves, ['e4'])
  assert.deepEqual((await importGames('lichess.org/q7ZvsdUFabcd', mine, load))[0].moves, ['e4'])
  await assert.rejects(importGames('https://lichess.org/analysis', mine, load), /no game at that link/)
  await assert.rejects(importGames('https://www.chess.com/game/live/1', mine), /copy the PGN/)
  await assert.rejects(importGames('hello', mine), /No game was found/)
  await assert.rejects(importGames('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4 *', mine), /normal starting position/)
})

test('Chess.com accuracy is read for the right game and is missing otherwise', async () => {
  const pgn = `[White "Ana"]\n[Black "Ja"]\n[UTCDate "2026.12.28"]\n[Link "https://www.chess.com/analysis/game/live/191075942456/review?flip=true"]\n\n1. e4 e5 *`
  const [report] = await importGames(pgn, () => false)
  const asked = []
  const answer = (games) => async (url) => { asked.push(url); return new Response(JSON.stringify({ games })) }
  const url = 'https://www.chess.com/game/live/191075942456'
  assert.deepEqual(await chessComAccuracy(report, answer([{ url: 'https://www.chess.com/game/live/1' }, { url, accuracies: { white: 39.79, black: 36.89 } }])), [39.79, 36.89])
  assert.deepEqual(asked, ['https://api.chess.com/pub/player/ana/games/2026/12'])
  assert.equal(await chessComAccuracy(report, answer([{ url }])), undefined)
  // Partija preuzeta s Chess.coma ima poveznicu u `id`.
  assert.deepEqual(await chessComAccuracy({ ...report, link: undefined, id: url }, answer([{ url, accuracies: { white: 1, black: 2 } }])), [1, 2])
  // Noviji PGN ima UUID umjesto broja.
  const uuid = '23655b3a-04a0-11f2-b7f9-2465a601000f'
  assert.deepEqual(await chessComAccuracy({ ...report, link: `https://www.chess.com/game/live/${uuid}` }, answer([{ url: 'https://www.chess.com/game/live/601000' }, { url, uuid, accuracies: { white: 58.79, black: 90.76 } }])), [58.79, 90.76])
  // Za ostale partije nema zahtjeva.
  const none = async () => assert.fail('nepotreban zahtjev')
  assert.equal(await chessComAccuracy({ ...report, link: 'https://lichess.org/q7ZvsdUF' }, none), undefined)
  assert.equal(await chessComAccuracy({ ...report, day: '' }, none), undefined)
  await assert.rejects(chessComAccuracy(report, async () => { throw new TypeError('x') }), /not reachable/)
})
