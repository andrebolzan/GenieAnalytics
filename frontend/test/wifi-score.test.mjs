import test from 'node:test'
import assert from 'node:assert/strict'
import { frequency, scoreText, spectrum } from '../src/cpeDisplay.ts'

test('ficha distingue ausência, fator isolado e zero medido', () => {
  assert.equal(scoreText(), 'Indisponível')
  assert.equal(scoreText(null, 'unavailable'), 'Indisponível')
  assert.equal(scoreText(0, 'critical'), '0/100 · Crítico')
  assert.equal(scoreText(80), '80/100')
  assert.equal(scoreText(93, 'good'), '93/100 · Bom')
})

test('arcos centrados em MHz separam esquema de RSSI medido',()=>{
  const own=spectrum(42,80,null)
  assert.deepEqual(own[0],[5170,0])
  assert.deepEqual(own[20],[5210,1])
  assert.deepEqual(own[40],[5250,0])
  assert.deepEqual(spectrum(5,20,-55)[20],[2432,-55])
})

test('canais especiais e frequências inválidas não deslocam os arcos',()=>{
  assert.equal(frequency("14"),2484)
  assert.equal(frequency(149),5745)
  assert.equal(frequency(2412),null)
  assert.deepEqual(spectrum(0,20,null),[])
  assert.deepEqual(spectrum(149,20,-72)[20],[5745,-72])
})
