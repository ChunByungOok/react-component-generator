export function shouldRemind(filePath: string): boolean {
  return /\.tsx?$/.test(filePath)
}

export function buildReminder(filePath: string): string {
  return [
    `[TDD 리마인더] ${filePath} 파일을 생성/수정하려 합니다.`,
    '진행 전에 .claude/rules/tdd.md 규칙을 지키고 있는지 스스로 확인하세요.',
    '- 이 변경이 TDD 적용 대상(로직, API, 유틸, 버그 수정)이면 실패하는 테스트를 먼저 작성하고 실행해 RED를 확인했는가?',
    '- 테스트 전에 프로덕션 코드를 먼저 썼다면 그 코드를 삭제하고 RED부터 다시 시작해야 한다.',
    '- GREEN은 테스트를 통과시킬 최소 코드만, 이후 REFACTOR는 green을 유지하며 진행하는가?',
    '- 타입 정의, 설정, 순수 UI(스타일/마크업)라면 TDD 면제 대상인지 판단 근거가 분명한가?',
  ].join('\n')
}
