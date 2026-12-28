import assert from 'node:assert/strict'
import test from 'node:test'
import { readTrials, savedCount } from '../src/trial.ts'

test('counts the saved start of a line and ignores damaged unsaved moves', () => {
  const root = { e4: { e5: { Nf3: {} } } }
  assert.deepEqual([['e4', 'e5', 'Nf3'], ['e4', 'c5'], ['d4'], []].map((p) => savedCount(root, p)), [3, 1, 0, 0])
  const read = (raw) => readTrials({ getItem: () => raw })
  assert.deepEqual(read('{"w A":["e4","c5"],"w B":["e5"],"b C":5,"b D":[]}'), { 'w A': ['e4', 'c5'] })
  assert.deepEqual([read(null), read('x'), read('null')], [{}, {}, {}])
})
