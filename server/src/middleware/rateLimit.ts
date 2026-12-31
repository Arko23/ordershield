import type { NextFunction, Request, RequestHandler, Response } from "express";
import { AppError } from "../utils/errors";

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const MAX_BUCKETS_BEFORE_PRUNE = 1000;

/**
 * Lightweight in-memory fixed-window rate limiter keyed per authenticated
 * user (`req.auth.userId`) with IP fallback.
 */
export function createRateLimiter(options: RateLimiterOptions): RequestHandler {
  const buckets = new Map<string, RateLimitBucket>();

  function pruneExpired(now: number): void {
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    if (buckets.size >= MAX_BUCKETS_BEFORE_PRUNE) {
      pruneExpired(now);
    }

    const identity = req.auth?.userId ?? req.ip ?? "anonymous";
    const key = `${options.keyPrefix}:${identity}`;
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      buckets.set(key, {
        count: 1,
        resetAt: now + options.windowMs,
      });
      next();
      return;
    }

    if (existing.count >= options.maxRequests) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((existing.resetAt - now) / 1000)
      );
      res.setHeader("Retry-After", String(retryAfterSeconds));
      next(
        new AppError(
          429,
          "RATE_LIMITED",
          "Too many requests. Please try again later."
        )
      );
      return;
    }

    existing.count += 1;
    next();
  };
}
