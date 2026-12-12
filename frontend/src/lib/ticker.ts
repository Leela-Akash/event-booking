const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

/**
 * The one clock every countdown on the page listens to, so twenty cards do not mean twenty
 * timers. It starts with the first listener and stops with the last. Returns a function that
 * stops listening; calling it twice is harmless.
 */
export function subscribeToTicker(listener: () => void): () => void {
  // Its own entry, so the same function subscribed twice is two listeners, and stopping one is not the other.
  const entry = () => listener();
  listeners.add(entry);
  timer ??= setInterval(() => {
    for (const each of [...listeners]) each();
  }, 1000);

  return () => {
    listeners.delete(entry);
    if (listeners.size === 0 && timer !== undefined) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}
