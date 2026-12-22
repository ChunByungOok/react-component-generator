# AGENTS.md

## Operational Commands

패키지 매니저는 bun 고정이다 (`bun.lock`). npm/yarn/pnpm으로 설치하지 않는다.

- 개발 서버(API 3002 + Vite 동시): `bun run dev`
- 테스트: `bun run test` (감시 모드는 `bun run test:watch`)
- 린트: `bun run lint`
- 빌드(타입 체크 포함): `bun run build`

`bun test`를 직접 실행하지 않는다. 테스트는 vitest + jsdom 설정(`vite.config.ts:16-21`)에 의존하며, bun 자체 러너는 이 설정을 읽지 않아 React 테스트가 깨진다. 항상 `bun run test`를 쓴다.

작업을 끝내기 전에 `bun run lint`, `bun run test`, `bun run build`를 통과시킨다.

## Golden Rules

### Immutable

- API 키 값을 클라이언트 응답, 로그, 에러 메시지에 절대 싣지 않는다.
  - `/api/config`는 키 존재 여부(boolean)만 반환한다 (`server/index.ts:151-161`).
  - Google은 키를 URL 쿼리로 보낸다 (`server/index.ts:104`). 에러에 `url`이나 `response.url`을 넣으면 키가 유출된다. 에러는 상태 코드만 담는다 (`server/index.ts:92`, `:118`).
- `.env`는 커밋하지 않는다 (`.gitignore`). 키를 코드에 하드코딩하지 않는다.
- 서버 포트 3002는 Vite 프록시와 짝이다 (`server/index.ts:141`, `vite.config.ts:11`). 한쪽만 바꾸면 `/api` 호출이 전부 실패한다.
- 민감 파일은 읽거나 수정하거나 출력하지 않는다. 대상은 `.env`, `.env.*`, `*.env`, 이름에 `credential`/`secret`이 들어간 파일, `*.pem`, `*.key`, `id_rsa*`, `.npmrc`, `.netrc`, `.aws/`, `.ssh/`, `.claude/settings.local.json`이다.
  - `.claude/settings.json`의 `permissions.deny`가 Read/Edit/Bash/PowerShell 경로를 차단한다. 이 항목을 지우거나 완화하지 않는다.
  - 차단되면 우회하지 않는다. `cat`, `Get-Content`, `grep`, 환경변수 덤프(`printenv`, `Get-ChildItem Env:`), 다른 도구로 같은 내용을 읽는 것도 금지다. 값이 필요하면 사용자에게 직접 요청한다.
  - 키 설정 여부는 `/api/config`의 boolean으로만 확인한다. 새 환경변수가 필요하면 값 없이 변수 이름만 `README.md`에 적는다.

### 팀 고유 규칙

- Provider 처리는 비대칭이다. Google만 모델 폴백(`server/index.ts:126-132`)과 `MAX_TOKENS` 잘림 검사(`server/stream.ts`의 `extractGoogleDelta`)가 있고 Anthropic 경로에는 둘 다 없다. 스트리밍 전환 후 폴백은 스트림이 열리기 전(연결/상태 코드 단계)에만 적용되며, `MAX_TOKENS`는 스트림 도중에 발생하므로 다음 모델로 폴백하지 않고 에러로 끝난다. 한쪽 변경이 다른 쪽에도 필요한지 매번 확인하고, 일부러 맞추지 않은 부분을 임의로 통일하지 않는다.
- 이중 방어를 하나만 남기지 않는다. 시스템 프롬프트가 "코드펜스 금지"(`server/index.ts:19`), "끝에 `render(...)` 호출"(`:15`)을 요구하는데도 서버는 `finalizeCode`(`stripCodeFences` -> `ensureRenderCall`, 빈 응답이면 에러)로 다시 보정한다 (`server/generator.ts`, 호출은 `server/index.ts:209`). 모델이 규칙을 어기는 경우를 막는 장치이므로 프롬프트만 믿고 제거하지 않는다.
- 프롬프트 규칙과 미리보기 제약은 한 묶음이다. react-live `noInline` 모드는 `render()` 호출이 있어야 그린다 (`server/generator.ts:14-17`). 프롬프트의 "import 금지", "TypeScript 문법 금지"(`server/index.ts:14`, `:23`)를 완화하면 미리보기가 런타임 에러로 깨진다.
- 에러 분류는 메시지 문자열에 결합되어 있다. `PublicError`의 `message.includes('503')`/`'429'`로 사용자 문구를 고른다 (`server/stream.ts`의 `classifyError`). 업스트림 에러 메시지 형식(`... API error: ${status}`)을 바꾸면 분류가 조용히 무력화된다. 사용자에게 보여도 되는 메시지는 `PublicError`(`server/errors.ts`)로만 던진다. 그 외 에러(fetch 예외 등)는 URL(API 키 포함)이 섞일 수 있어 `classifyError`가 고정 문구로 바꾼다.
- `Provider` 타입이 두 곳에 따로 있다 (`server/request.ts:3`, `src/types/index.ts:1`). 프로바이더를 추가하면 양쪽과 `src/App.tsx`의 `PROVIDER_CONFIG`, `ENV_KEYS`를 함께 수정한다. 서버 기본값은 `anthropic`(`server/request.ts`의 `validateRequest`)이고 프런트 기본값은 `google`(`src/App.tsx:26`)이다.
- 테스트 경계: 부수효과 없는 순수 로직(`server/generator.ts`, `server/fallback.ts`, `server/stream.ts`, `server/request.ts`)만 테스트가 있다 (`server/generator.ts:3-4`). `server/index.ts`는 `Bun.serve`를 임포트 시점에 실행하므로 테스트하지 않는다. 새 서버 로직은 순수 모듈로 분리해 테스트를 함께 추가한다.

## 코드 평가 규칙

- 메인 에이전트가 코드를 생성하거나 수정하는 작업을 끝내면, 사용자에게 완료를 보고하기 전에 `evaluator` 서브 에이전트(`.claude/agents/evaluator.md`)를 호출한다.
- 호출 프롬프트에 변경한 파일 경로 목록과 작업 의도를 담는다. 평가자는 읽기 전용이며 변경 코드를 틀렸다고 가정하고 적대적으로 검토한다.
- 치명/높음 결함은 고친 뒤 다시 평가를 받는다. 지적을 반영하지 않을 때는 이유를 사용자에게 밝힌다. 평가 결과를 숨기거나 요약에서 빼지 않는다.
- 문서, 설정만 바꾼 작업처럼 코드가 없는 변경은 대상이 아니다.

## Project Context

프롬프트를 입력하면 AI가 React 컴포넌트를 생성하고 react-live로 즉시 미리보기하는 도구.

Tech Stack: React 19, TypeScript, Vite, Bun(API 서버), react-live, Vitest, Anthropic/Gemini API.

## Standards and References

- 사용자에게 보이는 문구와 주석은 한국어로 쓴다. 식별자는 영어.
- 커밋은 `/commit` 스킬을 따른다: `feat|fix|refactor|chore: 한국어 요약`. push, amend, force는 하지 않는다.
- 설치와 실행 방법은 `README.md`를 따른다.

## Context Map

- **[API 서버/프롬프트/프로바이더 수정](./server/AGENTS.md)** — `server/` 아래 코드를 고칠 때.
- **[UI/테마/스타일 수정](./src/AGENTS.md)** — `src/` 아래 컴포넌트와 CSS를 고칠 때.

## Maintenance Policy

이 문서의 규칙이 코드와 어긋나는 것을 발견하면 작업을 마친 뒤 수정안을 제안한다. 인용한 라인 번호는 코드가 바뀌면 낡으므로, 파일을 고쳤다면 해당 근거를 함께 갱신한다.
