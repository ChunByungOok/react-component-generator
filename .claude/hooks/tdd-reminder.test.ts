import { describe, expect, it } from 'vitest'
import { buildReminder, shouldRemind } from './tdd-reminder'

describe('shouldRemind', () => {
  it('.ts 파일이면 리마인드 대상이다', () => {
    expect(shouldRemind('server/generator.ts')).toBe(true)
  })
})

describe('shouldRemind tsx', () => {
  it('.tsx 파일이면 리마인드 대상이다', () => {
    expect(shouldRemind('src/App.tsx')).toBe(true)
  })
})

describe('buildReminder', () => {
  it('대상 파일 경로와 tdd.md 규칙 확인 요청을 담는다', () => {
    const message = buildReminder('server/generator.ts')
    expect(message).toContain('server/generator.ts')
    expect(message).toContain('tdd.md')
  })
})
