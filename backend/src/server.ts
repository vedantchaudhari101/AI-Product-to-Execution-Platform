import { env } from './config/env';
import { logger } from './config/logger';
import { connectDatabase, disconnectDatabase } from './config/db';
import { createApp } from './app';
import { drainJobs } from './utils/jobs';
import { backfillContentIndexes, recoverStaleGenerations } from './modules/requirements/prd.service';
import { getAIStatus } from './modules/ai/providerFactory';

async function main() {
  await connectDatabase();
  await recoverStaleGenerations();
  await backfillContentIndexes();
  const ai = getAIStatus();
  if (!ai.configured) logger.warn('LLM provider not configured: PRD generation will return 503 until GEMINI_API_KEY (or LLM_PROVIDER/LLM_API_KEY) is set');
  else logger.info({ provider: ai.provider, model: ai.model }, 'LLM provider configured');

  const server = createApp().listen(env.PORT, () => logger.info(`API listening on :${env.PORT}`));

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Shutting down');
    server.close();
    await drainJobs();
    await disconnectDatabase();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((err) => {
  logger.fatal({ err }, 'Failed to start');
  process.exit(1);
});
