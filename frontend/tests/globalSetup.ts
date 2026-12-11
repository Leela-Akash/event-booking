/**
 * Runs once in the main process before any test worker starts, so every worker inherits it.
 * A fixed zone makes "local time" the same on a laptop in London and on a CI runner in UTC.
 */
export default function setup(): void {
  process.env.TZ = 'Asia/Kolkata';
}
