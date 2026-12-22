import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useComponentGenerator } from './useComponentGenerator';

const encoder = new TextEncoder();

function ndjsonResponse(events: unknown[]): Response {
  const body = events.map((e) => JSON.stringify(e) + '\n').join('');
  return new Response(body, { headers: { 'Content-Type': 'application/x-ndjson' } });
}

function controlledResponse() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  return {
    response: new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson' } }),
    push: (event: unknown) => controller.enqueue(encoder.encode(JSON.stringify(event) + '\n')),
    close: () => controller.close(),
  };
}

describe('useComponentGenerator 저장/복원', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('저장된 컴포넌트를 복원하고 createdAt을 Date로 되살린다', () => {
    localStorage.setItem(
      'rcg:components',
      JSON.stringify([
        { id: '1', prompt: '버튼', code: 'render(<b/>)', createdAt: '2026-01-02T03:04:05.000Z' },
      ]),
    );

    const { result } = renderHook(() => useComponentGenerator());

    expect(result.current.components).toHaveLength(1);
    expect(result.current.components[0].createdAt).toBeInstanceOf(Date);
    expect(result.current.components[0].createdAt.toISOString()).toBe('2026-01-02T03:04:05.000Z');
  });

  it('형식이 맞지 않는 항목은 버리고 유효한 항목만 복원한다', () => {
    localStorage.setItem(
      'rcg:components',
      JSON.stringify([
        { id: '1', prompt: '버튼', code: 'render(<b/>)', createdAt: '2026-01-02T03:04:05.000Z' },
        { id: '2', prompt: 123 },
        'garbage',
        null,
      ]),
    );

    const { result } = renderHook(() => useComponentGenerator());

    expect(result.current.components.map((c) => c.id)).toEqual(['1']);
  });

  it('생성에 성공하면 컴포넌트 목록이 localStorage에 저장된다', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ndjsonResponse([{ type: 'done', code: 'render(<i/>)' }])));
    const { result } = renderHook(() => useComponentGenerator());

    await act(async () => {
      await result.current.generate('이탤릭', undefined, 'google');
    });

    const saved = JSON.parse(localStorage.getItem('rcg:components') ?? '[]');
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ prompt: '이탤릭', code: 'render(<i/>)' });
  });

  it('delta 이벤트가 오면 streaming.code에 텍스트가 누적된다', async () => {
    const { response, push, close } = controlledResponse();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
    const { result } = renderHook(() => useComponentGenerator());

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.generate('버튼', undefined, 'google');
    });
    await act(async () => {
      push({ type: 'delta', text: 'const A' });
      push({ type: 'delta', text: ' = 1;' });
    });

    await waitFor(() => expect(result.current.streaming?.code).toBe('const A = 1;'));
    expect(result.current.streaming?.prompt).toBe('버튼');

    await act(async () => {
      push({ type: 'done', code: 'const A = 1;' });
      close();
      await pending;
    });
  });

  it('done 이벤트의 코드로 컴포넌트를 추가하고 streaming을 비운다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        ndjsonResponse([
          { type: 'delta', text: 'raw' },
          { type: 'done', code: 'final code' },
        ]),
      ),
    );
    const { result } = renderHook(() => useComponentGenerator());

    await act(async () => {
      await result.current.generate('카드', undefined, 'google');
    });

    expect(result.current.components[0].code).toBe('final code');
    expect(result.current.streaming).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it('error 이벤트가 오면 에러를 표시하고 컴포넌트를 추가하지 않는다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        ndjsonResponse([
          { type: 'delta', text: 'partial' },
          { type: 'error', error: '요청이 너무 많습니다.' },
        ]),
      ),
    );
    const { result } = renderHook(() => useComponentGenerator());

    await act(async () => {
      await result.current.generate('카드', undefined, 'google');
    });

    expect(result.current.error).toBe('요청이 너무 많습니다.');
    expect(result.current.components).toHaveLength(0);
    expect(result.current.streaming).toBeNull();
  });

  it('스트림 도중 error 이벤트로 중단하면 응답 스트림을 닫아 서버 생성을 멈춘다', async () => {
    const onCancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(JSON.stringify({ type: 'error', error: '실패' }) + '\n'));
      },
      cancel: onCancel,
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(stream)));
    const { result } = renderHook(() => useComponentGenerator());

    await act(async () => {
      await result.current.generate('카드', undefined, 'google');
    });

    expect(onCancel).toHaveBeenCalled();
  });

  it('스트림 시작 전 HTTP 에러는 JSON의 error 메시지를 표시한다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: 'API key is required' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    const { result } = renderHook(() => useComponentGenerator());

    await act(async () => {
      await result.current.generate('카드', undefined, 'google');
    });

    expect(result.current.error).toBe('API key is required');
    expect(result.current.streaming).toBeNull();
  });

  it('요청이 너무 커서 413이 오면 한국어 안내를 표시한다', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 413 })));
    const { result } = renderHook(() => useComponentGenerator());

    await act(async () => {
      await result.current.generate('카드', undefined, 'google');
    });

    expect(result.current.error).toBe('요청이 너무 큽니다. 프롬프트를 줄여 다시 시도해주세요.');
  });

  it('done 이벤트 없이 스트림이 끊기면 에러를 표시한다', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ndjsonResponse([{ type: 'delta', text: 'x' }])));
    const { result } = renderHook(() => useComponentGenerator());

    await act(async () => {
      await result.current.generate('카드', undefined, 'google');
    });

    expect(result.current.error).toBeTruthy();
    expect(result.current.components).toHaveLength(0);
  });

  it('생성 중에 다시 호출하면 두 번째 요청은 무시한다', async () => {
    const { response, push, close } = controlledResponse();
    const fetchMock = vi.fn().mockResolvedValue(response);
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useComponentGenerator());

    let first!: Promise<void>;
    act(() => {
      first = result.current.generate('첫번째', undefined, 'google');
    });
    await act(async () => {
      await result.current.generate('두번째', undefined, 'google');
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      push({ type: 'done', code: 'code' });
      close();
      await first;
    });
  });

  it('완료된 뒤에는 다시 생성할 수 있다', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async () => ndjsonResponse([{ type: 'done', code: 'code' }]));
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useComponentGenerator());

    await act(async () => {
      await result.current.generate('하나', undefined, 'google');
    });
    await act(async () => {
      await result.current.generate('둘', undefined, 'google');
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.current.components).toHaveLength(2);
  });

  it('언마운트하면 진행 중인 요청을 중단한다', async () => {
    const { response } = controlledResponse();
    const fetchMock = vi.fn().mockResolvedValue(response);
    vi.stubGlobal('fetch', fetchMock);
    const { result, unmount } = renderHook(() => useComponentGenerator());

    act(() => {
      void result.current.generate('버튼', undefined, 'google');
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const signal = (fetchMock.mock.calls[0][1] as RequestInit).signal as AbortSignal;
    expect(signal.aborted).toBe(false);

    unmount();

    expect(signal.aborted).toBe(true);
  });
});
