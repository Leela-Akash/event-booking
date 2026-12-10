/** Temporary marker used by TDD skeletons. Every call site is removed when its feature is implemented. */
export function notImplemented(feature: string, ...args: unknown[]): never {
  throw new Error(`Not implemented: ${feature} (called with ${args.length} argument(s))`);
}
