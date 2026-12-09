import { afterEach, describe, expect, it, vi } from 'vitest'
import { novoId } from '../../src/lib/uuid'

const FORMATO = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('novoId', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('gera um UUID v4', () => {
    expect(novoId()).toMatch(FORMATO)
  })

  it('funciona sem crypto.randomUUID (página http na rede local)', () => {
    const original = globalThis.crypto
    vi.stubGlobal('crypto', {
      getRandomValues: (a: Uint8Array) => original.getRandomValues(a),
    })
    const ids = new Set(Array.from({ length: 50 }, () => novoId()))
    for (const id of ids) expect(id).toMatch(FORMATO)
    expect(ids.size).toBe(50)
  })
})
