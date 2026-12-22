import { describe, it, expect } from 'vitest';
import { splitNdjson } from './ndjson';

describe('splitNdjson', () => {
  it('완결된 줄을 JSON으로 파싱한다', () => {
    const { events, rest } = splitNdjson('{"a":1}\n{"b":2}\n');
    expect(events).toEqual([{ a: 1 }, { b: 2 }]);
    expect(rest).toBe('');
  });

  it('줄바꿈으로 끝나지 않은 마지막 조각은 rest로 남긴다', () => {
    const { events, rest } = splitNdjson('{"a":1}\n{"b"');
    expect(events).toEqual([{ a: 1 }]);
    expect(rest).toBe('{"b"');
  });

  it('빈 줄은 무시한다', () => {
    const { events } = splitNdjson('\n{"a":1}\n\n');
    expect(events).toEqual([{ a: 1 }]);
  });
});

describe('splitNdjson 파싱 실패', () => {
  it('깨진 줄은 고정 문구 에러로 바꿔 던진다', () => {
    expect(() => splitNdjson('{broken\n')).toThrow('응답 형식을 해석하지 못했습니다');
  });
});
