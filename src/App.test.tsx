import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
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
