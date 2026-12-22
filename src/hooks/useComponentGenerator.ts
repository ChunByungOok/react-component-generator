import { useState, useCallback, useRef, useEffect } from 'react';
import { useLocalStorage } from './useLocalStorage';
import { STORAGE_KEYS, parseComponents } from '../utils/storage';
import { splitNdjson } from '../utils/ndjson';
import type { GeneratedComponent, Provider } from '../types';

export interface StreamingState {
  prompt: string;
  code: string;
}

interface UseComponentGeneratorReturn {
  components: GeneratedComponent[];
  isLoading: boolean;
  streaming: StreamingState | null;
  error: string | null;
  generate: (prompt: string, apiKey: string | undefined, provider: Provider) => Promise<void>;
  removeComponent: (id: string) => void;
  clearAll: () => void;
}

type StreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; code: string }
  | { type: 'error'; error: string };

export function useComponentGenerator(): UseComponentGeneratorReturn {
  const [components, setComponents] = useLocalStorage<GeneratedComponent[]>(
    STORAGE_KEYS.components,
    [],
    parseComponents,
  );
  const [isLoading, setIsLoading] = useState(false);
  const [streaming, setStreaming] = useState<StreamingState | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 진행 중 요청의 중단 수단. 값이 있으면 생성 중이며, 겹치는 호출을 막는 가드로도 쓴다.
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const generate = useCallback(async (prompt: string, apiKey: string | undefined, provider: Provider) => {
    if (abortRef.current) return;
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);
    setStreaming({ prompt, code: '' });

    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, ...(apiKey && { apiKey }), provider }),
        signal: controller.signal,
      });

      // 스트림이 시작되기 전의 에러(키 누락 등)는 일반 JSON 응답으로 온다.
      if (res.status === 413) {
        throw new Error('요청이 너무 큽니다. 프롬프트를 줄여 다시 시도해주세요.');
      }
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to generate component');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalCode: string | null = null;

      const handleEvent = (event: StreamEvent) => {
        if (event.type === 'delta') {
          setStreaming((prev) => (prev ? { ...prev, code: prev.code + event.text } : prev));
        } else if (event.type === 'done') {
          finalCode = event.code;
        } else if (event.type === 'error') {
          throw new Error(event.error);
        }
      };

      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          const parsed = splitNdjson(buffer + decoder.decode(value, { stream: true }));
          buffer = parsed.rest;
          (parsed.events as StreamEvent[]).forEach(handleEvent);
        }
      } finally {
        // 에러 이벤트나 파싱 실패로 중간에 빠져나가도 연결을 닫아 서버의 생성을 멈춘다.
        await reader.cancel().catch(() => {});
      }

      if (finalCode === null) {
        throw new Error('응답이 중간에 끊겼습니다. 다시 시도해주세요.');
      }

      const newComponent: GeneratedComponent = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        prompt,
        code: finalCode,
        createdAt: new Date(),
      };

      setComponents((prev) => [newComponent, ...prev]);
    } catch (err) {
      // 언마운트 등으로 직접 중단한 요청은 에러로 보여주지 않는다.
      if (controller.signal.aborted) return;
      const message = err instanceof Error ? err.message : 'Unknown error';
      setError(message);
    } finally {
      abortRef.current = null;
      if (!controller.signal.aborted) {
        setStreaming(null);
        setIsLoading(false);
      }
    }
  }, [setComponents]);

  const removeComponent = useCallback((id: string) => {
    setComponents((prev) => prev.filter((c) => c.id !== id));
  }, [setComponents]);

  const clearAll = useCallback(() => {
    setComponents([]);
  }, [setComponents]);

  return { components, isLoading, streaming, error, generate, removeComponent, clearAll };
}
