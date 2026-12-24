import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { GeminiService, type GeminiServiceOptions } from '../src/modules/ai/gemini.service';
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
/**
 * One scripted server reply.
 * - json: a complete GenerateContentResponse, streamed as a single SSE event (or `chunks` for several)
 * - status: an HTTP error with `json` as the body
 * - drop: destroy the socket before answering (ECONNRESET / "fetch failed")
 * - cutAfterFirstChunk: send one chunk, then end the stream without a finish reason
 * - stallAfterFirstChunk: send one chunk, then go silent
 */
type Reply = {
  status?: number;
  json?: unknown;
  chunks?: unknown[];
  delayMs?: number;
  drop?: boolean;
  cutAfterFirstChunk?: boolean;
  stallAfterFirstChunk?: boolean;
};

type Opts = Partial<Omit<GeminiServiceOptions, 'apiKey' | 'baseUrl'>>;

async function withGemini(reply: (seen: Seen, n: number) => Reply, fn: (svc: GeminiService, seen: Seen[], delays: number[]) => Promise<void>, opts: Opts = {}) {
  const seen: Seen[] = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const s = { url: req.url ?? '', headers: req.headers, body: raw ? JSON.parse(raw) : null };
      seen.push(s);
      const r = reply(s, seen.length);
      const send = () => {
        if (r.drop) return void req.socket.destroy();
        if (r.status && r.status >= 400) {
          res.writeHead(r.status, { 'content-type': 'application/json' });
          return void res.end(JSON.stringify(r.json));
        }
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        const chunks = r.chunks ?? [r.json];
        if (r.cutAfterFirstChunk || r.stallAfterFirstChunk) {
          res.write(`data: ${JSON.stringify(chunks[0])}\r\n\r\n`);
          if (r.cutAfterFirstChunk) res.end();
          return;
        }
        for (const c of chunks) res.write(`data: ${JSON.stringify(c)}\r\n\r\n`);
        res.end();
      };
      if (r.delayMs) setTimeout(send, r.delayMs);
      else send();
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const delays: number[] = [];
  const svc = new GeminiService({
    apiKey: KEY,
    model: 'gemini-test',
    timeoutMs: 5000,
    maxOutputTokens: 1000,
    baseUrl,
    attempts: 4,
    retryBaseDelayMs: 10,
    retryMaxDelayMs: 100,
    retryHooks: { sleep: async (ms) => void delays.push(ms) },
    ...opts,
  });
  try {
    await fn(svc, seen, delays);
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
/** Splits text into streamed chunks; only the last carries finishReason and usage, like Gemini. */
const streamed = (text: string, parts = 3): Reply => {
  const size = Math.ceil(text.length / parts);
  const pieces = Array.from({ length: parts }, (_, i) => text.slice(i * size, (i + 1) * size));
  return {
    chunks: pieces.map((t, i) => ({
      candidates: [{ content: { role: 'model', parts: [{ text: t }] }, ...(i === parts - 1 ? { finishReason: 'STOP' } : {}) }],
      ...(i === parts - 1 ? { usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 34 } } : {}),
      modelVersion: 'gemini-test-001',
    })),
  };
};
const apiError = (status: number, message: string, details: unknown[] = [], statusText = 'ERROR'): Reply => ({
  status,
  json: { error: { code: status, message, status: statusText, details } },
});
const perMinute429 = (retryDelay = '1s') =>
  apiError(429, 'Resource has been exhausted (e.g. check quota).', [
    { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel', quotaValue: '10' }] },
    { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay },
  ], 'RESOURCE_EXHAUSTED');
const daily429 = apiError(429, 'You exceeded your current quota, please check your plan and billing details.', [
  { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '250' }] },
  { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '20s' },
], 'RESOURCE_EXHAUSTED');
const zero429 = apiError(429, 'Quota exceeded for metric: generate_content_free_tier_requests, limit: 0, model: gemini-pro', [
  { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier', quotaValue: '0' }] },
], 'RESOURCE_EXHAUSTED');
const badKey = apiError(400, `API key not valid. Please pass a valid API key. key=${KEY}`, [
  { '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID', domain: 'googleapis.com' },
], 'INVALID_ARGUMENT');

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
  it('streams JSON output with the schema and assembles the chunks', async () => {
    await withGemini(
      () => streamed(JSON.stringify(validPrd)),
      async (svc, seen) => {
        const result = await svc.generateJson(req);
        expect(result.data).toEqual(validPrd);
        expect(result.provider).toBe('gemini');
        expect(result.model).toBe('gemini-test-001');
        expect(result.usage).toEqual({ inputTokens: 12, outputTokens: 34 });

        expect(seen).toHaveLength(1);
        const sent = seen[0];
        expect(sent.url).toContain('models/gemini-test:streamGenerateContent');
        // The key travels in a header, never in the URL (which could end up in access logs).
        expect(sent.url).not.toContain(KEY);
        expect(sent.headers['x-goog-api-key']).toBe(KEY);
        expect(sent.headers['x-server-timeout']).toBe('5');
        expect(sent.body.generationConfig.responseMimeType).toBe('application/json');
        expect(sent.body.generationConfig.responseJsonSchema).toEqual(req.schema);
        expect(sent.body.generationConfig.maxOutputTokens).toBe(1000);
        expect(sent.body.systemInstruction.parts[0].text).toBe('sys');
      },
    );
  });

  it('ignores thought parts in the streamed output', async () => {
    await withGemini(
      () => ({
        chunks: [
          { candidates: [{ content: { parts: [{ text: 'thinking about it', thought: true }] } }] },
          { candidates: [{ content: { parts: [{ text: '{"a":1}' }] }, finishReason: 'STOP' }] },
        ],
      }),
      async (svc) => expect((await svc.generateJson(req)).data).toEqual({ a: 1 }),
    );
  });

  it('streams thought summaries and sets the thinking level for Gemini 3 models', async () => {
    await withGemini(
      () => ok('{"a":1}'),
      async (svc, seen) => {
        await svc.generateJson({ ...req, effort: 'low' });
        expect(seen[0].body.generationConfig.thinkingConfig).toEqual({ includeThoughts: true, thinkingLevel: 'LOW' });
        await svc.generateJson(req);
        expect(seen[1].body.generationConfig.thinkingConfig).toEqual({ includeThoughts: true });
      },
      { model: 'gemini-3.8-flash' },
    );
  });

  it('sends no thinking settings to older models', async () => {
    await withGemini(
      () => ok('{"a":1}'),
      async (svc, seen) => {
        await svc.generateJson({ ...req, effort: 'low' });
        expect(seen[0].body.generationConfig.thinkingConfig).toBeUndefined();
      },
      { model: 'gemini-2.5-flash' },
    );
  });

  it('generatePrd returns a validated PRD built from the brief', async () => {
    await withGemini(
      () => ok(JSON.stringify(validPrd)),
      async (svc, seen) => {
        const { content, provider } = await svc.generatePrd(brief);
        expect(content.productName).toBe('FoodDash');
        expect(provider).toBe('gemini');
        expect(seen[0].body.contents[0].parts[0].text).toContain('<brief>');
      },
    );
  });

  it('rejects a PRD that does not match the schema, without retrying', async () => {
    await withGemini(
      () => ok(JSON.stringify({ ...validPrd, epics: [] })),
      async (svc, seen) => {
        await expect(svc.generatePrd(brief)).rejects.toMatchObject({ code: 'INVALID_OUTPUT' });
        expect(seen).toHaveLength(1);
      },
    );
  });

  it.each([
    ['truncated output', ok('{"productName":', 'MAX_TOKENS'), 'TRUNCATED'],
    ['safety stop', ok('', 'SAFETY'), 'REFUSED'],
    ['blocked prompt', { json: { promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } } }, 'REFUSED'],
    ['invalid JSON', ok('not json'), 'MALFORMED_JSON'],
    ['empty output', ok(''), 'MALFORMED_JSON'],
  ])('maps %s to an LLMError and does not retry it', async (_label, reply, code) => {
    await withGemini(
      () => reply as Reply,
      async (svc, seen) => {
        await expect(svc.generateJson(req)).rejects.toMatchObject({ name: 'LLMError', code, retryable: false });
        expect(seen).toHaveLength(1);
      },
    );
  });

  describe('permanent errors are not retried', () => {
    it.each([
      ['invalid API key (400 API_KEY_INVALID)', badKey, 'AUTH_ERROR', /rejected the API key/],
      ['401', apiError(401, `unauthenticated key=${KEY}`), 'AUTH_ERROR', /rejected the API key/],
      ['403', apiError(403, 'permission denied'), 'AUTH_ERROR', /rejected the API key/],
      ['unknown model (404)', apiError(404, 'models/gemini-test is not found'), 'BAD_REQUEST', /model "gemini-test" was not found/],
      ['invalid request (400)', apiError(400, `Invalid JSON payload key=${KEY}`, [], 'INVALID_ARGUMENT'), 'BAD_REQUEST', /rejected the request \(400\)/],
      ['daily quota (429 PerDay)', daily429, 'QUOTA_EXHAUSTED', /daily Gemini API quota/],
      ['zero quota (429 limit 0)', zero429, 'QUOTA_EXHAUSTED', /no quota for the configured model/],
    ])('%s', async (_label, reply, code, pattern) => {
      await withGemini(
        () => reply,
        async (svc, seen, delays) => {
          const err = await svc.generateJson(req).catch((e) => e);
          expect(err).toMatchObject({ name: 'LLMError', code, retryable: false, attempts: 1 });
          expect(err.message).toMatch(pattern);
          expect(err.message).not.toContain(KEY);
          expect(err.message).not.toMatch(/gave up/);
          expect(seen).toHaveLength(1);
          expect(delays).toEqual([]);
        },
      );
    });
  });

  describe('transient errors are retried with backoff', () => {
    it.each([
      ['503 overloaded', apiError(503, 'The model is overloaded. Please try again later.', [], 'UNAVAILABLE')],
      ['500 internal', apiError(500, 'Internal error encountered.', [], 'INTERNAL')],
      ['502 bad gateway', apiError(502, 'bad gateway')],
      ['504 deadline', apiError(504, 'Deadline exceeded', [], 'DEADLINE_EXCEEDED')],
      ['per-minute rate limit (429)', perMinute429('0.05s')],
      ['connection reset', { drop: true }],
      ['stream cut off before it finished', { ...streamed('{"a":1}', 2), cutAfterFirstChunk: true }],
    ] as [string, Reply][])('%s, then succeeds on the next attempt', async (_label, failure) => {
      await withGemini(
        (_s, n) => (n === 1 ? failure : ok('{"a":1}')),
        async (svc, seen, delays) => {
          const result = await svc.generateJson(req);
          expect(result.data).toEqual({ a: 1 });
          expect(seen).toHaveLength(2);
          expect(delays).toHaveLength(1);
        },
      );
    });

    it('honours the RetryInfo delay of a per-minute 429', async () => {
      await withGemini(
        (_s, n) => (n === 1 ? perMinute429('0.08s') : ok('{"a":1}')),
        async (svc, _seen, delays) => {
          await svc.generateJson(req);
          expect(delays[0]).toBeGreaterThanOrEqual(80);
        },
      );
    });

    it('does not wait for a retry hint longer than the maximum delay', async () => {
      await withGemini(
        () => perMinute429('45s'),
        async (svc, seen) => {
          const err = await svc.generateJson(req).catch((e) => e);
          expect(err).toMatchObject({ code: 'RATE_LIMITED' });
          expect(err.message).toMatch(/Try again in about 45 seconds/);
          expect(seen).toHaveLength(1);
        },
      );
    });

    it('gives up after the configured attempts with a clear message', async () => {
      await withGemini(
        () => apiError(503, 'The model is overloaded.', [], 'UNAVAILABLE'),
        async (svc, seen, delays) => {
          const err = await svc.generateJson(req).catch((e) => e);
          expect(err).toMatchObject({ code: 'UNAVAILABLE', attempts: 4 });
          expect(err.message).toMatch(/Gemini is overloaded right now \(503\).*gave up after 4 attempts/);
          expect(seen).toHaveLength(4);
          // Exponential ceiling (10, 20, 40ms) with full jitter.
          expect(delays).toHaveLength(3);
          delays.forEach((d, i) => expect(d).toBeLessThanOrEqual(10 * 2 ** i));
        },
      );
    });

    it('aborts and retries a stream that stalls', async () => {
      await withGemini(
        (_s, n) => (n === 1 ? { ...streamed('{"a":1}', 2), stallAfterFirstChunk: true } : ok('{"a":1}')),
        async (svc, seen) => {
          expect((await svc.generateJson(req)).data).toEqual({ a: 1 });
          expect(seen).toHaveLength(2);
        },
        { idleTimeoutMs: 150 },
      );
    });

    it('maps a response slower than the attempt deadline to TIMEOUT', async () => {
      await withGemini(
        () => ({ ...ok('{}'), delayMs: 1500 }),
        async (svc) => {
          const err = await svc.generateJson(req).catch((e) => e);
          expect(err).toMatchObject({ code: 'TIMEOUT', retryable: true, attempts: 1 });
          expect(err.message).toMatch(/did not finish within 1 seconds/);
        },
        { timeoutMs: 200, attempts: 1 },
      );
    });
  });

  describe('model fallback', () => {
    const overloaded = apiError(503, 'The model is overloaded. Please try again later.', [], 'UNAVAILABLE');
    const modelOf = (url: string) => url.match(/models\/([^:]+):/)?.[1];

    it.each([
      ['overloaded (503)', overloaded],
      ['out of daily quota', daily429],
      ['rate limited with a long wait', perMinute429('45s')],
      ['not available to the key (404)', apiError(404, 'models/gemini-test is not found')],
    ] as [string, Reply][])('switches to the next model when the primary is %s', async (_label, failure) => {
      await withGemini(
        (s) => (modelOf(s.url) === 'gemini-test' ? failure : ok('{"a":1}')),
        async (svc, seen) => {
          const result = await svc.generateJson(req);
          expect(result.data).toEqual({ a: 1 });
          expect(seen.map((s) => modelOf(s.url))).toEqual(['gemini-test', 'fallback-a']);
        },
        { fallbackModels: ['fallback-a', 'fallback-b'] },
      );
    });

    it('walks the whole fallback list and reports every model it tried', async () => {
      await withGemini(
        () => overloaded,
        async (svc, seen) => {
          const err = await svc.generateJson(req).catch((e) => e);
          expect(err).toMatchObject({ code: 'UNAVAILABLE' });
          expect(err.message).toMatch(/Models tried: gemini-test, fallback-a, fallback-b\./);
          const models = seen.map((s) => modelOf(s.url));
          expect(models.slice(0, 3)).toEqual(['gemini-test', 'fallback-a', 'fallback-b']);
          // After the list is used up, the last model gets the normal retries (4 attempts + 2 switches).
          expect(models).toHaveLength(6);
        },
        { fallbackModels: ['fallback-a', 'fallback-b'] },
      );
    });

    it('does not switch models for errors every model would hit', async () => {
      await withGemini(
        () => badKey,
        async (svc, seen) => {
          await expect(svc.generateJson(req)).rejects.toMatchObject({ code: 'AUTH_ERROR' });
          expect(seen).toHaveLength(1);
        },
        { fallbackModels: ['fallback-a'] },
      );
    });

    it('retries a dropped connection on the same model', async () => {
      await withGemini(
        (_s, n) => (n === 1 ? { drop: true } : ok('{"a":1}')),
        async (svc, seen) => {
          await svc.generateJson(req);
          expect(seen.map((s) => modelOf(s.url))).toEqual(['gemini-test', 'gemini-test']);
        },
        { fallbackModels: ['fallback-a'] },
      );
    });

    it('reports the model that actually answered', async () => {
      await withGemini(
        (s) => (modelOf(s.url) === 'gemini-test' ? overloaded : { json: { candidates: [{ content: { parts: [{ text: '{}' }] }, finishReason: 'STOP' }] } }),
        async (svc) => expect((await svc.generateJson(req)).model).toBe('fallback-a'),
        { fallbackModels: ['fallback-a'] },
      );
    });
  });

  it('maps a refused connection to a retryable NETWORK_ERROR', async () => {
    // Grab a free port and close it again, so nothing is listening there.
    const probe = http.createServer();
    await new Promise<void>((r) => probe.listen(0, '127.0.0.1', r));
    const port = (probe.address() as AddressInfo).port;
    await new Promise((r) => probe.close(r));
    const delays: number[] = [];
    const svc = new GeminiService({
      apiKey: KEY,
      timeoutMs: 2000,
      maxOutputTokens: 100,
      baseUrl: `http://127.0.0.1:${port}`,
      attempts: 2,
      retryBaseDelayMs: 1,
      retryHooks: { sleep: async (ms) => void delays.push(ms) },
    });
    const err = await svc.generateJson(req).catch((e) => e);
    expect(err).toMatchObject({ code: 'NETWORK_ERROR', retryable: true, attempts: 2, detail: 'ECONNREFUSED' });
    expect(err.message).toMatch(/Could not connect to Gemini/);
    expect(delays).toHaveLength(1);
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
