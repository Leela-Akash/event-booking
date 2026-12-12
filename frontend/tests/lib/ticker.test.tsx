import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { subscribeToTicker } from '../../src/lib/ticker';
import { useCountdown } from '../../src/lib/useCountdown';
import { useEventStatus } from '../../src/lib/useEventStatus';
import { useNow } from '../../src/lib/useNow';
import { afterNow, makeEvent, NOW } from '../msw/factories';

const SECOND = 1000;
const MINUTE = 60 * SECOND;

// These tests control time themselves: every timer is fake, and the clock is the fixed NOW.
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

describe('the shared ticker', () => {
  it('does not run until someone listens', () => {
    const before = vi.getTimerCount();

    subscribeToTicker(() => undefined)();

    expect(vi.getTimerCount()).toBe(before);
  });

  it('tells a listener once a second, and not before', () => {
    const listener = vi.fn();
    const stop = subscribeToTicker(listener);

    vi.advanceTimersByTime(999);
    expect(listener).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(listener).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(3 * SECOND);
    expect(listener).toHaveBeenCalledTimes(4);

    stop();
  });

  it('runs one timer however many listen', () => {
    const before = vi.getTimerCount();
    const stops = Array.from({ length: 25 }, () => subscribeToTicker(() => undefined));

    expect(vi.getTimerCount()).toBe(before + 1);

    stops.forEach((stop) => stop());
  });

  it('tells every listener on each tick', () => {
    const first = vi.fn();
    const second = vi.fn();
    const stopFirst = subscribeToTicker(first);
    const stopSecond = subscribeToTicker(second);

    vi.advanceTimersByTime(2 * SECOND);

    expect(first).toHaveBeenCalledTimes(2);
    expect(second).toHaveBeenCalledTimes(2);
    stopFirst();
    stopSecond();
  });

  it('keeps going for the others when one stops, and stops when the last does', () => {
    const before = vi.getTimerCount();
    const staying = vi.fn();
    const leaving = vi.fn();
    const stopStaying = subscribeToTicker(staying);
    const stopLeaving = subscribeToTicker(leaving);

    stopLeaving();
    vi.advanceTimersByTime(SECOND);

    expect(leaving).not.toHaveBeenCalled();
    expect(staying).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(before + 1);

    stopStaying();
    expect(vi.getTimerCount()).toBe(before);
  });

  it('is not confused by a listener that stops twice', () => {
    const before = vi.getTimerCount();
    const staying = vi.fn();
    const stopStaying = subscribeToTicker(staying);
    const stopLeaving = subscribeToTicker(() => undefined);

    stopLeaving();
    stopLeaving();
    vi.advanceTimersByTime(SECOND);

    expect(staying).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(before + 1);
    stopStaying();
    expect(vi.getTimerCount()).toBe(before);
  });

  it('starts again for a listener that comes after everyone left', () => {
    const before = vi.getTimerCount();
    subscribeToTicker(() => undefined)();
    const listener = vi.fn();

    const stop = subscribeToTicker(listener);
    vi.advanceTimersByTime(SECOND);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(before + 1);
    stop();
  });
});

describe('useNow', () => {
  it('is the current time, and moves on a second at a time', () => {
    const { result } = renderHook(() => useNow());
    expect(result.current).toBe(NOW.getTime());

    advance(SECOND);
    expect(result.current).toBe(NOW.getTime() + SECOND);
    advance(2 * SECOND);
    expect(result.current).toBe(NOW.getTime() + 3 * SECOND);
  });

  it('stops its timer when the component goes away', () => {
    const before = vi.getTimerCount();
    const { unmount } = renderHook(() => useNow());
    expect(vi.getTimerCount()).toBe(before + 1);

    unmount();

    expect(vi.getTimerCount()).toBe(before);
  });
});

describe('useCountdown', () => {
  it('starts with the time left, in the short style', () => {
    const { result } = renderHook(() =>
      useCountdown(afterNow(2 * 24 * 60 * MINUTE + 4 * 60 * MINUTE + 30 * MINUTE)),
    );

    expect(result.current).toEqual({ label: '2d 4h', started: false });
  });

  it('can be asked for the long style', () => {
    const { result } = renderHook(() =>
      useCountdown(afterNow(2 * 24 * 60 * MINUTE + 4 * 60 * MINUTE), 'long'),
    );

    expect(result.current.label).toBe('2 days 4 hours');
  });

  it('counts down as time passes', () => {
    const { result } = renderHook(() => useCountdown(afterNow(90 * MINUTE + 30 * SECOND)));
    expect(result.current.label).toBe('1h 30m');

    advance(31 * SECOND);
    expect(result.current.label).toBe('1h 29m');
    advance(29 * MINUTE);
    expect(result.current.label).toBe('1h');
    advance(MINUTE);
    expect(result.current.label).toBe('59m');
  });

  it('goes from "Starting soon" to "Event started", and says the event has started', () => {
    const { result } = renderHook(() => useCountdown(afterNow(3 * SECOND)));
    expect(result.current).toEqual({ label: 'Starting soon', started: false });

    advance(2 * SECOND);
    expect(result.current).toEqual({ label: 'Starting soon', started: false });
    advance(SECOND);
    expect(result.current).toEqual({ label: 'Event started', started: true });
  });

  it('is already started for an event in the past', () => {
    const { result } = renderHook(() => useCountdown(afterNow(-MINUTE)));

    expect(result.current).toEqual({ label: 'Event started', started: true });
  });

  it('renders again only when the words change, not on every tick', () => {
    let renders = 0;
    renderHook(() => {
      renders += 1;
      return useCountdown(afterNow(90 * MINUTE + 30 * SECOND));
    });
    expect(renders).toBe(1);

    advance(30 * SECOND);
    expect(renders).toBe(1);

    advance(SECOND);
    expect(renders).toBe(2);
  });

  it('follows a new start time', () => {
    const { result, rerender } = renderHook(({ startsAt }) => useCountdown(startsAt), {
      initialProps: { startsAt: afterNow(45 * MINUTE) },
    });
    expect(result.current.label).toBe('45m');

    rerender({ startsAt: afterNow(5 * 60 * MINUTE + 10 * MINUTE) });

    expect(result.current.label).toBe('5h 10m');
  });

  it('clears its timer when the component goes away', () => {
    const before = vi.getTimerCount();
    const { unmount } = renderHook(() => useCountdown(afterNow(45 * MINUTE)));
    expect(vi.getTimerCount()).toBe(before + 1);

    unmount();

    expect(vi.getTimerCount()).toBe(before);
  });

  it('shares one timer between all the cards on a page', () => {
    const before = vi.getTimerCount();
    const mounted = Array.from({ length: 20 }, (_, i) =>
      renderHook(() => useCountdown(afterNow((i + 1) * 60 * MINUTE))),
    );

    expect(vi.getTimerCount()).toBe(before + 1);

    mounted.forEach(({ unmount }) => unmount());
    expect(vi.getTimerCount()).toBe(before);
  });
});

describe('useEventStatus', () => {
  it('starts with the status of the event now', () => {
    const { result } = renderHook(() =>
      useEventStatus(makeEvent({ startsAt: afterNow(MINUTE), seatsAvailable: 500 })),
    );

    expect(result.current).toBe('available');
  });

  it('turns to "started" the moment the event begins, without anyone reloading', () => {
    const event = makeEvent({ startsAt: afterNow(5 * SECOND) });
    const { result } = renderHook(() => useEventStatus(event));
    expect(result.current).toBe('available');

    advance(4 * SECOND);
    expect(result.current).toBe('available');
    advance(SECOND);
    expect(result.current).toBe('started');
  });

  it('follows the seats when the event is given new numbers', () => {
    const event = makeEvent({ startsAt: afterNow(MINUTE), totalSeats: 500, seatsAvailable: 400 });
    const { result, rerender } = renderHook(({ current }) => useEventStatus(current), {
      initialProps: { current: event },
    });
    expect(result.current).toBe('available');

    rerender({ current: { ...event, seatsAvailable: 8 } });
    expect(result.current).toBe('low');
    rerender({ current: { ...event, seatsAvailable: 0 } });
    expect(result.current).toBe('soldout');
  });

  it('clears its timer when the component goes away', () => {
    const before = vi.getTimerCount();
    const { unmount } = renderHook(() => useEventStatus(makeEvent()));

    unmount();

    expect(vi.getTimerCount()).toBe(before);
  });
});
