import type { PGlite } from "@electric-sql/pglite";
export const supabaseDir: string;
export function migrationFiles(): string[];
export function buildCleanDb(): Promise<PGlite>;
