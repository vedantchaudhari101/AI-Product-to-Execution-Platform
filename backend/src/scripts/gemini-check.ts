/**
 * Gemini connectivity check. Sends a few tiny requests to each configured model, without retries,
 * and prints exactly what Google answered: HTTP status, Google's error status and message, and
 * timing. Use it to tell overload (503), quota (429), key (400/403) and network problems apart.
 *
 *   docker compose exec backend npm run gemini:check            # 3 requests per model
 *   docker compose exec backend npm run gemini:check -- 10      # 10 requests per model
 *
 * The API key is never printed.
 */
import { ApiError, GoogleGenAI } from '@google/genai';
import { env } from '../config/env';
import { DEFAULT_GEMINI_MODEL } from '../modules/ai/gemini.service';
import { classifyGeminiError, parseGoogleError } from '../modules/ai/gemini.errors';

async function main() {
  const apiKey = env.GEMINI_API_KEY || env.LLM_API_KEY;
  if (!apiKey) {
    console.log('No GEMINI_API_KEY is set for the backend. Add it to .env and restart.');
    process.exitCode = 1;
    return;
  }
  const primary = env.GEMINI_MODEL || env.LLM_MODEL || DEFAULT_GEMINI_MODEL;
  const models = [...new Set([primary, ...env.GEMINI_FALLBACK_MODELS.split(',').map((m) => m.trim()).filter(Boolean)])];
  const perModel = Math.max(1, Math.min(50, Number(process.argv[2]) || 3));
  const redact = (s: string) => s.split(apiKey).join('[redacted]');
  const client = new GoogleGenAI({ apiKey, httpOptions: { ...(env.LLM_BASE_URL ? { baseUrl: env.LLM_BASE_URL } : {}) } });

  console.log(`Key: set (${apiKey.length} chars). Base URL: ${env.LLM_BASE_URL || 'default'}. ${perModel} request(s) per model, no retries.\n`);

  // Which of these models does the key see at all?
  try {
    const visible = new Set<string>();
    for await (const m of await client.models.list({ config: { pageSize: 1000 } })) visible.add((m.name ?? '').replace(/^models\//, ''));
    for (const m of models) console.log(`${visible.has(m) ? 'listed    ' : 'NOT LISTED'}  ${m}`);
    console.log('');
  } catch (err) {
    console.log(`Could not list models: ${describe(err, primary, apiKey, redact)}\n`);
  }

  for (const model of models) {
    const tally = new Map<string, number>();
    for (let i = 1; i <= perModel; i++) {
      const t0 = Date.now();
      let outcome: string;
      try {
        const res = await client.models.generateContent({
          model,
          contents: 'Reply with the JSON {"ok": true}.',
          config: { responseMimeType: 'application/json', maxOutputTokens: 256 },
        });
        outcome = `OK (${res.modelVersion ?? model}, finish ${res.candidates?.[0]?.finishReason ?? 'none'})`;
        tally.set('OK', (tally.get('OK') ?? 0) + 1);
      } catch (err) {
        outcome = describe(err, model, apiKey, redact);
        const key = err instanceof ApiError ? `HTTP ${err.status}` : classifyGeminiError(err, { model, apiKey, timeoutMs: 0, idleTimeoutMs: 0 }).code;
        tally.set(key, (tally.get(key) ?? 0) + 1);
      }
      console.log(`${model}  #${i}  ${String(Date.now() - t0).padStart(6)} ms  ${outcome}`);
    }
    console.log(`${model}  summary: ${[...tally].map(([k, v]) => `${k} x${v}`).join(', ')}\n`);
  }
}

function describe(err: unknown, model: string, apiKey: string, redact: (s: string) => string): string {
  if (err instanceof ApiError) {
    const body = parseGoogleError(err.message);
    const quota = (body?.details ?? []).flatMap((d) => d.violations ?? []).map((v) => `${v.quotaId}=${v.quotaValue}`);
    const retry = (body?.details ?? []).find((d) => d.retryDelay)?.retryDelay;
    return redact(`HTTP ${err.status} ${body?.status ?? ''}: ${body?.message ?? err.message}${quota.length ? ` [quota ${quota.join(', ')}]` : ''}${retry ? ` [retry after ${retry}]` : ''}`).slice(0, 400);
  }
  const e = classifyGeminiError(err, { model, apiKey, timeoutMs: 0, idleTimeoutMs: 0 });
  return `${e.code}: ${e.detail ?? e.message}`;
}

void main();
