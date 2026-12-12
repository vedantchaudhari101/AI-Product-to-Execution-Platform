/**
 * TEST-ONLY server for browser end-to-end runs when no LLM API key is available.
 * Starts the real app (real MongoDB, real auth, real validation) but injects a scripted LLM provider
 * that returns a fixed PRD after a short delay. Never used by `npm run dev` / `npm start`.
 */
import { connectDatabase } from '../../src/config/db';
import { env } from '../../src/config/env';
import { createApp } from '../../src/app';
import { setLLMProviderOverride } from '../../src/modules/ai/providerFactory';
import { ScriptedProvider, validPrd } from '../fixtures';

async function main() {
  await connectDatabase();
  setLLMProviderOverride(new ScriptedProvider(async () => (await new Promise((r) => setTimeout(r, 3000)), structuredClone(validPrd))));
  createApp().listen(env.PORT, () => console.log(`[e2e] test server with scripted LLM on :${env.PORT}`));
}
void main();
