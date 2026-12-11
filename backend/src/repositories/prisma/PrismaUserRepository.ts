import { Prisma, type PrismaClient } from '../../generated/prisma/client';
import type { User } from '../../types/user';
import { DuplicateEmailError, type NewUser, type UserRepository } from '../UserRepository';

interface UniqueViolationMeta {
  target?: string | string[];
  driverAdapterError?: {
    cause?: { constraint?: { index?: string; fields?: string[] } };
  };
}

/**
 * True only for a unique violation on the email column. The pg driver adapter reports the
 * constraint under driverAdapterError rather than meta.target, so both shapes are read.
 * Any other P2002 is not claimed, so it cannot be mislabelled as "email already taken".
 */
function isEmailUniqueViolation(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return false;
  }
  const meta = error.meta as UniqueViolationMeta | undefined;
  const constraint = meta?.driverAdapterError?.cause?.constraint;
  const target = meta?.target;
  const names = [
    ...(Array.isArray(target) ? target : target ? [target] : []),
    constraint?.index,
    ...(constraint?.fields ?? []),
  ];
  return names.some((name) => typeof name === 'string' && name.includes('email'));
}

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(data: NewUser): Promise<User> {
    try {
      return await this.prisma.user.create({ data });
    } catch (error) {
      if (isEmailUniqueViolation(error)) {
        throw new DuplicateEmailError();
      }
      throw error;
    }
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }
}
