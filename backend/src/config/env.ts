import 'dotenv/config';
import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1).default('mongodb://localhost:27017/ai_platform'),
  FRONTEND_URL: z.string().url().default('http://localhost:5173'),
  BACKEND_URL: z.string().url().default('http://localhost:4000'),
  CORS_ORIGINS: z.string().optional(),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),

  GOOGLE_CLIENT_ID: z.string().optional().default(''),

  // Optional: when unset, Gemini is used if GEMINI_API_KEY is set, otherwise AI is off ("none").
  LLM_PROVIDER: z.enum(['gemini', 'anthropic', 'openai', 'none']).optional(),
  LLM_API_KEY: z.string().optional().default(''),
  LLM_MODEL: z.string().optional().default(''),
  LLM_BASE_URL: z.string().optional().default(''),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(300000),
  LLM_MAX_TOKENS: z.coerce.number().int().positive().default(16000),

  // Gemini (@google/genai). The key is read only here, on the server.
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().optional().default(''),
  // Gemini thinking tokens count toward this limit, so it is higher than LLM_MAX_TOKENS.
  GEMINI_MAX_OUTPUT_TOKENS: z.coerce.number().int().positive().default(65536),
  // Reliability (see gemini.service.ts). LLM_TIMEOUT_MS is the deadline for one attempt.
  // Tried in order when GEMINI_MODEL is overloaded (503) or out of quota. Set to empty to disable.
  GEMINI_FALLBACK_MODELS: z.string().default('gemini-3.6-flash,gemini-3.5-flash-lite'),
  GEMINI_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(4),
  GEMINI_STREAM_IDLE_TIMEOUT_MS: z.coerce.number().int().positive().default(120000),
  // All attempts and backoff waits together. Defaults to 2 x LLM_TIMEOUT_MS.
  GEMINI_TOTAL_TIMEOUT_MS: z.coerce.number().int().positive().optional(),
  GEMINI_RETRY_BASE_DELAY_MS: z.coerce.number().int().positive().default(2000),
  GEMINI_RETRY_MAX_DELAY_MS: z.coerce.number().int().positive().default(30000),

  // Uploaded requirement documents. Stored outside any web root under random names; never served.
  UPLOAD_DIR: z.string().default('uploads'),
  MAX_UPLOAD_MB: z.coerce.number().positive().max(50).default(10),
  MAX_DOCUMENTS_PER_PROJECT: z.coerce.number().int().positive().default(10),

  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  // Fail fast at boot with a readable message; never print secret values.
  const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
  throw new Error(`Invalid environment configuration:\n${issues}`);
}

// The .env.example placeholder counts as "no key", so copying the example unchanged keeps AI off.
const GEMINI_KEY_PLACEHOLDER = 'your-gemini-api-key-here';
const data = { ...parsed.data, GEMINI_API_KEY: parsed.data.GEMINI_API_KEY === GEMINI_KEY_PLACEHOLDER ? '' : parsed.data.GEMINI_API_KEY };
export const env = {
  ...data,
  LLM_PROVIDER: data.LLM_PROVIDER ?? (data.GEMINI_API_KEY ? 'gemini' : 'none'),
  GEMINI_TOTAL_TIMEOUT_MS: data.GEMINI_TOTAL_TIMEOUT_MS ?? data.LLM_TIMEOUT_MS * 2,
};
export const isProd = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
export const corsOrigins = (env.CORS_ORIGINS ?? env.FRONTEND_URL)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
