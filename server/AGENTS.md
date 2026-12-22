# server/AGENTS.md

## Module Context

Bun으로 실행되는 API 프록시(`bun --watch run server/index.ts`). Vite dev 서버가 `/api`를 3002 포트로 프록시한다. 엔드포인트는 `GET /api/config`, `POST /api/generate` 두 개뿐이다. `/api/generate`는 NDJSON 스트림(`application/x-ndjson`)으로 `{type:'delta',text}` 조각을 흘리고 끝에 `{type:'done',code}` 또는 `{type:'error',error}` 한 줄을 보낸다. 스트림이 열리기 전의 실패(키 누락, 업스트림 비정상 상태)만 일반 JSON 에러(`{error}` + 상태 코드)다. 클라이언트(`src/hooks/useComponentGenerator.ts`)와 한 묶음이므로 프로토콜을 바꾸면 양쪽을 함께 고친다.

## Tech Stack and Constraints

- 외부 SDK 없이 `fetch`로 직접 호출한다 (`server/index.ts:74`, `:106`). SDK를 추가하지 않는다.
- 응답 CORS 헤더는 모든 응답에 `CORS_HEADERS`를 붙인다 (`server/index.ts:54-58`). 새 응답을 만들 때도 `{ headers: CORS_HEADERS }`를 빠뜨리지 않는다. 와일드카드 Origin은 로컬 개발 전제이므로 배포 시에는 좁혀야 한다.
- Google 모델 우선순위는 `GOOGLE_MODELS` 배열 순서다 (`server/index.ts:8`). 앞 모델 실패 시 다음 모델로 넘어가며 마지막 에러만 던진다 (`server/fallback.ts:11-19`). 스트리밍이라 폴백은 스트림이 열리기 전까지만 동작한다.

## Implementation Patterns

- 모델 응답 후처리는 `finalizeCode`(`stripCodeFences` -> `ensureRenderCall`) 한 곳에서 한다 (`server/index.ts:209`). 순서를 바꾸면 코드펜스 안의 `render` 검사가 달라진다. 빈 응답은 `done`이 아니라 `error` 이벤트가 된다.
- 요청 본문 검증은 `validateRequest`(`server/request.ts`) 한 곳에서 한다. `prompt` 길이는 클라이언트와 같은 `validatePrompt`를 쓰고, `provider`는 화이트리스트, `apiKey`는 허용 문자(`[\w.-]`, 256자 이하)만 통과시켜 Google URL 쿼리와 헤더 주입을 막고(`server/index.ts:104`는 `encodeURIComponent`도 쓴다), 잘못된 JSON은 400이다. 본문 크기는 `maxRequestBodySize`(64KB, `server/index.ts:143`)로 제한한다.
- 사용자에게 보여도 되는 에러 메시지는 `PublicError`(`server/errors.ts`)로만 던진다. `classifyError`는 그 외 에러의 메시지를 응답에 싣지 않고 고정 문구로 바꾼다. fetch 예외 메시지에 URL(API 키 포함)이 섞이는 경로를 막는 장치이므로 `err.message`를 그대로 응답에 넣는 코드를 추가하지 않는다.
- 클라이언트가 연결을 끊으면 `ReadableStream`의 `cancel()`이 업스트림 fetch를 abort하고, `closed` 플래그로 취소된 스트림에 enqueue/close하지 않는다. 이 장치를 빼지 않는다.
- 응답 후처리처럼 부수효과 없는 로직은 `server/generator.ts` 스타일의 순수 함수로 만들고 같은 폴더에 `*.test.ts`를 둔다.

## Testing Strategy

- 실행: `bun run test` (루트에서). `server/**/*.test.ts`가 포함된다 (`vite.config.ts:20`).
- 테스트 대상은 `generator.ts`, `fallback.ts`, `stream.ts`(SSE 파싱, 델타 추출, 에러 분류), `request.ts`(요청 검증)다. `index.ts`는 임포트하는 순간 포트를 열기 때문에 테스트에서 임포트하지 않는다.

## Local Golden Rules

- Do: 에러 메시지에는 상태 코드만 넣는다. Don't: 요청 URL을 넣는다 (`server/index.ts:104`의 URL에 API 키가 있다).
- Do: `SYSTEM_PROMPT`를 바꾸면 `generator.ts`의 후처리 가정(`render(` 호출, 코드펜스)과 비교한다. Don't: 프롬프트가 이미 요구한다는 이유로 후처리를 삭제한다.
- Do: Anthropic 모델 ID(`server/index.ts:82`)와 Google 모델 목록을 상단 상수 또는 한 곳에서 관리한다. Don't: 요청 본문 안에 새 모델명을 흩뿌린다.
- Do: `PublicError`의 메시지는 사용자에게 그대로 보인다. 내부 정보를 담지 않는다. Don't: 일반 `Error`의 메시지가 응답에 실리기를 기대한다(고정 문구로 바뀐다).
