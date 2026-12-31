import { describe, expect, it } from 'vitest'
import { safeNext } from './redirect'

describe('safeNext', () => {
  it('keeps in-app paths', () => expect(safeNext('/join/abc')).toBe('/join/abc'))
  it('rejects external targets', () => {
    for (const bad of ['//evil.com', '/\\evil.com', 'https://evil.com', null]) expect(safeNext(bad)).toBe('/')
  })
})

it('rejects control characters and backslashes', () => {
  for (const bad of ['/\t/evil.com', '/\n/evil.com', '/a\\b']) expect(safeNext(bad)).toBe('/')
})
