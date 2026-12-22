import { useEffect, useRef } from 'react';

interface StreamingCardProps {
  prompt: string;
  code: string;
}

// 생성 중인 코드를 실시간으로 보여주는 카드. 코드 탭이 열려 있고 미리보기 탭은 완료 후 열린다.
export function StreamingCard({ prompt, code }: StreamingCardProps) {
  const blockRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    const block = blockRef.current;
    if (block) block.scrollTop = block.scrollHeight;
  }, [code]);

  return (
    <div className="component-card streaming-card" role="status" aria-live="polite">
      <div className="titlebar">
        <span className="titlebar-title">코드 생성 중...</span>
      </div>
      <div className="card-header">
        <p className="card-prompt">{prompt}</p>
      </div>
      <div className="card-tabs">
        <button className="tab" type="button" disabled>
          미리보기
        </button>
        <button className="tab tab--active" type="button" aria-current="true">
          코드
        </button>
      </div>
      <div className="card-content">
        <div className="code-panel">
          <div className="panel-header">
            <h3>코드</h3>
            <span className="stream-hint">완료되면 미리보기로 전환됩니다</span>
          </div>
          <pre className="code-block stream-code" ref={blockRef}>
            <code>
              {code || '모델 응답을 기다리는 중...'}
              <span className="stream-cursor" aria-hidden="true" />
            </code>
          </pre>
        </div>
      </div>
    </div>
  );
}
