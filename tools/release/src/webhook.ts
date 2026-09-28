// Release webhook: tells the platform that a signed release exists (architecture §6.2–6.3).
//
//   POST <url>
//   Content-Type: application/json
//   X-WTC-Timestamp: <unix seconds>
//   X-WTC-Signature: sha256=<hex HMAC-SHA256(secret, "<timestamp>.<raw body>")>
//   {"tag":"ratings-2026-10-15","bundle_url":"https://…/bundle.json","sha256":"<hex>"}
//
// The timestamp is inside the MAC so a captured request cannot be replayed later with a fresh
// timestamp; the receiver rejects timestamps outside its tolerance window.
import { createHmac, timingSafeEqual } from 'node:crypto';

export interface WebhookPayload {
  readonly tag: string;
  readonly bundle_url: string;
  /** Lowercase hex SHA-256 of bundle.json. */
  readonly sha256: string;
}

export const SIGNATURE_HEADER = 'X-WTC-Signature';
export const TIMESTAMP_HEADER = 'X-WTC-Timestamp';
/** How far the receiver's clock may be from the timestamp, in seconds (both directions). */
export const DEFAULT_TOLERANCE_SECONDS = 300;

/** The raw body: compact JSON with keys in this order. */
export function webhookBody(payload: WebhookPayload): string {
  return JSON.stringify({
    tag: payload.tag,
    bundle_url: payload.bundle_url,
    sha256: payload.sha256,
  });
}

/** `sha256=<hex>` over `<timestamp>.<body>`. */
export function webhookSignature(secret: string, timestamp: string, body: string): string {
  const mac = createHmac('sha256', secret).update(`${timestamp}.${body}`, 'utf8').digest('hex');
  return `sha256=${mac}`;
}

/**
 * What the receiver does (the platform implements its own in P1-M3; this one pins the format in
 * tests): constant-time comparison, and a timestamp within `toleranceSeconds` of `nowSeconds`.
 */
export function verifyWebhook(
  secret: string,
  request: { readonly timestamp: string; readonly signature: string; readonly body: string },
  nowSeconds: number,
  toleranceSeconds = DEFAULT_TOLERANCE_SECONDS,
): boolean {
  if (!/^\d{1,12}$/.test(request.timestamp)) return false;
  if (Math.abs(nowSeconds - Number(request.timestamp)) > toleranceSeconds) return false;
  const expected = Buffer.from(webhookSignature(secret, request.timestamp, request.body));
  const actual = Buffer.from(request.signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export interface SendOptions {
  readonly url: string;
  readonly secret: string;
  readonly payload: WebhookPayload;
  readonly nowSeconds?: number;
  readonly attempts?: number;
  /** Delay before retry n (1-based), in milliseconds. */
  readonly backoffMs?: (attempt: number) => number;
  readonly fetch?: typeof fetch;
}

export interface SendResult {
  readonly status: number;
  readonly attempts: number;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * POSTs the payload, retrying network errors, 429 and 5xx. Each attempt is re-signed with a fresh
 * timestamp. Throws after the last failed attempt or on any other non-2xx status.
 */
export async function sendWebhook(options: SendOptions): Promise<SendResult> {
  if (options.secret === '') throw new Error('webhook secret is empty');
  const attempts = options.attempts ?? 3;
  const backoff = options.backoffMs ?? ((attempt: number) => 2000 * attempt);
  const doFetch = options.fetch ?? fetch;
  const body = webhookBody(options.payload);
  let lastError = 'no attempt made';
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const timestamp = String(options.nowSeconds ?? Math.floor(Date.now() / 1000));
    try {
      const response = await doFetch(options.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          [TIMESTAMP_HEADER]: timestamp,
          [SIGNATURE_HEADER]: webhookSignature(options.secret, timestamp, body),
        },
        body,
        signal: AbortSignal.timeout(30_000),
      });
      if (response.ok) return { status: response.status, attempts: attempt };
      lastError = `HTTP ${String(response.status)}`;
      if (response.status !== 429 && response.status < 500) break;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    if (attempt < attempts) await sleep(backoff(attempt));
  }
  throw new Error(`webhook to ${options.url} failed: ${lastError}`);
}
