import * as z from 'zod/mini';
import { LIMITS } from '../config.ts';
import type { SourceCatalog } from '../types/api.ts';
import { CATEGORIES, EVENT_STATUSES, SEVERITIES, type StreamMessage } from '../types/event.ts';

// Compiled parsers use `new Function`, which the Content Security Policy forbids.
z.config({ jitless: true });

const identifier = z.string().check(z.regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/));

// `z.object` keeps only the listed keys, so unknown and prototype keys never pass through.
const eventSchema = z.object({
  type: z.literal('event'),
  id: identifier,
  timestamp: z.int().check(z.positive()),
  category: z.enum(CATEGORIES),
  severity: z.enum(SEVERITIES),
  status: z.enum(EVENT_STATUSES),
  source: identifier,
  entityId: identifier,
  value: z.number().check(z.gte(0), z.lte(1_000_000_000)),
  message: z.string().check(z.minLength(1), z.maxLength(500)),
});

const messageSchema = z.discriminatedUnion('type', [
  eventSchema,
  z.object({ type: z.literal('heartbeat') }),
]);

export type RejectReason = 'not-text' | 'too-large' | 'invalid-json' | 'invalid-shape';

export type ParseResult =
  | { readonly ok: true; readonly message: StreamMessage }
  | { readonly ok: false; readonly reason: RejectReason };

/**
 * Removes control characters and invisible format characters, including the
 * bidirectional overrides that can make text read differently from its bytes.
 */
export function sanitizeText(value: string): string {
  return value
    .replace(/\p{Cc}+/gu, ' ')
    .replace(/[\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, '')
    .replace(/ {2,}/g, ' ')
    .trim();
}

const reject = (reason: RejectReason): ParseResult => ({ ok: false, reason });

/** Turns one untrusted wire message into a typed value. Never throws. */
export function parseMessage(raw: unknown, now: number = Date.now()): ParseResult {
  if (typeof raw !== 'string') return reject('not-text');
  if (raw.length > LIMITS.maxMessageChars) return reject('too-large');

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return reject('invalid-json');
  }

  const parsed = messageSchema.safeParse(json);
  if (!parsed.success) return reject('invalid-shape');
  if (parsed.data.type === 'heartbeat') return { ok: true, message: { type: 'heartbeat' } };

  const { id, timestamp, category, severity, status, source, entityId, value, message } =
    parsed.data;
  if (timestamp > now + LIMITS.maxFutureSkewMs) return reject('invalid-shape');

  const text = sanitizeText(message);
  if (text === '') return reject('invalid-shape');

  return {
    ok: true,
    message: {
      type: 'event',
      event: Object.freeze({
        id,
        // Small clock differences are clamped so a record never sits in the future.
        timestamp: Math.min(timestamp, now),
        category,
        severity,
        status,
        source,
        entityId,
        value,
        message: text,
      }),
    },
  };
}

const catalogSchema = z.object({
  sources: z
    .array(
      z.object({
        id: identifier,
        name: z.string().check(z.minLength(1), z.maxLength(80)),
        description: z.string().check(z.minLength(1), z.maxLength(200)),
      }),
    )
    .check(z.maxLength(200)),
});

/** The REST response is untrusted too. Returns null when its shape is wrong. */
export function parseSourceCatalog(body: unknown): SourceCatalog | null {
  const parsed = catalogSchema.safeParse(body);
  if (!parsed.success) return null;
  return new Map(
    parsed.data.sources.map(({ id, name, description }) => [
      id,
      { id, name: sanitizeText(name), description: sanitizeText(description) },
    ]),
  );
}
