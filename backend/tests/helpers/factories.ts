import { randomUUID } from 'node:crypto';
import type { Container } from '../../src/container';
import type { PrismaClient } from '../../src/generated/prisma/client';
import type { Event } from '../../src/types/event';
import type { Role } from '../../src/types/user';

/** An instant relative to the real clock, which is what the running app uses in tests. */
export function hoursFromNow(hours: number): Date {
  return new Date(Date.now() + hours * 60 * 60 * 1000);
}

export interface TestUser {
  id: string;
  token: string;
}

/**
 * Inserts a user straight into the database and signs a token for it. Skipping the register
 * and login endpoints keeps these tests about events, and the password never matters here.
 */
export async function createUserWithToken(
  prisma: PrismaClient,
  container: Container,
  role: Role,
): Promise<TestUser> {
  const user = await prisma.user.create({
    data: {
      name: role === 'ADMIN' ? 'Admin' : 'Akash',
      email: `${role.toLowerCase()}-${randomUUID()}@example.com`,
      passwordHash: 'not-a-real-hash',
      role,
    },
  });
  return { id: user.id, token: container.tokens.sign(user).token };
}

let eventCounter = 0;

/** Inserts an event directly, so tests can create ones the API would refuse (e.g. started). */
export async function insertEvent(
  prisma: PrismaClient,
  overrides: Partial<Event> = {},
): Promise<Event> {
  eventCounter += 1;
  return prisma.event.create({
    data: {
      code: `TEST-${eventCounter}`,
      name: 'Rock Night',
      venue: 'Jio World Garden, Mumbai',
      category: 'CONCERT',
      startsAt: hoursFromNow(48),
      ticketPriceInPaise: 149900,
      totalSeats: 100,
      seatsAvailable: 100,
      ...overrides,
    },
  });
}

export async function insertBooking(
  prisma: PrismaClient,
  options: {
    userId: string;
    eventId: string;
    status?: 'CONFIRMED' | 'CANCELLED';
    tickets?: number;
    bookedAt?: Date;
  },
) {
  const { userId, eventId, status = 'CONFIRMED', tickets = 1, bookedAt } = options;
  return prisma.booking.create({
    data: {
      bookingReference: `EB-${randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase()}`,
      userId,
      eventId,
      tickets,
      unitPriceInPaise: 149900,
      totalPriceInPaise: 149900 * tickets,
      status,
      ...(bookedAt && { bookedAt }),
      cancelledAt: status === 'CANCELLED' ? new Date() : null,
    },
  });
}
