import { Chess } from 'chess.js'
import { hasPath, type Variations } from './variations.ts'

/** Odigrani, a još nespremljeni potezi: cijeli put od početka, po boji i nazivu repertoara. */
export type Trials = Record<string, string[]>
export const trialKey = 'linija:trial'

/** Čita samo puteve koji se stvarno mogu odigrati. */
export function readTrials(storage: Pick<Storage, 'getItem'>): Trials {
  try {
    return Object.fromEntries(Object.entries(JSON.parse(storage.getItem(trialKey) ?? '{}') as Trials).filter(([, path]) => {
      try { const game = new Chess(); for (const san of path) game.move(san); return path.length > 0 } catch { return false }
    }))
  } catch { return {} }
}

/** Koliko je prvih poteza puta već spremljeno. */
export function savedCount(root: Variations, path: string[]): number {
  let n = path.length
  while (!hasPath(root, path.slice(0, n))) n--
  return n
}
