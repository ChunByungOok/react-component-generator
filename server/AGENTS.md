# server/AGENTS.md

## Module Context

Bun으로 실행되는 API 프록시(`bun --watch run server/index.ts`). Vite dev 서버가 `/api`를 3002 포트로 프록시한다. 엔드포인트는 `GET /api/config`, `POST /api/generate` 두 개뿐이다.

## Tech Stack and Constraints

- 외부 SDK 없이 `fetch`로 직접 호출한다 (`server/index.ts:69`, `:101`). SDK를 추가하지 않는다.
- 응답 CORS 헤더는 모든 응답에 `CORS_HEADERS`를 붙인다 (`server/index.ts:51-55`). 새 응답을 만들 때도 `{ headers: CORS_HEADERS }`를 빠뜨리지 않는다. 와일드카드 Origin은 로컬 개발 전제이므로 배포 시에는 좁혀야 한다.
- Google 모델 우선순위는 `GOOGLE_MODELS` 배열 순서다 (`server/index.ts:5`). 앞 모델 실패 시 다음 모델로 넘어가며 마지막 에러만 던진다 (`server/fallback.ts:11-19`).

## Implementation Patterns

- 모델 응답 후처리는 `stripCodeFences` -> `ensureRenderCall` 순서다 (`server/index.ts:188`). 순서를 바꾸면 코드펜스 안의 `render` 검사가 달라진다.
- 응답 후처리처럼 부수효과 없는 로직은 `server/generator.ts` 스타일의 순수 함수로 만들고 같은 폴더에 `*.test.ts`를 둔다.

## Testing Strategy

- 실행: `bun run test` (루트에서). `server/**/*.test.ts`가 포함된다 (`vite.config.ts:20`).
- 테스트 대상은 `generator.ts`, `fallback.ts`뿐이다. `index.ts`는 임포트하는 순간 포트를 열기 때문에 테스트에서 임포트하지 않는다.

## Local Golden Rules

- Do: 에러 메시지에는 상태 코드만 넣는다. Don't: 요청 URL을 넣는다 (`server/index.ts:99`의 URL에 API 키가 있다).
- Do: `SYSTEM_PROMPT`를 바꾸면 `generator.ts`의 후처리 가정(`render(` 호출, 코드펜스)과 비교한다. Don't: 프롬프트가 이미 요구한다는 이유로 후처리를 삭제한다.
- Do: Anthropic 모델 ID(`server/index.ts:77`)와 Google 모델 목록을 상단 상수 또는 한 곳에서 관리한다. Don't: 요청 본문 안에 새 모델명을 흩뿌린다.
- Do: 500 응답으로 올라가는 `err.message`는 사용자에게 그대로 보인다. 내부 정보를 담지 않는다.
