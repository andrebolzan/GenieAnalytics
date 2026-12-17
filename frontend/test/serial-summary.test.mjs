import test from 'node:test'
import assert from 'node:assert/strict'
import { serialWarningText } from '../src/serialSummary.ts'

test('sem aviso durante a carga e em inventário vazio ou limpo', () => {
  assert.equal(serialWarningText(null), null)
  assert.equal(serialWarningText({ missing: 0, groups: 0, affected: 0 }), null)
})

test('aviso distingue ausência, grupos e CPEs afetadas', () => {
  assert.match(serialWarningText({ missing: 3, groups: 0, affected: 0 }), /sem SN válido: 3/)
  assert.match(serialWarningText({ missing: 0, groups: 1, affected: 2 }), /duplicados: 1 \(2 CPEs\)/)
  assert.match(serialWarningText({ missing: 0, groups: 2, affected: 5 }), /duplicados: 2 \(5 CPEs\)/)
})
