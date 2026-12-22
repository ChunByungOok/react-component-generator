import { describe, it, expect } from 'vitest';
import { addToHistory, MAX_HISTORY } from './promptHistory';

describe('addToHistory', () => {
  it('새 프롬프트를 맨 앞에 추가한다', () => {
    expect(addToHistory(['b', 'a'], 'c')).toEqual(['c', 'b', 'a']);
  });

  it('이미 있는 프롬프트는 맨 앞으로 옮기고 중복을 남기지 않는다', () => {
    expect(addToHistory(['c', 'b', 'a'], 'a')).toEqual(['a', 'c', 'b']);
  });

  it('최대 개수를 넘으면 가장 오래된 항목부터 버린다', () => {
    const history = Array.from({ length: MAX_HISTORY }, (_, i) => `p${i}`);
    const result = addToHistory(history, 'new');
    expect(result).toHaveLength(MAX_HISTORY);
    expect(result[0]).toBe('new');
    expect(result).not.toContain(`p${MAX_HISTORY - 1}`);
  });
});
