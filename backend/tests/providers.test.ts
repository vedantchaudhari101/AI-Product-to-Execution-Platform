import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { AnthropicProvider } from '../src/modules/ai/anthropic.provider';
import { OpenAICompatibleProvider } from '../src/modules/ai/openai.provider';
import { LLMError } from '../src/modules/ai/provider';
import { prdJsonSchema } from '../src/modules/ai/prd.schema';
import { validPrd } from './fixtures';

/**
 * These tests run the real provider classes against a local HTTP server that speaks the vendor wire
 * format, to check request shape, response parsing and error mapping without a real API key.
 */
type Handler = (req: http.IncomingMessage, body: string, res: http.ServerResponse) => void;
async function withServer(handler: Handler, fn: (url: string, bodies: string[]) => Promise<void>) {
  const bodies: string[] = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      bodies.push(body);
      handler(req, body, res);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await fn(url, bodies);
  } finally {
    server.close();
  }
}

const req = { system: 'sys', prompt: 'brief', schema: prdJsonSchema(), schemaName: 'PRD' };
const opts = (baseURL: string) => ({ maxTokens: 1000, timeoutMs: 5000, baseURL });

function sse(text: string, stopReason = 'end_turn') {
  const ev = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
  return (
    ev('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 0 } } }) +
    ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }) +
    ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text } }) +
    ev('content_block_stop', { index: 0 }) +
    ev('message_delta', { delta: { stop_reason: stopReason }, usage: { output_tokens: 50 } }) +
    ev('message_stop', {})
  );
}

describe('AnthropicProvider', () => {
  it('sends a structured-output request and parses the streamed JSON', async () => {
    await withServer(
      (_req, _body, res) => {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.end(sse(JSON.stringify(validPrd)));
      },
      async (url, bodies) => {
        const result = await new AnthropicProvider('test-key', 'claude-opus-5-5', opts(url)).generateStructured(req);
        expect(result.data).toEqual(validPrd);
        expect(result.provider).toBe('anthropic');
        const sent = JSON.parse(bodies[0]);
        expect(sent.model).toBe('claude-opus-5-5');
        expect(sent.stream).toBe(true);
        expect(sent.output_config.format.type).toBe('json_schema');
        expect(sent.fallbacks).toBe('default');
      },
    );
  });

  it('maps truncation, malformed JSON and auth errors to LLMError', async () => {
    await withServer(
      (_req, _body, res) => {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.end(sse('{"partial":', 'max_tokens'));
      },
      async (url) => {
        await expect(new AnthropicProvider('k', undefined, opts(url)).generateStructured(req)).rejects.toMatchObject({ code: 'TRUNCATED' });
      },
    );
    await withServer(
      (_req, _body, res) => {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.end(sse('not json at all'));
      },
      async (url) => {
        await expect(new AnthropicProvider('k', undefined, opts(url)).generateStructured(req)).rejects.toMatchObject({ code: 'MALFORMED_JSON' });
      },
    );
    await withServer(
      (_req, _body, res) => {
        res.writeHead(401, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }));
      },
      async (url) => {
        const err = await new AnthropicProvider('bad', undefined, opts(url)).generateStructured(req).catch((e) => e);
        expect(err).toBeInstanceOf(LLMError);
        expect(err.message).toMatch(/rejected the API key/);
      },
    );
  });
});

describe('OpenAICompatibleProvider', () => {
  it('parses JSON mode output and maps HTTP errors', async () => {
    await withServer(
      (_req, _body, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ model: 'gpt-test', choices: [{ message: { content: JSON.stringify(validPrd) }, finish_reason: 'stop' }] }));
      },
      async (url, bodies) => {
        const result = await new OpenAICompatibleProvider('k', 'gpt-test', opts(url)).generateStructured(req);
        expect(result.data).toEqual(validPrd);
        expect(JSON.parse(bodies[0]).response_format).toEqual({ type: 'json_object' });
      },
    );
    await withServer(
      (_req, _body, res) => {
        res.writeHead(500);
        res.end('boom');
      },
      async (url) => {
        await expect(new OpenAICompatibleProvider('k', 'm', opts(url)).generateStructured(req)).rejects.toMatchObject({ code: 'API_ERROR' });
      },
    );
  });
});
