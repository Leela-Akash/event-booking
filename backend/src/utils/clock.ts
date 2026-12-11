/** Services take the current time from an injected clock, never from new Date(). */
export type Clock = () => Date;

export const systemClock: Clock = () => new Date();
