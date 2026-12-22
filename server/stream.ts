import { PublicError } from './errors';

// 스트리밍 응답 처리용 순수 함수들. 부수효과가 없어 단위 테스트가 가능하다.

/**
 * SSE 텍스트 버퍼에서 완결된 `data:` 줄의 페이로드를 꺼낸다.
 * 줄바꿈으로 끝나지 않은 마지막 조각은 다음 청크와 이어 붙이도록 rest로 돌려준다.
 */
export function splitSseData(buffer: string): { data: string[]; rest: string } {
  const lines = buffer.split('\n');
  const rest = lines.pop() ?? '';
  const data: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.replace(/\r$/, '');
    if (line.startsWith('data:')) {
      data.push(line.slice(5).trim());
    }
  }

  return { data, rest };
}

/** Anthropic 스트림 이벤트(JSON)에서 텍스트 조각을 꺼낸다. */
export function extractAnthropicDelta(json: string): string {
  const event = JSON.parse(json) as {
    type?: string;
    delta?: { type?: string; text?: string };
  };

  if (event.type === 'error') {
    // 업스트림 에러 본문은 싣지 않고 고정 문구만 던진다.
    throw new PublicError('Claude API error: stream');
  }

  if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
    return event.delta.text ?? '';
  }
  return '';
}

/** Gemini 스트림 청크(JSON)에서 텍스트 조각을 꺼낸다. MAX_TOKENS면 잘림 에러를 던진다. */
export function extractGoogleDelta(json: string): string {
  const chunk = JSON.parse(json) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
      finishReason?: string;
    }>;
  };

  const candidate = chunk.candidates?.[0];
  if (candidate?.finishReason === 'MAX_TOKENS') {
    throw new PublicError('생성된 코드가 너무 길어 잘렸습니다. 더 간단한 컴포넌트를 요청해주세요.');
  }

  return candidate?.content?.parts?.map((part) => part.text ?? '').join('') ?? '';
}

const GENERIC_ERROR = '서버에서 요청을 처리하지 못했습니다.';

/**
 * 에러를 사용자 문구와 HTTP 상태로 분류한다. 503/429는 메시지의 상태 코드 문자열에 결합되어 있다.
 * PublicError가 아닌 에러의 메시지는 URL(API 키 포함)이 섞일 수 있어 응답에 싣지 않고 고정 문구로 바꾼다.
 */
export function classifyError(err: unknown): { status: number; error: string } {
  if (!(err instanceof PublicError)) {
    return { status: 500, error: GENERIC_ERROR };
  }

  // 상태 코드 문자열 검사는 우리가 만든 PublicError에만 적용한다. 일반 에러 메시지의 우연한 숫자와 섞이지 않게 한다.
  const message = err.message;
  if (message.includes('503')) {
    return { status: 503, error: 'API 서버가 일시적으로 과부하 상태입니다. 잠시 후 다시 시도해주세요.' };
  }
  if (message.includes('429')) {
    return { status: 429, error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' };
  }
  return { status: 500, error: message };
}

/** 업스트림 SSE 응답을 읽어 extract가 꺼낸 텍스트 조각을 차례로 내보낸다. */
export async function* readSseText(
  response: Response,
  extract: (json: string) => string
): AsyncGenerator<string> {
  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const extractAll = (payloads: string[]): string[] => {
    const texts: string[] = [];
    for (const json of payloads) {
      if (json === '[DONE]') continue;
      let text: string;
      try {
        text = extract(json);
      } catch (err) {
        // extract가 일부러 던진 에러(잘림 등)는 그대로 올리고, 파싱 실패만 고정 문구로 바꾼다.
        if (err instanceof SyntaxError) throw new PublicError('응답 형식을 해석하지 못했습니다.');
        throw err;
      }
      if (text) texts.push(text);
    }
    return texts;
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const parsed = splitSseData(buffer + decoder.decode(value, { stream: true }));
    buffer = parsed.rest;
    yield* extractAll(parsed.data);
  }

  // 마지막 줄이 개행 없이 끝난 경우를 위해 남은 버퍼를 한 번 더 처리한다.
  yield* extractAll(splitSseData(buffer + decoder.decode() + '\n').data);
}
