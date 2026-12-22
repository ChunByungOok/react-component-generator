import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StreamingCard } from './StreamingCard';

describe('StreamingCard', () => {
  it('프롬프트와 지금까지 받은 코드를 보여준다', () => {
    render(<StreamingCard prompt="로그인 폼" code="const Login = () => null;" />);

    expect(screen.getByText('로그인 폼')).toBeInTheDocument();
    expect(screen.getByText(/const Login = \(\) => null;/)).toBeInTheDocument();
  });

  it('코드 탭이 활성이고 미리보기 탭은 비활성이다', () => {
    render(<StreamingCard prompt="카드" code="x" />);

    expect(screen.getByRole('button', { name: '코드' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: '미리보기' })).toBeDisabled();
  });

  it('코드가 아직 없으면 응답 대기 문구를 보여준다', () => {
    render(<StreamingCard prompt="카드" code="" />);

    expect(screen.getByText(/모델 응답을 기다리는 중/)).toBeInTheDocument();
  });
});
