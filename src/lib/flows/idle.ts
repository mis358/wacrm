import { after } from "next/server";

const MAX_SECONDS = 300;

/**
 * Runs `task` after a wait. Handed to `after()` so the runtime keeps the
 * request alive for it; outside a request it simply runs on its own. Lost
 * if the server restarts meanwhile, so use it only for optional steps.
 */
export function whenIdle(seconds: number, task: () => Promise<void>): void {
  const job = async () => {
    await new Promise((resolve) => setTimeout(resolve, Math.min(seconds, MAX_SECONDS) * 1000));
    try {
      await task();
    } catch (err) {
      console.error("[flows] idle step failed:", err instanceof Error ? err.message : err);
    }
  };
  try {
    after(job);
  } catch {
    void job();
  }
}
