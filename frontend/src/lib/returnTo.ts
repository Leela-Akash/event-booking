/**
 * What the guards remember about where a visitor was going, as the router state to carry along
 * when they move between the login and register pages. Only that: other state (such as the
 * "account created" flag) belongs to the page it was set for and is not passed on.
 */
export function keepReturnTo(state: unknown): { from: unknown } | undefined {
  const from = (state as { from?: unknown } | null)?.from;
  return from === undefined ? undefined : { from };
}
