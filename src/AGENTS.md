# src/AGENTS.md

## Module Context

React 19 프런트엔드. 상태는 `useComponentGenerator` 훅(`src/hooks/useComponentGenerator.ts`)에 모여 있고 `App.tsx`가 프로바이더/키 설정을 관리한다. 서버와는 `/api/*` fetch로만 통신한다.

## Tech Stack and Constraints

- 스타일은 전역 CSS 두 파일이다 (`src/index.css`, `src/App.css`). CSS 모듈, Tailwind, 스타일 라이브러리를 추가하지 않는다.
- 폰트는 로컬 패키지 `galmuri`를 `src/index.css:1`에서 임포트한다. CDN 링크로 바꾸지 않는다.
- 생성된 컴포넌트는 `react-live`가 `noInline`으로 실행한다 (`src/components/LivePreview.tsx`).

## Implementation Patterns

- 디자인 토큰은 `src/App.css`의 `:root` 변수다 (`--ink`, `--paper`, `--orange`, `--border`, `--shadow` 등, 1-17행 부근). 색을 새로 쓸 때는 변수를 재사용하고 헥스 값을 컴포넌트 규칙에 직접 쓰지 않는다.
- 창 UI는 `.window` + `.titlebar` + `.window-body` 조합이다. 새 패널도 같은 구조를 따른다. 모서리는 각지게(radius 0), 그림자는 `--shadow`로 통일한다.
- 한글 줄바꿈은 `body`의 `word-break: keep-all`로 처리한다 (`src/index.css:30`). 개별 요소에서 덮어쓰지 않는다.
- 모션은 `prefers-reduced-motion` 규칙으로 일괄 끈다 (`src/index.css:50`). 새 애니메이션도 이 규칙에 걸리도록 CSS `animation`/`transition`으로만 만든다.

## Testing Strategy

- 실행: `bun run test`. 컴포넌트 테스트는 `*.test.tsx`로 대상 옆에 둔다. `src/test/setup.ts`가 각 테스트 후 `cleanup()`을 호출한다.
- 스트리밍 중에는 `StreamingCard`(코드 탭, 실시간 코드)를 보여 주고, 완료되면 `streaming`이 비워지며 새 `ComponentCard`(기본 '미리보기' 탭)가 맨 앞에 추가된다. `useComponentGenerator`는 생성 중 재호출을 무시하고 언마운트 시 요청을 abort한다.
- 테스트 대상: `PromptInput`, `App`(상태 유지), `useComponentGenerator`, `useLocalStorage`, `utils/*`. 프롬프트 길이 제한(500자)은 `validatePrompt`가 단일 기준이므로 UI에서 숫자를 따로 쓰지 않는다. 버튼 이름(`컴포넌트 생성`, `생성 중...`)을 접근 가능한 이름으로 조회하므로 (`PromptInput.test.tsx`), 이 문구를 바꾸면 테스트도 함께 고친다.

## Local Golden Rules

- Do: `.preview-render` 배경은 밝은 흰색 계열로 유지한다 (`src/App.css:548`). 생성된 컴포넌트는 인라인 스타일로 밝은 배경을 가정해 만들어지므로, 어두운 테마색을 입히면 가독성이 깨진다.
- Do: API 키 입력값은 프로바이더를 바꿀 때 비운다 (`src/App.tsx:55-58`). 다른 프로바이더에 키가 전송되는 것을 막는 장치이므로 유지한다.
- Do: 키 존재 여부는 `/api/config`의 boolean(`src/App.tsx:40`)만 쓴다. Don't: 서버 키 값을 프런트로 가져오는 API를 추가한다.
- Don't: 생성 코드를 `dangerouslySetInnerHTML`이나 `eval`로 직접 실행한다. 실행은 `react-live`를 통해서만 한다.
- Do: localStorage 키는 `STORAGE_KEYS`(`src/utils/storage.ts`)의 `rcg:` 접두사 상수만 쓴다. 복원 시 형식이 어긋난 값은 버리고 기본값으로 되돌린다(`useLocalStorage`의 `parse`). Date가 들어간 상태는 복원 시 `new Date()`로 되살린다.
- Don't: API 키를 localStorage 외의 곳(쿠키, URL, 로그)에 복제하지 않는다. 생성된 컴포넌트는 같은 출처에서 실행되므로 localStorage의 키를 읽을 수 있다. 샌드박스(iframe) 없이 이 구조를 넓히지 않는다.
