import "dotenv/config";
import { z } from "zod";
import { emptyToUndefined } from "../utils/common";

const optionalNonEmptyString = z.preprocess(
  emptyToUndefined,
  z.string().trim().min(1).optional()
);

const envSchema = z
  .object({
    PORT: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(65535).default(5000)
    ),
    NODE_ENV: z.preprocess(
      emptyToUndefined,
      z.enum(["development", "production", "test"]).default("development")
    ),
    CLIENT_ORIGIN: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .trim()
        .min(1)
        .default("http://localhost:3000")
        .refine((origin) => origin !== "*", {
          message:
            "CLIENT_ORIGIN cannot be '*' when CORS credentials are enabled",
        })
    ),
    MONGODB_URI: z.string().trim().min(1, "MONGODB_URI is required"),
    FIREBASE_PROJECT_ID: optionalNonEmptyString,
    FIREBASE_CLIENT_EMAIL: optionalNonEmptyString,
    FIREBASE_PRIVATE_KEY: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .min(1)
        .transform((raw) => raw.replace(/\\n/g, "\n"))
        .optional()
    ),
    GOOGLE_APPLICATION_CREDENTIALS: optionalNonEmptyString,
    SUPER_ADMIN_EMAILS: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .optional()
        .transform((raw): string[] => {
          if (!raw) {
            return [];
          }
          const normalized = raw
            .split(",")
            .map((entry) => entry.trim().toLowerCase())
            .filter((entry) => entry.length > 0);
          return Array.from(new Set(normalized));
        })
    ),
    GEMINI_API_KEY: optionalNonEmptyString,
    GEMINI_MODEL: optionalNonEmptyString,
  })
  .superRefine((data, ctx) => {
    const hasServiceAccountPath = Boolean(data.GOOGLE_APPLICATION_CREDENTIALS);
    const hasProjectId = Boolean(data.FIREBASE_PROJECT_ID);
    const hasClientEmail = Boolean(data.FIREBASE_CLIENT_EMAIL);
    const hasPrivateKey = Boolean(data.FIREBASE_PRIVATE_KEY);
    const hasAllInlineCreds = hasProjectId && hasClientEmail && hasPrivateKey;

    if (!hasServiceAccountPath && !hasAllInlineCreds) {
      if (!hasProjectId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["FIREBASE_PROJECT_ID"],
          message:
            "Required when GOOGLE_APPLICATION_CREDENTIALS is not configured",
        });
      }
      if (!hasClientEmail) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["FIREBASE_CLIENT_EMAIL"],
          message:
            "Required when GOOGLE_APPLICATION_CREDENTIALS is not configured",
        });
      }
      if (!hasPrivateKey) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["FIREBASE_PRIVATE_KEY"],
          message:
            "Required when GOOGLE_APPLICATION_CREDENTIALS is not configured",
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

let cachedEnv: Env | null = null;

/**
 * Validates process.env against the Zod schema and caches the typed result.
 * Never includes raw environment values in error messages to prevent secret leakage.
 */
export function getEnv(): Env {
  if (cachedEnv) {
    return cachedEnv;
  }

  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const formattedIssues = parsed.error.issues.map((issue) => {
      const key = issue.path.length > 0 ? issue.path.join(".") : "ENV";
      return `  - ${key}: ${issue.message}`;
    });

    throw new Error(
      `Invalid server environment configuration:\n${formattedIssues.join("\n")}`
    );
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}
