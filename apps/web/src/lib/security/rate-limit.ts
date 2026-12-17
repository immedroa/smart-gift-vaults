import type { NextRequest } from "next/server";

interface Bucket {
  timestamps: number[];
}

const globalRateLimit = globalThis as unknown as {
  __giftVaultRateLimit?: Map<string, Bucket>;
};

function getBuckets(): Map<string, Bucket> {
  if (!globalRateLimit.__giftVaultRateLimit) {
    globalRateLimit.__giftVaultRateLimit = new Map();
  }
  return globalRateLimit.__giftVaultRateLimit;
}

export function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local";
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function checkRateLimit(
  request: NextRequest,
  opts: { key: string; limit: number; windowMs: number }
): RateLimitResult {
  const ip = getClientIp(request);
  const bucketKey = `${opts.key}:${ip}`;
  const now = Date.now();
  const cutoff = now - opts.windowMs;

  const buckets = getBuckets();
  const bucket = buckets.get(bucketKey) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

  if (bucket.timestamps.length >= opts.limit) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + opts.windowMs - now) / 1000)
    );
    buckets.set(bucketKey, bucket);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  bucket.timestamps.push(now);
  buckets.set(bucketKey, bucket);
  return {
    allowed: true,
    remaining: Math.max(0, opts.limit - bucket.timestamps.length),
    retryAfterSeconds: 0,
  };
}
