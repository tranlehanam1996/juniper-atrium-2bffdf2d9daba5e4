import { describe, expect, it } from 'vitest';
import { importJsonLines, exportJsonLines } from '../src/core/exchange';
import { theme } from '../src/theme';
import type { LifeRecord } from '../src/types';

const item = (overrides: Partial<LifeRecord> = {}): LifeRecord => ({
  id: 'one', title: 'Example', category: theme.categories[0], dueDate: '2026-08-20', effort: 30,
  impact: 3, status: 'planned', notes: '', createdAt: '2026-08-01T00:00:00Z',
  updatedAt: '2026-08-01T00:00:00Z', ...overrides,
});

describe('NDJSON interchange', () => {
  it('imports one record per line', () => {
    const text = [JSON.stringify(item()), JSON.stringify(item({ id: 'two', title: 'Other' }))].join('\n');
    const records = importJsonLines(text, theme);
    expect(records).toHaveLength(2);
    expect(records[1].title).toBe('Other');
  });

  it('skips blank lines', () => {
    const text = `\n${JSON.stringify(item())}\n\n`;
    expect(importJsonLines(text, theme)).toHaveLength(1);
  });

  it('rejects duplicate ids', () => {
    const text = [JSON.stringify(item()), JSON.stringify(item())].join('\n');
    expect(() => importJsonLines(text, theme)).toThrow(/duplicate id/);
  });

  it('rejects invalid records', () => {
    const bad = { ...item(), impact: 9 };
    expect(() => importJsonLines(JSON.stringify(bad), theme)).toThrow();
  });

  it('rejects non-string input', () => {
    expect(() => importJsonLines(42 as unknown as string, theme)).toThrow(/Unsupported backup format/);
  });

  it('rejects empty input', () => {
    expect(() => importJsonLines('', theme)).toThrow(/Unsupported backup format/);
  });

  it('exports one JSON object per line', () => {
    const text = exportJsonLines([item({ recurrence: 'weekly', pinned: true })]);
    const lines = text.split('\n');
    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0]);
    expect(parsed.recurrence).toBe('weekly');
    expect(parsed.pinned).toBe(true);
  });

  it('round-trips through NDJSON', () => {
    const original = [item(), item({ id: 'two', title: 'Other', pinned: false })];
    const records = importJsonLines(exportJsonLines(original), theme);
    expect(records).toHaveLength(2);
    expect(records[0].id).toBe('one');
    expect(records[1].pinned).toBe(false);
  });
});
