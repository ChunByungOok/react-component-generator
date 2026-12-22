import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';

describe('App 상태 유지', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url === '/api/generate'
          ? new Response(JSON.stringify({ type: 'done', code: 'render(<b>ok</b>)' }) + '\n')
          : Response.json({ envKeys: { anthropic: false, google: false } }),
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('저장된 Provider를 복원한다', () => {
    localStorage.setItem('rcg:provider', JSON.stringify('anthropic'));

    render(<App />);

    expect(screen.getByLabelText('Provider')).toHaveValue('anthropic');
  });

  it('저장된 API 키를 복원한다', () => {
    localStorage.setItem('rcg:apiKey', JSON.stringify('AIza-saved-key'));

    render(<App />);

    expect(screen.getByLabelText('API Key')).toHaveValue('AIza-saved-key');
  });

  it('생성을 요청한 프롬프트가 히스토리에 저장되고 최근 프롬프트로 보인다', async () => {
    localStorage.setItem('rcg:apiKey', JSON.stringify('AIza-saved-key'));
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByRole('textbox', { name: '' }), '로그인 폼');
    await user.click(screen.getByRole('button', { name: '컴포넌트 생성' }));

    expect(JSON.parse(localStorage.getItem('rcg:history') ?? '[]')).toEqual(['로그인 폼']);
    expect(screen.getByText('최근 프롬프트')).toBeInTheDocument();
  });
});

describe('App 스트리밍 탭 전환', () => {
  const encoder = new TextEncoder();

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('생성 중에는 코드 탭에 실시간 코드가 보이고, 완료되면 미리보기 탭으로 전환된다', async () => {
    localStorage.clear();
    localStorage.setItem('rcg:apiKey', JSON.stringify('AIza-saved-key'));
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        controller = c;
      },
    });
    const send = (event: object) =>
      controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url === '/api/generate'
          ? new Response(stream)
          : Response.json({ envKeys: { anthropic: false, google: false } }),
      ),
    );
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByRole('textbox', { name: '' }), '파란 버튼');
    await user.click(screen.getByRole('button', { name: '컴포넌트 생성' }));
    await act(async () => {
      send({ type: 'delta', text: 'const Btn = () => <button>hi</button>;' });
    });

    expect(await screen.findByText(/const Btn = /)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '코드' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: '미리보기' })).toBeDisabled();

    await act(async () => {
      send({ type: 'done', code: 'const Btn = () => <button>hi</button>;\nrender(<Btn />);' });
      controller.close();
    });

    await waitFor(() => expect(screen.queryByText('코드 생성 중...')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: '미리보기' })).toHaveClass('tab--active');
    expect(screen.getByRole('button', { name: '코드' })).not.toHaveClass('tab--active');
  });
});
