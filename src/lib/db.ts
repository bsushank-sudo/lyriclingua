import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

// Query logging is handy in development, silenced in production.
const prismaOptions: ConstructorParameters<typeof PrismaClient>[0] =
  process.env.NODE_ENV === 'production' ? undefined : { log: ['query'] }

export const db = globalForPrisma.prisma ?? new PrismaClient(prismaOptions)

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db