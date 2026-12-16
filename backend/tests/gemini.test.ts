import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { GeminiService } from '../src/modules/ai/gemini.service';
import { prdJsonSchema } from '../src/modules/ai/prd.schema';
import type { BriefInput } from '../src/modules/ai/prdTask';
import { validPrd } from './fixtures';

/**
 * Runs the real @google/genai SDK against a local server that speaks the Gemini REST format,
 * so request shape, JSON parsing and error mapping are checked without a real API key.
 */
const KEY = 'test-gemini-key-SHOULD-NOT-LEAK';

interface Seen {
  url: string;
  headers: http.IncomingHttpHeaders;
  body: any;
}
type Reply = { status?: number; json: unknown; delayMs?: number };

async function withGemini(reply: (seen: Seen) => Reply, fn: (svc: GeminiService, seen: Seen[]) => Promise<void>, opts: { timeoutMs?: number } = {}) {
  const seen: Seen[] = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const s = { url: req.url ?? '', headers: req.headers, body: raw ? JSON.parse(raw) : null };
      seen.push(s);
      const r = reply(s);
      const send = () => {
        res.writeHead(r.status ?? 200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(r.json));
      };
      if (r.delayMs) setTimeout(send, r.delayMs);
      else send();
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const svc = new GeminiService({ apiKey: KEY, model: 'gemini-test', timeoutMs: opts.timeoutMs ?? 5000, maxOutputTokens: 1000, baseUrl, attempts: 1 });
  try {
    await fn(svc, seen);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

const ok = (text: string, finishReason = 'STOP') => ({
  json: {
    candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason }],
    usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 34 },
    modelVersion: 'gemini-test-001',
  },
});
const apiError = (status: number, message: string) => ({
  status,
  json: { error: { code: status, message, status: 'ERROR' } },
});

const req = { system: 'sys', prompt: 'brief', schema: prdJsonSchema(), schemaName: 'PRD' };
const brief: BriefInput = {
  projectName: 'FoodDash',
  projectDescription: 'Food delivery',
  productDescription: 'An app to order food',
  problemStatement: 'Ordering is hard',
  targetAudience: 'Urban customers',
  objectives: ['Launch MVP'],
  expectedFeatures: ['Ordering'],
  constraints: '',
  targetDeadline: null,
  teamSize: 4,
};

describe('GeminiService', () => {
  it('requests JSON output with the schema and parses the response', async () => {
    await withGemini(
      () => ok(JSON.stringify(validPrd)),
      async (svc, seen) => {
        const result = await svc.generateJson(req);
        expect(result.data).toEqual(validPrd);
        expect(result.provider).toBe('gemini');
        expect(result.model).toBe('gemini-test-001');
        expect(result.usage).toEqual({ inputTokens: 12, outputTokens: 34 });

        const sent = seen[0];
        expect(sent.url).toContain('models/gemini-test:generateContent');
        // The key travels in a header, never in the URL (which could end up in access logs).
        expect(sent.url).not.toContain(KEY);
        expect(sent.headers['x-goog-api-key']).toBe(KEY);
        expect(sent.body.generationConfig.responseMimeType).toBe('application/json');
        expect(sent.body.generationConfig.responseJsonSchema).toEqual(req.schema);
        expect(sent.body.generationConfig.maxOutputTokens).toBe(1000);
        expect(sent.body.systemInstruction.parts[0].text).toBe('sys');
      },
    );
  });

  it('generatePrd returns a validated PRD built from the brief', async () => {
    await withGemini(
      () => ok(JSON.stringify(validPrd)),
      async (svc, seen) => {
        const { content, provider } = await svc.generatePrd(brief);
        expect(content.overview.productName).toBe('FoodDash');
        expect(provider).toBe('gemini');
        expect(seen[0].body.contents[0].parts[0].text).toContain('<brief>');
      },
    );
  });

  it('rejects a PRD that does not match the schema', async () => {
    await withGemini(
      () => ok(JSON.stringify({ ...validPrd, epics: [] })),
      async (svc) => {
        await expect(svc.generatePrd(brief)).rejects.toMatchObject({ code: 'INVALID_OUTPUT' });
      },
    );
  });

  it.each([
    ['truncated output', ok('{"overview":', 'MAX_TOKENS'), 'TRUNCATED'],
    ['safety stop', ok('', 'SAFETY'), 'REFUSED'],
    ['blocked prompt', { json: { promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } } }, 'REFUSED'],
    ['invalid JSON', ok('not json'), 'MALFORMED_JSON'],
    ['empty output', ok(''), 'MALFORMED_JSON'],
  ])('maps %s to an LLMError', async (_label, reply, code) => {
    await withGemini(
      () => reply as Reply,
      async (svc) => {
        await expect(svc.generateJson(req)).rejects.toMatchObject({ name: 'LLMError', code });
      },
    );
  });

  it.each([
    [401, /rejected the API key/],
    [403, /rejected the API key/],
    [404, /model "gemini-test" was not found/],
    [429, /rate limit or quota/],
    [503, /temporarily unavailable/],
    [400, /rejected the request/],
  ])('maps HTTP %i to a friendly API_ERROR without leaking the key', async (status, pattern) => {
    await withGemini(
      () => apiError(status, `upstream said no; key=${KEY}`),
      async (svc) => {
        const err = await svc.generateJson(req).catch((e) => e);
        expect(err).toMatchObject({ name: 'LLMError', code: 'API_ERROR' });
        expect(err.message).toMatch(pattern);
        expect(err.message).not.toContain(KEY);
      },
    );
  });

  it('maps a slow response to TIMEOUT', async () => {
    await withGemini(
      () => ({ ...ok('{}'), delayMs: 1500 }),
      async (svc) => {
        await expect(svc.generateJson(req)).rejects.toMatchObject({ code: 'TIMEOUT' });
      },
      { timeoutMs: 200 },
    );
  });

  it('maps an unreachable host to API_ERROR', async () => {
    const svc = new GeminiService({ apiKey: KEY, timeoutMs: 2000, maxOutputTokens: 100, baseUrl: 'http://127.0.0.1:1', attempts: 1 });
    const err = await svc.generateJson(req).catch((e) => e);
    expect(err).toMatchObject({ code: 'API_ERROR', message: 'Could not reach Gemini' });
  });

  it('refuses to start without an API key', () => {
    expect(() => new GeminiService({ apiKey: '', timeoutMs: 1000, maxOutputTokens: 100 })).toThrow(/GEMINI_API_KEY/);
  });
});

describe('provider selection', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
    vi.resetModules();
  });

  it('uses Gemini when GEMINI_API_KEY is set and LLM_PROVIDER is not', async () => {
    delete process.env.LLM_PROVIDER;
    process.env.GEMINI_API_KEY = KEY;
    process.env.GEMINI_MODEL = 'gemini-custom';
    vi.resetModules();
    const factory = await import('../src/modules/ai/providerFactory');
    const status = factory.getAIStatus();
    expect(status).toEqual({ configured: true, provider: 'gemini', model: 'gemini-custom' });
    expect(JSON.stringify(status)).not.toContain(KEY);
    expect(factory.getLLMProvider().name).toBe('gemini');
  });

  it('reports not configured without a key', async () => {
    delete process.env.LLM_PROVIDER;
    process.env.GEMINI_API_KEY = '';
    vi.resetModules();
    const factory = await import('../src/modules/ai/providerFactory');
    expect(factory.getAIStatus().configured).toBe(false);
    expect(() => factory.getLLMProvider()).toThrow(/GEMINI_API_KEY/);
  });
});
