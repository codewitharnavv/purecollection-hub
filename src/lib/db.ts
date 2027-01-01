import postgres from 'postgres';

declare global {
  // eslint-disable-next-line no-var
  var __pg: ReturnType<typeof postgres> | undefined;
}

export const sql =
  globalThis.__pg ??
  postgres(process.env.DATABASE_URL || '', {
    max: 10,
    prepare: false,
    onnotice: () => {}, // silence NOTICE noise in server logs
  });

if (process.env.NODE_ENV !== 'production') globalThis.__pg = sql;

/** Thrown by guarded transitions when 0 rows updated (race/lost condition). */
export class ConflictError extends Error {
  constructor(message = 'State changed, please retry.') {
    super(message);
    this.name = 'ConflictError';
  }
}
