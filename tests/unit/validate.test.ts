import { describe, expect, it } from 'vitest';
import { parseMessage, sanitizeText } from '../../src/utils/validate.ts';
import { NOW, raw, wireEvent } from './factory.ts';

const reasonFor = (input: unknown) => {
  const result = parseMessage(input, NOW);
  return result.ok ? 'accepted' : result.reason;
};

describe('parseMessage', () => {
  it('accepts a well formed event and a heartbeat', () => {
    expect(reasonFor(raw())).toBe('accepted');
    expect(parseMessage('{"type":"heartbeat"}', NOW)).toEqual({
      ok: true,
      message: { type: 'heartbeat' },
    });
  });

  it('keeps only allowed fields and ignores prototype keys', () => {
    const input = raw().replace('{', '{"__proto__":{"admin":true},"constructor":"x","extra":1,');
    const result = parseMessage(input, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok || result.message.type !== 'event') return;
    expect(Object.keys(result.message.event).sort()).toEqual(
      [
        'category',
        'entityId',
        'id',
        'message',
        'severity',
        'source',
        'status',
        'timestamp',
        'value',
      ].sort(),
    );
    expect(({} as Record<string, unknown>).admin).toBeUndefined();
    expect(Object.isFrozen(result.message.event)).toBe(true);
  });

  it.each([
    ['binary data', new ArrayBuffer(8), 'not-text'],
    ['an object', { type: 'event' }, 'not-text'],
    ['an oversized message', 'x'.repeat(70_000), 'too-large'],
    ['broken JSON', '{"type":', 'invalid-json'],
    ['markup', '<img src=x onerror=alert(1)>', 'invalid-json'],
    ['null', 'null', 'invalid-shape'],
    ['an array', '[]', 'invalid-shape'],
    ['an unknown type', '{"type":"command"}', 'invalid-shape'],
  ])('rejects %s', (_name, input, reason) => {
    expect(reasonFor(input)).toBe(reason);
  });

  it.each([
    ['severity', 'catastrophic'],
    ['category', 'weather'],
    ['status', 'unknown'],
    ['value', -1],
    ['value', '12'],
    ['value', 1e12],
    ['timestamp', 'now'],
    ['timestamp', 1.5],
    ['timestamp', NOW + 3_600_000],
    ['source', '<script>'],
    ['id', ''],
    ['id', 'a'.repeat(65)],
    ['entityId', 'has space'],
    ['message', ''],
    ['message', 'a'.repeat(501)],
    ['message', '‮​'],
  ])('rejects an invalid %s: %j', (field, value) => {
    expect(reasonFor(raw({ [field]: value }))).toBe('invalid-shape');
  });

  it('rejects a missing field', () => {
    const input = wireEvent();
    delete input.severity;
    expect(reasonFor(JSON.stringify(input))).toBe('invalid-shape');
  });

  it('clamps a slightly future timestamp to now', () => {
    const result = parseMessage(raw({ timestamp: NOW + 1_000 }), NOW);
    expect(result.ok && result.message.type === 'event' && result.message.event.timestamp).toBe(
      NOW,
    );
  });

  it('keeps markup as inert text', () => {
    const result = parseMessage(raw({ message: '<b onclick=x>bold</b>' }), NOW);
    expect(result.ok && result.message.type === 'event' && result.message.event.message).toBe(
      '<b onclick=x>bold</b>',
    );
  });
});

describe('sanitizeText', () => {
  it('removes control, direction override and invisible characters', () => {
    expect(sanitizeText('  safe\u0000\n\ttext ‮gnp.exe⁦﻿  ')).toBe('safe text gnp.exe');
  });
});
