import test from 'node:test'
import assert from 'node:assert/strict'
import { scoreText } from '../src/cpeDisplay.ts'

test('ficha distingue ausência, fator isolado e zero medido', () => {
  assert.equal(scoreText(), 'Indisponível')
  assert.equal(scoreText(null, 'unavailable'), 'Indisponível')
  assert.equal(scoreText(0, 'critical'), '0/100 · Crítico')
  assert.equal(scoreText(80), '80/100')
  assert.equal(scoreText(93, 'good'), '93/100 · Bom')
})
