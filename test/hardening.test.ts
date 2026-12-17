import { describe, expect, it } from 'vitest';
import { importJson, importCsv, parseCsv, csvEscape, validateRecord } from '../src/core/exchange';
import { isLifeRecord, isStoreEnvelope } from '../src/core/store';
import { theme } from '../src/theme';

const item = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 'one', title: 'Example', category: theme.categories[0], dueDate: '2026-08-20', effort: 30,
  impact: 3, status: 'planned', notes: '', createdAt: '2026-08-01T00:00:00Z',
  updatedAt: '2026-08-01T00:00:00Z', ...overrides,
});

const backup = (record: unknown): string => JSON.stringify({ schema: 1, records: [record] });

describe('hardened import entry points', () => {
  it('rejects non-string JSON input', () => {
    expect(() => importJson(42 as unknown as string, theme)).toThrow(/Unsupported backup format/);
  });

  it('rejects non-string CSV input', () => {
    expect(() => importCsv(null as unknown as string, theme)).toThrow(/Unsupported CSV format/);
  });

  it('rejects CSV input with duplicate headers', () => {
    const csv = [
      'id,title,category,dueDate,effort,impact,status,notes,recurrence,pinned,id',
      'one,Example,Health,2026-08-20,30,3,planned,,none,true,extra',
    ].join('\n');
    expect(() => importCsv(csv, theme)).toThrow(/Unsupported CSV format/);
  });

  it('exposes parseCsv for direct boundary testing', () => {
    expect(parseCsv('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']]);
  });

  it('preserves commas inside quoted fields', () => {
    expect(parseCsv('a,"b,c"')).toEqual([['a', 'b,c']]);
  });

  it('rejects unclosed quotes', () => {
    expect(() => parseCsv('a,"b')).toThrow(/unclosed quote/);
  });

  it('escapes quotes in CSV output', () => {
    expect(csvEscape('a"b')).toBe('"a""b"');
  });
});

describe('store type guards', () => {
  it('accepts a valid record', () => {
    expect(isLifeRecord(item())).toBe(true);
  });

  it('rejects an invalid record', () => {
    expect(isLifeRecord(item({ impact: 9 }))).toBe(false);
  });

  it('validates a store envelope', () => {
    const envelope = { version: 1, records: [item()], savedAt: '2026-08-01T00:00:00Z' };
    expect(isStoreEnvelope(envelope)).toBe(true);
  });

  it('rejects a malformed envelope', () => {
    expect(isStoreEnvelope({ version: 1, records: [item()], savedAt: 'nope' })).toBe(false);
  });

  it('rejects an envelope with duplicate record ids', () => {
    const envelope = { version: 1, records: [item(), item()], savedAt: '2026-08-01T00:00:00Z' };
    expect(isStoreEnvelope(envelope)).toBe(false);
  });
});

describe('prototype safety', () => {
  it('rejects records with a non-plain prototype in type guards', () => {
    const record = Object.create(Object.create(null)) as Record<string, unknown>;
    Object.assign(record, item());
    expect(isLifeRecord(record)).toBe(false);
  });

  it('accepts records with a null prototype in type guards', () => {
    const record = Object.create(null) as Record<string, unknown>;
    Object.assign(record, item());
    expect(isLifeRecord(record)).toBe(true);
  });

  it('rejects non-plain prototypes during record validation', () => {
    const record = Object.create(Object.create(null)) as Record<string, unknown>;
    Object.assign(record, item());
    expect(() => validateRecord(record as unknown as Parameters<typeof validateRecord>[0], theme)).toThrow(/Unsupported backup format/);
  });

  it('rejects non-plain prototypes in store envelopes', () => {
    const envelope = Object.create(Object.create(null)) as Record<string, unknown>;
    Object.assign(envelope, { version: 1, records: [item()], savedAt: '2026-08-01T00:00:00Z' });
    expect(isStoreEnvelope(envelope)).toBe(false);
  });

  it('accepts null-prototype store envelopes', () => {
    const envelope = Object.create(null) as Record<string, unknown>;
    Object.assign(envelope, { version: 1, records: [item()], savedAt: '2026-08-01T00:00:00Z' });
    expect(isStoreEnvelope(envelope)).toBe(true);
  });
});
