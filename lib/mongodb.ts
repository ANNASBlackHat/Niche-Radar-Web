import { MongoClient, Db } from 'mongodb';

export class DatabaseNotConfiguredError extends Error {
  constructor(message = 'MONGODB_URI is not configured in server environment secrets.') {
    super(message);
    this.name = 'DatabaseNotConfiguredError';
  }
}

declare global {
  var __yrMongoClientPromise: Promise<MongoClient> | undefined;
}

export function isMongoConfigured(): boolean {
  const uri = process.env.MONGODB_URI?.trim();
  return Boolean(uri && uri.length > 0);
}

export function getMongoDbName(): string {
  return process.env.MONGODB_DB_NAME?.trim() || 'youtube_radar';
}

export async function getMongoClient(): Promise<MongoClient> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new DatabaseNotConfiguredError();
  }

  if (!globalThis.__yrMongoClientPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 5,
      serverSelectionTimeoutMS: 8000,
    });
    globalThis.__yrMongoClientPromise = client.connect().catch((err) => {
      globalThis.__yrMongoClientPromise = undefined;
      throw err;
    });
  }

  return globalThis.__yrMongoClientPromise;
}

export async function getDb(): Promise<Db> {
  const client = await getMongoClient();
  return client.db(getMongoDbName());
}
