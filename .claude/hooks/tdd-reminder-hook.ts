// PreToolUse(Edit|Write|MultiEdit) 훅: .ts/.tsx 변경 직전에 TDD 규칙 확인 프롬프트를 에이전트에게 주입한다.
import { buildReminder, shouldRemind } from './tdd-reminder'

const input = JSON.parse(await Bun.stdin.text())
const filePath: string = input?.tool_input?.file_path ?? ''

if (!shouldRemind(filePath)) process.exit(0)

console.log(
  JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      additionalContext: buildReminder(filePath),
    },
  }),
)
