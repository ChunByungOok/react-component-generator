import { describe, it, expect } from 'vitest';
import { validateRequest } from './request';

describe('validateRequest', () => {
  it('정상 본문은 provider 기본값 anthropic으로 통과한다', () => {
    expect(validateRequest({ prompt: '  버튼  ' })).toEqual({
      ok: true,
      value: { prompt: '버튼', apiKey: undefined, provider: 'anthropic' },
    });
  });

  it('google provider와 apiKey를 그대로 전달한다', () => {
    expect(validateRequest({ prompt: '카드', apiKey: 'k', provider: 'google' })).toEqual({
      ok: true,
      value: { prompt: '카드', apiKey: 'k', provider: 'google' },
    });
  });

  it.each([undefined, null, 'text', 42, ['a']])('객체가 아닌 본문(%j)은 거부한다', (body) => {
    expect(validateRequest(body)).toEqual({
      ok: false,
      error: '요청 본문이 올바른 JSON 객체가 아닙니다.',
    });
  });

  it.each([{}, { prompt: '' }, { prompt: '   ' }])('비어 있는 프롬프트(%j)는 거부한다', (body) => {
    expect(validateRequest(body)).toEqual({ ok: false, error: '프롬프트를 입력해주세요.' });
  });

  it('문자열이 아닌 prompt는 거부한다', () => {
    expect(validateRequest({ prompt: { a: 1 } })).toEqual({
      ok: false,
      error: '프롬프트는 문자열이어야 합니다.',
    });
  });

  it('500자를 넘는 프롬프트는 클라이언트와 같은 기준으로 거부한다', () => {
    const result = validateRequest({ prompt: 'a'.repeat(501) });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain('500자 이하');
  });

  it('지원하지 않는 provider는 거부한다', () => {
    expect(validateRequest({ prompt: 'x', provider: 'openai' })).toEqual({
      ok: false,
      error: '지원하지 않는 provider입니다.',
    });
  });

  it.each(['x&alt=json#', 'a\r\nb', 'key with space', 'k'.repeat(257), '한글키'])(
    '형식에 맞지 않는 apiKey(%j)는 URL/헤더 주입을 막기 위해 거부한다',
    (apiKey) => {
      expect(validateRequest({ prompt: 'x', apiKey })).toEqual({
        ok: false,
        error: 'apiKey 형식이 올바르지 않습니다.',
      });
    }
  );

  it('빈 문자열 apiKey는 없는 것으로 취급해 서버 키로 대체되게 한다', () => {
    const result = validateRequest({ prompt: 'x', apiKey: '' });
    expect(result.ok && result.value.apiKey).toBeUndefined();
  });

  it('실제 키 형식(sk-ant-..., AIza...)은 통과한다', () => {
    expect(validateRequest({ prompt: 'x', apiKey: 'sk-ant-api03-AbC_123-xyz' }).ok).toBe(true);
    expect(validateRequest({ prompt: 'x', apiKey: 'AIzaSyA-bc_DEF0123456789' }).ok).toBe(true);
  });

  it('문자열이 아닌 apiKey는 거부한다', () => {
    expect(validateRequest({ prompt: 'x', apiKey: 123 })).toEqual({
      ok: false,
      error: 'apiKey는 문자열이어야 합니다.',
    });
  });
});
