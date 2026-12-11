import type { NewUser, UserRepository } from '../UserRepository';
import type { User } from '../../types/user';
import type { PrismaClient } from '../../generated/prisma/client';

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly prisma: PrismaClient) {}

  // SKELETON: stores the row but does not translate a duplicate email, so the raw
  // Prisma error escapes. Replaced in the GREEN commit.
  async create(data: NewUser): Promise<User> {
    return this.prisma.user.create({ data });
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }
}
