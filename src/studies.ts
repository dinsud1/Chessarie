import { readToken } from './account.ts'
import { importPgn } from './pgn.ts'
import type { Repertoire } from './repertoireStorage.ts'
import { countMoves } from './variations.ts'

/** Studija je privatna, pa je Lichess daje samo uz posebno dopuštenje korisnika. */
export class PrivateStudy extends Error {}

/** PGN cijele studije, i kad poveznica vodi na jedno poglavlje. Prvo bez prijave, jer običan token ne vrijedi za studije. */
async function studyPgn(id: string, token: string, load: typeof fetch) {
  const ask = (headers: Record<string, string>) => load(`https://lichess.org/api/study/${id}.pgn`, { headers }).catch(() => { throw new Error('Lichess is not reachable. Check your internet connection.') })
  const denied = (r: Response) => r.status === 401 || r.status === 403
  let reply = await ask({})
  if (denied(reply) && token) reply = await ask({ Authorization: `Bearer ${token}` })
  if (denied(reply)) throw new PrivateStudy('This study is private, or its owner has turned off sharing.')
  if (!reply.ok) throw new Error(reply.status === 404 ? 'Lichess: there is no study at that link.' : reply.status === 429 ? 'Lichess: too many requests, wait a minute.' : `Lichess: error ${reply.status}.`)
  return reply.text()
}

/** Repertoar iz poveznice na Lichess studiju ili iz PGN-a. `failed` je broj poglavlja koja nisu pročitana do kraja. */
export async function importRepertoire(input: string, token = readToken(), load: typeof fetch = fetch): Promise<{ name: string; repertoire: Repertoire; failed: number }> {
  let pgn = input.trim()
  const study = /^(?:https?:\/\/)?(?:www\.)?lichess\.org\/study\/(?:embed\/)?(\w{8})(?:[/?#.]|$)/.exec(pgn)
  if (study) pgn = await studyPgn(study[1], token, load)
  else if (/^(https?:\/\/|www\.|lichess\.org|chess\.com)\S*$/i.test(pgn)) throw new Error('Only links to a Lichess study can be opened. From other sites, export a PGN and open it here.')
  const { repertoire, failed } = importPgn({ history: [], variations: {} }, pgn)
  if (!countMoves(repertoire.variations)) throw new Error(/^\[FEN /m.test(pgn) ? 'These chapters start from a set-up position. Only lines from the normal starting position can be imported.' : 'No moves were found here. Paste a Lichess study link or a PGN.')
  return { name: /^\[StudyName "(.*)"\]/m.exec(pgn)?.[1].replace(/\\(["\\])/g, '$1').trim().slice(0, 60) || 'Imported repertoire', repertoire, failed }
}
