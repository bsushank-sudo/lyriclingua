import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

// ---------------------------------------------------------------------------
// Safe Prisma client.
// If DATABASE_URL is missing (or the client can't start), the app keeps
// working: lyrics are fetched without cache, AI translations skip the cache,
// and accounts return a clear "unavailable" message instead of crashing.
// Learning progress is never in this database anyway — it lives in the
// browser — so a degraded server is still a fully usable app.
// ---------------------------------------------------------------------------

function createClient(): PrismaClient | null {
  if (!process.env.DATABASE_URL) {
    console.warn(
      '[lyriclingua] DATABASE_URL is not set — running without a database ' +
      '(accounts disabled, lyric/translation caches skipped). ' +
      'The app remains fully usable in guest mode.'
    )
    return null
  }
  try {
    const opts: ConstructorParameters<typeof PrismaClient>[0] =
      process.env.NODE_ENV === 'production' ? undefined : { log: ['query'] }
    return new PrismaClient(opts)
  } catch (err) {
    console.warn(
      '[lyriclingua] The database client could not start — running without it:',
      err instanceof Error ? err.message : err
    )
    return null
  }
}

export const db: PrismaClient | null = globalForPrisma.prisma ?? createClient()

if (process.env.NODE_ENV !== 'production' && db) globalForPrisma.prisma = db
