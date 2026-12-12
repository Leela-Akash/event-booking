/**
 * The one clock every countdown on the page listens to, so twenty cards do not mean twenty
 * timers. It starts with the first listener and stops with the last.
 * Skeleton: never ticks.
 */
export function subscribeToTicker(listener: () => void): () => void {
  void listener;
  return () => undefined;
}
