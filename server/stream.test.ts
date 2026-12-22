import { describe, it, expect } from 'vitest';
import {
  splitSseData,
  extractAnthropicDelta,
  extractGoogleDelta,
  classifyError,
  readSseText,
} from './stream';
import { PublicError } from './errors';

describe('splitSseData', () => {
  it('완결된 data 줄의 페이로드를 꺼낸다', () => {
    const { data, rest } = splitSseData('data: {"a":1}\n\ndata: {"b":2}\n\n');
    expect(data).toEqual(['{"a":1}', '{"b":2}']);
    expect(rest).toBe('');
  });

  it('줄바꿈으로 끝나지 않은 마지막 조각은 rest로 남긴다', () => {
    const { data, rest } = splitSseData('data: {"a":1}\n\ndata: {"b"');
    expect(data).toEqual(['{"a":1}']);
    expect(rest).toBe('data: {"b"');
  });

  it('CRLF 줄바꿈도 처리한다', () => {
    const { data } = splitSseData('data: {"a":1}\r\n\r\n');
    expect(data).toEqual(['{"a":1}']);
  });

  it('data가 아닌 줄(event:, 주석)은 무시한다', () => {
    const { data } = splitSseData('event: content_block_delta\ndata: {"a":1}\n\n: ping\n');
    expect(data).toEqual(['{"a":1}']);
  });
});

describe('extractAnthropicDelta', () => {
  it('content_block_delta의 text_delta 텍스트를 반환한다', () => {
    const json = JSON.stringify({
      type: 'content_block_delta',
      delta: { type: 'text_delta', text: 'const A' },
    });
    expect(extractAnthropicDelta(json)).toBe('const A');
  });

  it('텍스트가 아닌 이벤트는 빈 문자열을 반환한다', () => {
    expect(extractAnthropicDelta(JSON.stringify({ type: 'message_start' }))).toBe('');
  });

  it('error 이벤트는 상태 코드만 담은 에러를 던진다', () => {
    const json = JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'x' } });
    expect(() => extractAnthropicDelta(json)).toThrow('Claude API error: stream');
  });
});

describe('extractGoogleDelta', () => {
  it('candidates의 parts 텍스트를 이어 붙여 반환한다', () => {
    const json = JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'ab' }, { text: 'cd' }] } }],
    });
    expect(extractGoogleDelta(json)).toBe('abcd');
  });

  it('텍스트가 없으면 빈 문자열을 반환한다', () => {
    expect(extractGoogleDelta(JSON.stringify({ candidates: [{}] }))).toBe('');
  });

  it('finishReason이 MAX_TOKENS이면 잘림 에러를 던진다', () => {
    const json = JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'x' }] }, finishReason: 'MAX_TOKENS' }],
    });
    expect(() => extractGoogleDelta(json)).toThrow('너무 길어 잘렸습니다');
  });
});

describe('classifyError', () => {
  it('503 메시지는 과부하 안내와 503 상태로 분류한다', () => {
    expect(classifyError(new PublicError('Gemini API error: 503'))).toEqual({
      status: 503,
      error: 'API 서버가 일시적으로 과부하 상태입니다. 잠시 후 다시 시도해주세요.',
    });
  });

  it('429 메시지는 요청 과다 안내와 429 상태로 분류한다', () => {
    expect(classifyError(new PublicError('Claude API error: 429'))).toEqual({
      status: 429,
      error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.',
    });
  });

  it('PublicError의 메시지는 그대로 500으로 전달한다', () => {
    expect(classifyError(new PublicError('Claude API error: 401'))).toEqual({
      status: 500,
      error: 'Claude API error: 401',
    });
  });

  it('PublicError가 아닌 에러의 메시지는 응답에 싣지 않고 고정 문구로 바꾼다', () => {
    const result = classifyError(new Error('fetch failed https://x.test/m:stream?key=SECRET123'));
    expect(result).toEqual({ status: 500, error: '서버에서 요청을 처리하지 못했습니다.' });
    expect(JSON.stringify(result)).not.toContain('SECRET123');
  });

  it('PublicError가 아닌 에러는 메시지에 503이 들어 있어도 상태 코드로 분류하지 않는다', () => {
    expect(classifyError(new Error('fetch failed ...key=AIza503xyz'))).toEqual({
      status: 500,
      error: '서버에서 요청을 처리하지 못했습니다.',
    });
  });

  it('Error가 아닌 값도 고정 문구로 분류한다', () => {
    expect(classifyError('boom')).toEqual({ status: 500, error: '서버에서 요청을 처리하지 못했습니다.' });
  });
});

describe('readSseText', () => {
  const sseResponse = (...chunks: string[]) =>
    new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          const encoder = new TextEncoder();
          chunks.forEach((c) => controller.enqueue(encoder.encode(c)));
          controller.close();
        },
      })
    );
  const collect = async (gen: AsyncGenerator<string>) => {
    const out: string[] = [];
    for await (const text of gen) out.push(text);
    return out;
  };
  const extract = (json: string) => (JSON.parse(json) as { t: string }).t;

  it('여러 청크에 걸친 이벤트를 이어 붙여 텍스트 조각을 내보낸다', async () => {
    const res = sseResponse('data: {"t":"a', 'b"}\n\ndata: {"t":"c"}\n\n');
    expect(await collect(readSseText(res, extract))).toEqual(['ab', 'c']);
  });

  it('마지막 줄이 개행 없이 끝나도 처리한다', async () => {
    const res = sseResponse('data: {"t":"a"}\n\ndata: {"t":"z"}');
    expect(await collect(readSseText(res, extract))).toEqual(['a', 'z']);
  });

  it('[DONE] 신호는 건너뛴다', async () => {
    const res = sseResponse('data: {"t":"a"}\n\ndata: [DONE]\n\n');
    expect(await collect(readSseText(res, extract))).toEqual(['a']);
  });

  it('JSON 파싱 실패는 고정 문구 에러로 바꿔 던진다', async () => {
    const res = sseResponse('data: {broken\n\n');
    await expect(collect(readSseText(res, extract))).rejects.toThrow('응답 형식을 해석하지 못했습니다');
  });
});
