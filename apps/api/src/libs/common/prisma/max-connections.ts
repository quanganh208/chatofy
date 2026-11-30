/** `SHOW max_connections` through any Prisma client. */
export async function readMaxConnections(client: {
  $queryRawUnsafe<T>(query: string): Promise<T>;
}): Promise<number> {
  const rows = await client.$queryRawUnsafe<{ max_connections: string }[]>(
    'SHOW max_connections',
  );
  const value = Number(rows[0]?.max_connections);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(
      `unreadable max_connections: ${String(rows[0]?.max_connections)}`,
    );
  }
  return value;
}
