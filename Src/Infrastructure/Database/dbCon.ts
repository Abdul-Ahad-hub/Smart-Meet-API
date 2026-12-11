import { PrismaClient } from "@prisma/client";

declare global {
  var prisma: PrismaClient | undefined;
}

function getNormalizedDatabaseUrl(): string | undefined {
  const raw = process.env.DATABASE_URL;
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.hostname.includes("-pooler") && !parsed.searchParams.has("pgbouncer")) {
      parsed.searchParams.set("pgbouncer", "true");
    }
    if (!parsed.searchParams.has("connect_timeout")) {
      parsed.searchParams.set("connect_timeout", "30");
    }
    return parsed.toString();
  } catch {
    return raw;
  }
}

function isTransientDbError(err: any): boolean {
  const code = err?.code;
  if (code === "P1001" || code === "P1017" || code === "P2024") return true;
  const msg = String(err?.message || "");
  return /Can't reach database server|Connection closed/i.test(msg);
}

class PostSQLClient {
  private static postSql: PrismaClient;

  private constructor() {}

  public static getClient(): PrismaClient {
    if (!global.prisma) {
      const url = getNormalizedDatabaseUrl();
      const baseClient = new PrismaClient({
        ...(url ? { datasources: { PostSQLDB: { url } } } : {}),
        log: ["error", "warn"],
      });

      const extended = baseClient.$extends({
        query: {
          $allModels: {
            async $allOperations({ args, query }: any) {
              const maxRetries = 2;
              for (let attempt = 0; ; attempt++) {
                try {
                  return await query(args);
                } catch (err) {
                  if (attempt < maxRetries && isTransientDbError(err)) {
                    await new Promise((res) => setTimeout(res, 800));
                    continue;
                  }
                  throw err;
                }
              }
            },
          },
        },
      });

      global.prisma = extended as unknown as PrismaClient;
    }
    this.postSql = global.prisma;
    return this.postSql;
  }

  public static async connectWithRetry(retries = 5): Promise<void> {
    const prisma = this.getClient();

    while (retries) {
      try {
        await prisma.$connect();
        await prisma.$queryRaw`SELECT 1`;
        break;
      } catch (err: any) {
        retries--;
        console.warn(
          `Database connection attempt failed (${retries} retries left):`,
          err?.message || "Connection error"
        );
        if (!retries) throw err;
        await new Promise((res) => setTimeout(res, 2000));
      }
    }
  }

  public static async closeConnection(): Promise<void> {
    if (global.prisma) {
      await global.prisma.$disconnect();
      global.prisma = undefined;
    }
  }
}

export default PostSQLClient;