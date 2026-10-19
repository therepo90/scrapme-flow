/** Waiting with AbortSignals. */
export class Timing {
  /** setTimeout as a promise; rejects with the signal's reason when aborted. */
  public static sleep(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(signal.reason);
        return;
      }
      const onAbort = (): void => {
        clearTimeout(timer);
        reject(signal?.reason);
      };
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  /**
   * Run `work` with its own AbortSignal that aborts after `timeoutMs` (reason = onTimeout()) or when `parent`
   * aborts. Rejects at that moment even if `work` ignores the signal — a hanging command can't hang the flow.
   */
  public static async withTimeout<T>(
    work: (signal: AbortSignal) => Promise<T>,
    timeoutMs: number,
    onTimeout: () => Error,
    parent?: AbortSignal,
  ): Promise<T> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let onParentAbort: (() => void) | undefined;
    const stopped = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const error = onTimeout();
        controller.abort(error);
        reject(error);
      }, timeoutMs);
      if (parent) {
        onParentAbort = () => {
          controller.abort(parent.reason);
          reject(parent.reason);
        };
        if (parent.aborted) onParentAbort();
        else parent.addEventListener('abort', onParentAbort, { once: true });
      }
    });
    stopped.catch(() => undefined); // handled by the race below; avoid an unhandled rejection after work wins
    try {
      const running = work(controller.signal);
      running.catch(() => undefined); // a timed-out command may still reject later; nobody waits for it any more
      return await Promise.race([running, stopped]);
    } finally {
      clearTimeout(timer);
      if (parent && onParentAbort) parent.removeEventListener('abort', onParentAbort);
    }
  }
}
