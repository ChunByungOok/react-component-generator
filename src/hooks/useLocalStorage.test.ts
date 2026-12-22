import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useLocalStorage } from './useLocalStorage';

describe('useLocalStorage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('저장된 값이 있으면 초기값 대신 그 값을 반환한다', () => {
    localStorage.setItem('k', JSON.stringify('saved'));
    const { result } = renderHook(() => useLocalStorage('k', 'initial'));
    expect(result.current[0]).toBe('saved');
  });

  it('값을 바꾸면 localStorage에 JSON으로 저장한다', () => {
    const { result } = renderHook(() => useLocalStorage('k', 'initial'));
    act(() => result.current[1]('changed'));
    expect(localStorage.getItem('k')).toBe(JSON.stringify('changed'));
  });

  it('저장된 값이 손상된 JSON이면 초기값을 반환한다', () => {
    localStorage.setItem('k', '{broken');
    const { result } = renderHook(() => useLocalStorage('k', 'initial'));
    expect(result.current[0]).toBe('initial');
  });

  it('parse가 예외를 던지면(형식이 맞지 않으면) 초기값을 반환한다', () => {
    localStorage.setItem('k', JSON.stringify('unexpected'));
    const parse = (raw: unknown): number => {
      if (typeof raw !== 'number') throw new Error('invalid');
      return raw;
    };
    const { result } = renderHook(() => useLocalStorage('k', 7, parse));
    expect(result.current[0]).toBe(7);
  });

  it('parse가 있으면 저장된 값을 변환해서 반환한다', () => {
    localStorage.setItem('k', JSON.stringify('2026-01-02T03:04:05.000Z'));
    const { result } = renderHook(() =>
      useLocalStorage<Date>('k', new Date(0), (raw) => new Date(raw as string)),
    );
    expect(result.current[0]).toBeInstanceOf(Date);
  });

  it('저장 공간이 가득 차 저장에 실패해도 값은 정상적으로 바뀐다', () => {
    const { result } = renderHook(() => useLocalStorage('k', 'initial'));
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });

    act(() => result.current[1]('changed'));

    expect(result.current[0]).toBe('changed');
    spy.mockRestore();
  });
});
