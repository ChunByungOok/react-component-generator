// PreToolUse(Bash) 훅: git commit 직전에 전체 테스트를 실행하고, 실패하면 exit 2로 커밋을 차단한다.
import { isGitCommitCommand } from './commit-guard'

const input = JSON.parse(await Bun.stdin.text())
const command: string = input?.tool_input?.command ?? ''

if (!isGitCommitCommand(command)) process.exit(0)

const result = Bun.spawnSync(['bun', 'run', 'test'], {
  cwd: input.cwd ?? process.cwd(),
  stdout: 'pipe',
  stderr: 'pipe',
})

if (result.exitCode !== 0) {
  const output = `${result.stdout.toString()}\n${result.stderr.toString()}`.slice(-3000)
  console.error(`커밋 차단: 테스트가 실패했습니다. 테스트를 고친 뒤 다시 커밋하세요.\n\n${output}`)
  process.exit(2)
}
