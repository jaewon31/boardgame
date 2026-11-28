/** One task queue per calculation; closed on completion/cancellation so no ports leak. */
export function createEquityYield() {
  // Native keeps the portable timer path; Node tests can inject a scheduler.
  if (typeof document !== 'undefined' && typeof MessageChannel !== 'undefined') {
    const channel = new MessageChannel();
    let hops = 0;
    let resume: (() => void) | undefined;
    channel.port1.onmessage = () => { const next = resume; resume = undefined; next?.(); };
    return {
      // A timer turn every four slices prevents a continuous posted-message chain
      // from starving timers (including incoming-street simulation under CPU throttling).
      yieldTask: () => ++hops % 4 === 0
        ? new Promise<void>(resolve => setTimeout(resolve, 0))
        : new Promise<void>(resolve => { resume = resolve; channel.port2.postMessage(0); }),
      close: () => { channel.port1.close(); channel.port2.close(); },
    };
  }
  return { yieldTask: () => new Promise<void>(resolve => setTimeout(resolve, 0)), close() {} };
}
