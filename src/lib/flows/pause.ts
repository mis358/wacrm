const DOCUMENT_PAUSE_MS = 5_000;

/** Gives WhatsApp time to deliver a document before the next message. */
export function pauseAfterDocument(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, DOCUMENT_PAUSE_MS));
}
