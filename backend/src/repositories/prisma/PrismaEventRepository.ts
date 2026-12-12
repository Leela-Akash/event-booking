import { Prisma, type PrismaClient } from '../../generated/prisma/client';
import { MAX_TOTAL_SEATS, type Event } from '../../types/event';
import {
  DuplicateEventCodeError,
  EventHasBookingsError,
  type EventChanges,
  type EventPage,
  type EventRepository,
  type EventSearch,
  type NewEvent,
} from '../EventRepository';
import type { Tx } from '../TransactionRunner';
import { clientFor } from './PrismaTransactionRunner';

interface DriverErrorMeta {
  target?: string | string[];
  driverAdapterError?: {
    cause?: { originalCode?: string; constraint?: { index?: string; fields?: string[] } };
  };
}

function metaOf(error: unknown): DriverErrorMeta | undefined {
  return error instanceof Prisma.PrismaClientKnownRequestError
    ? (error.meta as DriverErrorMeta | undefined)
    : undefined;
}

/**
 * True only for a unique violation on the code column. The pg driver adapter reports the
 * constraint under driverAdapterError rather than meta.target, so both shapes are read.
 */
function isCodeUniqueViolation(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return false;
  }
  const meta = metaOf(error);
  const constraint = meta?.driverAdapterError?.cause?.constraint;
  const target = meta?.target;
  const names = [
    ...(Array.isArray(target) ? target : target ? [target] : []),
    constraint?.index,
    ...(constraint?.fields ?? []),
  ];
  return names.some((name) => typeof name === 'string' && name.includes('code'));
}

// A booking still references the event. Prisma reports P2003; the SQLSTATE 23503 is the
// same fact as the driver sees it.
function isForeignKeyViolation(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  return (
    error.code === 'P2003' || metaOf(error)?.driverAdapterError?.cause?.originalCode === '23503'
  );
}

function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';
}

// Prisma's contains passes the text to ILIKE unescaped, so a typed % or _ would act as a
// wildcard and match everything. A backslash makes each of them an ordinary character.
function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (character) => `\\${character}`);
}

function buildWhere({ startsAfter, filters }: EventSearch): Prisma.EventWhereInput {
  const { name, venue, category, from, to, minPrice, maxPrice } = filters;
  const startsAt: Prisma.DateTimeFilter = {};
  if (startsAfter) startsAt.gt = startsAfter;
  if (from) startsAt.gte = from;
  if (to) startsAt.lte = to;

  const price: Prisma.IntFilter = {};
  if (minPrice !== undefined) price.gte = minPrice;
  if (maxPrice !== undefined) price.lte = maxPrice;

  return {
    ...(Object.keys(startsAt).length > 0 && { startsAt }),
    ...(Object.keys(price).length > 0 && { ticketPriceInPaise: price }),
    ...(category && { category }),
    ...(name && { name: { contains: escapeLike(name), mode: 'insensitive' } }),
    ...(venue && { venue: { contains: escapeLike(venue), mode: 'insensitive' } }),
  };
}

export class PrismaEventRepository implements EventRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(data: NewEvent): Promise<Event> {
    try {
      return await this.prisma.event.create({ data });
    } catch (error) {
      if (isCodeUniqueViolation(error)) throw new DuplicateEventCodeError();
      throw error;
    }
  }

  async update(id: string, changes: EventChanges, now: Date): Promise<Event | null> {
    try {
      // ONE UPDATE ... RETURNING: "exists and has not started" is decided and applied together,
      // so an event that starts between the service's lookup and this statement is not edited.
      return await this.prisma.event.update({
        where: { id, startsAt: { gt: now } },
        data: changes,
      });
    } catch (error) {
      // No row matched: missing, or started. The service says which.
      if (isRecordNotFound(error)) return null;
      if (isCodeUniqueViolation(error)) throw new DuplicateEventCodeError();
      throw error;
    }
  }

  async findById(id: string, tx?: Tx): Promise<Event | null> {
    return clientFor(this.prisma, tx).event.findUnique({ where: { id } });
  }

  async reserveSeats(id: string, tickets: number, now: Date, tx?: Tx): Promise<boolean> {
    // ONE statement: "enough seats left AND not started" is decided and applied together, so
    // two buyers cannot both take the last seat. A competing transaction waits on the row
    // lock, then re-checks the condition against the committed result and matches nothing.
    const result = await clientFor(this.prisma, tx).event.updateMany({
      where: { id, seatsAvailable: { gte: tickets }, startsAt: { gt: now } },
      // updateMany skips @updatedAt, so it is set by hand.
      data: { seatsAvailable: { decrement: tickets }, updatedAt: now },
    });
    return result.count === 1;
  }

  async restoreSeats(id: string, tickets: number, now: Date, tx?: Tx): Promise<void> {
    // An atomic increment, never read-then-write, so concurrent cancels on the same event
    // cannot lose each other's seats. The CHECK seats_available <= total_seats is the backstop.
    await clientFor(this.prisma, tx).event.update({
      where: { id },
      data: { seatsAvailable: { increment: tickets }, updatedAt: now },
    });
  }

  async addSeats(id: string, seats: number, now: Date): Promise<Event | null> {
    try {
      // ONE UPDATE ... RETURNING: "exists, not started, room under the limit" is decided and
      // applied together. A competing addition waits on the row lock, then re-checks the new
      // total, so two additions cannot both fit into the same headroom.
      return await this.prisma.event.update({
        where: { id, startsAt: { gt: now }, totalSeats: { lte: MAX_TOTAL_SEATS - seats } },
        data: { totalSeats: { increment: seats }, seatsAvailable: { increment: seats } },
      });
    } catch (error) {
      // No row matched: missing, started, or over the limit. The service says which.
      if (isRecordNotFound(error)) return null;
      throw error;
    }
  }

  async hasBookings(id: string): Promise<boolean> {
    const booking = await this.prisma.booking.findFirst({
      where: { eventId: id },
      select: { id: true },
    });
    return booking !== null;
  }

  async delete(id: string): Promise<void> {
    try {
      await this.prisma.event.delete({ where: { id } });
    } catch (error) {
      if (isForeignKeyViolation(error)) throw new EventHasBookingsError();
      // Already gone: the outcome the caller wanted.
      if (isRecordNotFound(error)) return;
      throw error;
    }
  }

  async search(query: EventSearch): Promise<EventPage> {
    const where = buildWhere(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.event.findMany({
        where,
        // The id breaks ties, so events starting together never move between pages.
        orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.event.count({ where }),
    ]);
    return { items, total };
  }
}
