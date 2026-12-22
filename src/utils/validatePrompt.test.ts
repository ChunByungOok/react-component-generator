import { describe, it, expect } from 'vitest';
import { validatePrompt } from './validatePrompt';

describe('validatePrompt', () => {
  it('정확히 500자는 유효하다', () => {
    const result = validatePrompt('가'.repeat(500));
    expect(result).toEqual({ valid: true, length: 500 });
  });

  it('501자는 글자 수 초과 오류를 반환한다', () => {
    const result = validatePrompt('가'.repeat(501));
    expect(result).toEqual({
      valid: false,
      length: 501,
      error: '프롬프트는 500자 이하로 입력해주세요. (현재 501자)',
    });
  });

  it('앞뒤 공백은 글자 수에 포함하지 않는다', () => {
    const result = validatePrompt('  ' + '가'.repeat(500) + '  ');
    expect(result).toEqual({ valid: true, length: 500 });
  });
});
