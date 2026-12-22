import { validatePrompt } from '../src/utils/validatePrompt';

export type Provider = 'anthropic' | 'google';

export type RequestValidation =
  | { ok: true; value: { prompt: string; apiKey?: string; provider: Provider } }
  | { ok: false; error: string };

const PROVIDERS: readonly string[] = ['anthropic', 'google'];
const API_KEY_PATTERN = /^[\w.-]{1,256}$/;

/** /api/generate 요청 본문을 검증한다. 프롬프트 길이 기준은 클라이언트와 같은 validatePrompt를 쓴다. */
export function validateRequest(body: unknown): RequestValidation {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: '요청 본문이 올바른 JSON 객체가 아닙니다.' };
  }

  const { prompt, apiKey, provider = 'anthropic' } = body as Record<string, unknown>;

  if (prompt === undefined) return { ok: false, error: '프롬프트를 입력해주세요.' };
  if (typeof prompt !== 'string') return { ok: false, error: '프롬프트는 문자열이어야 합니다.' };

  const trimmed = prompt.trim();
  if (!trimmed) return { ok: false, error: '프롬프트를 입력해주세요.' };

  const promptCheck = validatePrompt(trimmed);
  if (!promptCheck.valid) return { ok: false, error: promptCheck.error ?? '프롬프트가 올바르지 않습니다.' };

  if (typeof provider !== 'string' || !PROVIDERS.includes(provider)) {
    return { ok: false, error: '지원하지 않는 provider입니다.' };
  }

  if (apiKey !== undefined && typeof apiKey !== 'string') {
    return { ok: false, error: 'apiKey는 문자열이어야 합니다.' };
  }
  // 키는 Google URL 쿼리와 Anthropic 헤더에 그대로 들어가므로 허용 문자를 제한해 주입을 막는다.
  if (apiKey && !API_KEY_PATTERN.test(apiKey)) {
    return { ok: false, error: 'apiKey 형식이 올바르지 않습니다.' };
  }

  // 빈 문자열은 없는 것으로 보고 서버 환경변수 키로 대체되게 한다.
  return { ok: true, value: { prompt: trimmed, apiKey: apiKey || undefined, provider: provider as Provider } };
}
