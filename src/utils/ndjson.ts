/**
 * NDJSON 텍스트 버퍼에서 완결된 줄을 JSON으로 파싱한다.
 * 줄바꿈으로 끝나지 않은 마지막 조각은 다음 청크와 이어 붙이도록 rest로 돌려준다.
 */
export function splitNdjson(buffer: string): { events: unknown[]; rest: string } {
  const lines = buffer.split('\n');
  const rest = lines.pop() ?? '';
  const events = lines
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => {
      try {
        return JSON.parse(line) as unknown;
      } catch {
        throw new Error('응답 형식을 해석하지 못했습니다.');
      }
    });

  return { events, rest };
}
