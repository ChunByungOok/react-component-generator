import { describe, expect, it } from 'vitest'
import { isGitCommitCommand } from './commit-guard'

describe('isGitCommitCommand', () => {
  it('git commit 명령을 커밋으로 판별한다', () => {
    expect(isGitCommitCommand('git commit -m "feat: 추가"')).toBe(true)
  })

  it('git 전역 옵션이 앞에 있어도 커밋으로 판별한다', () => {
    expect(isGitCommitCommand('git -C . commit -m "x"')).toBe(true)
  })
})

describe('isGitCommitCommand 비커밋', () => {
  it('commit이 인자로만 등장하는 다른 git 명령은 커밋이 아니다', () => {
    expect(isGitCommitCommand('git --no-pager log commit')).toBe(false)
  })
})
