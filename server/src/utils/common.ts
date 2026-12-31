export interface MongoDuplicateKeyError extends Error {
  code: number;
  keyPattern?: Record<string, unknown>;
}

/**
 * Converts empty or whitespace-only strings to `undefined` so Zod `.optional()`
 * and `.default(...)` handlers apply cleanly to blank inputs.
 */
export function emptyToUndefined(value: unknown): unknown {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
}

/**
 * Type guard for MongoDB E11000 duplicate-key errors.
 */
export function isMongoDuplicateKeyError(
  err: unknown
): err is MongoDuplicateKeyError {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code: unknown }).code === 11000
  );
}

/**
 * Extracts indexed field names from a MongoDB E11000 duplicate-key error.
 */
export function getDuplicateKeyFields(err: MongoDuplicateKeyError): string[] {
  return err.keyPattern ? Object.keys(err.keyPattern) : [];
}

/**
 * Escapes all RegExp metacharacters to prevent regex injection and ReDoS
 * when constructing MongoDB `$regex` search filters from user input.
 */
export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Checks whether an error is a MongoDB E11000 duplicate-key error on a specific field.
 */
export function isDuplicateKeyOnField(err: unknown, field: string): boolean {
  if (!isMongoDuplicateKeyError(err)) {
    return false;
  }
  return getDuplicateKeyFields(err).includes(field);
}
