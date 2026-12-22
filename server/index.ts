import { finalizeCode } from './generator';
import { PublicError } from './errors';
import { validateRequest, type Provider } from './request';
import { withModelFallback } from './fallback';
import { readSseText, extractAnthropicDelta, extractGoogleDelta, classifyError } from './stream';

// 우선순위 순서. 앞 모델이 실패하면 다음 모델로 폴백한다.
const GOOGLE_MODELS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash'];

const SYSTEM_PROMPT = `You are a React component generator. Generate a single React component based on the user's description.

Rules:
- Use inline styles only (no CSS imports, no CSS modules)
- Do NOT use import statements — React is already available in scope as a global
- Define the component as a function, then call render(<ComponentName />) at the end
- Make the component visually appealing with proper styling
- Use React hooks if needed (e.g., React.useState, React.useEffect)
- The component must be completely self-contained
- Respond with ONLY the code block — no explanations, no markdown fences
- Use descriptive variable names and clean formatting
- For colors, prefer modern palettes (gradients, shadows, etc.)
- Ensure the component is interactive where appropriate (hover states, click handlers, etc.)
- Do NOT use TypeScript syntax — no type annotations, no interfaces, no generics, no "as" casts. Write plain JavaScript only.

Example output format:
const GradientButton = () => {
  const [hovered, setHovered] = React.useState(false);

  return (
    <button
      style={{
        background: hovered
          ? 'linear-gradient(135deg, #667eea, #764ba2)'
          : 'linear-gradient(135deg, #764ba2, #667eea)',
        color: 'white',
        border: 'none',
        padding: '12px 24px',
        borderRadius: '8px',
        fontSize: '16px',
        cursor: 'pointer',
        transition: 'all 0.3s ease',
        transform: hovered ? 'scale(1.05)' : 'scale(1)',
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      Click me
    </button>
  );
};

render(<GradientButton />);`;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const ENV_KEYS: Record<Provider, string | undefined> = {
  anthropic: process.env.ANTHROPIC_API_KEY,
  google: process.env.GOOGLE_API_KEY,
};

function resolveApiKey(provider: Provider, clientKey?: string): string | null {
  return clientKey || ENV_KEYS[provider] || null;
}

async function streamAnthropic(
  prompt: string,
  apiKey: string,
  signal: AbortSignal
): Promise<AsyncGenerator<string>> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 4096,
      stream: true,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: prompt }],
    }),
    signal,
  });

  if (!response.ok) {
    throw new PublicError(`Claude API error: ${response.status}`);
  }

  return readSseText(response, extractAnthropicDelta);
}

async function openGoogleStream(
  prompt: string,
  apiKey: string,
  model: string,
  signal: AbortSignal
): Promise<AsyncGenerator<string>> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: 8192 },
    }),
    signal,
  });

  if (!response.ok) {
    throw new PublicError(`Gemini API error: ${response.status}`);
  }

  return readSseText(response, extractGoogleDelta);
}

// 모델 폴백은 스트림이 열리기 전(연결/상태 코드 단계)까지만 적용된다.
// 첫 조각을 내보낸 뒤에는 다른 모델로 바꿀 수 없다.
async function streamGoogle(
  prompt: string,
  apiKey: string,
  signal: AbortSignal
): Promise<AsyncGenerator<string>> {
  return withModelFallback(GOOGLE_MODELS, (model) => openGoogleStream(prompt, apiKey, model, signal));
}

const encoder = new TextEncoder();

function encodeEvent(event: object): Uint8Array {
  return encoder.encode(JSON.stringify(event) + '\n');
}

const server = Bun.serve({
  port: 3002,
  // 프롬프트는 500자 제한이라 이 정도면 충분하다. 과도한 본문은 Bun이 거부한다.
  maxRequestBodySize: 64 * 1024,
  async fetch(req) {
    if (req.method === 'OPTIONS') {
      return new Response(null, { headers: CORS_HEADERS });
    }

    const url = new URL(req.url);

    if (req.method === 'GET' && url.pathname === '/api/config') {
      return Response.json(
        {
          envKeys: {
            anthropic: !!ENV_KEYS.anthropic,
            google: !!ENV_KEYS.google,
          },
        },
        { headers: CORS_HEADERS }
      );
    }

    if (req.method === 'POST' && url.pathname === '/api/generate') {
      try {
        // 잘못된 JSON은 undefined로 넘겨 validateRequest가 400으로 거부하게 한다.
        const validation = validateRequest(await req.json().catch(() => undefined));

        if (!validation.ok) {
          return Response.json(
            { error: validation.error },
            { status: 400, headers: CORS_HEADERS }
          );
        }

        const { prompt, apiKey, provider } = validation.value;
        const resolvedKey = resolveApiKey(provider, apiKey);

        if (!resolvedKey) {
          return Response.json(
            { error: `API key is required. Set ${provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'GOOGLE_API_KEY'} in .env or enter it manually.` },
            { status: 400, headers: CORS_HEADERS }
          );
        }

        // 클라이언트가 끊기면 업스트림 호출도 함께 중단해 토큰 낭비를 막는다.
        const upstream = new AbortController();
        if (req.signal.aborted) upstream.abort();
        else req.signal.addEventListener('abort', () => upstream.abort(), { once: true });

        // 스트림이 열리기 전(연결, 상태 코드)의 실패는 아래 catch에서 일반 JSON 에러로 응답한다.
        const chunks =
          provider === 'google'
            ? await streamGoogle(prompt, resolvedKey, upstream.signal)
            : await streamAnthropic(prompt, resolvedKey, upstream.signal);

        let closed = false;
        const body = new ReadableStream<Uint8Array>({
          async start(controller) {
            // 취소된 스트림에 enqueue/close하면 예외가 나므로 closed 플래그로 막는다.
            const send = (event: object) => {
              if (!closed) controller.enqueue(encodeEvent(event));
            };
            try {
              let text = '';
              for await (const chunk of chunks) {
                text += chunk;
                send({ type: 'delta', text: chunk });
              }
              send({ type: 'done', code: finalizeCode(text) });
            } catch (err) {
              send({ type: 'error', error: classifyError(err).error });
            } finally {
              if (!closed) controller.close();
            }
          },
          cancel() {
            closed = true;
            upstream.abort();
          },
        });

        return new Response(body, {
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-cache' },
        });
      } catch (err) {
        const { status, error } = classifyError(err);
        return Response.json({ error }, { status, headers: CORS_HEADERS });
      }
    }

    return Response.json(
      { error: 'Not found' },
      { status: 404, headers: CORS_HEADERS }
    );
  },
});

console.log(`API server running at http://localhost:${server.port}`);
