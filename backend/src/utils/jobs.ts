import { logger } from '../config/logger';

/**
 * Minimal in-process background job runner for Phase 1 (PRD generation).
 * Its interface (enqueue a named async job) is intentionally small so Phase 2 can swap it for
 * a RabbitMQ/BullMQ-backed queue without touching callers.
 */
const running = new Set<Promise<void>>();

export function enqueue(name: string, job: () => Promise<void>): void {
  const p = (async () => {
    try {
      await job();
    } catch (err) {
      logger.error({ err, job: name }, 'Background job failed');
    }
  })();
  running.add(p);
  void p.finally(() => running.delete(p));
}

/** Waits for all in-flight jobs. Used by tests and graceful shutdown. */
export async function drainJobs(): Promise<void> {
  while (running.size) await Promise.all([...running]);
}
