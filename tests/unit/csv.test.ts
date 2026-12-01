import { describe, expect, it, vi } from 'vitest';
import { csvCell, downloadCsv, eventsToCsv } from '../../src/utils/csv.ts';
import { event } from './factory.ts';

describe('CSV export', () => {
  it.each(['=1+1', '+SUM(A1)', '-2', '@cmd', '  =HYPERLINK("x")', '\uFF1D1', '\t=1'])(
    'neutralises a formula: %j',
    (value) => {
      expect(csvCell(value).startsWith(`"'`)).toBe(true);
    },
  );

  it('quotes ordinary text and doubles inner quotes', () => {
    expect(csvCell('say "hi", now')).toBe('"say ""hi"", now"');
    expect(csvCell(42)).toBe('"42"');
  });

  it('writes a header and one line per event', () => {
    const csv = eventsToCsv([event({ message: '=cmd' }), event()]);
    expect(csv.split('\r\n')).toHaveLength(3);
    expect(csv).toContain(`"'=cmd"`);
  });

  it('offers the file for download and releases it', () => {
    const create = vi.fn(() => 'blob:test');
    const revoke = vi.fn();
    URL.createObjectURL = create;
    URL.revokeObjectURL = revoke;
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    downloadCsv('events.csv', 'a');
    expect(create).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith('blob:test');
  });
});
