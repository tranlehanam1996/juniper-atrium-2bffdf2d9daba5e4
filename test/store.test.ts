import { describe, expect, it, beforeEach, vi } from "vitest";
import { RecordStore } from "../src/core/store";
import type { LifeRecord } from "../src/types";

const makeRecord = (overrides: Partial<LifeRecord> = {}): LifeRecord => ({
  id: "one",
  title: "Example",
  category: "Health",
  dueDate: "2026-08-20",
  effort: 30,
  impact: 3,
  status: "planned",
  notes: "",
  createdAt: "2026-08-01T00:00:00Z",
  updatedAt: "2026-08-01T00:00:00Z",
  ...overrides,
});

function makeStorage(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
    clear: () => {
      data.clear();
    },
    key: (index: number) => [...data.keys()][index] ?? null,
    get length() {
      return data.size;
    },
  } as Storage;
}

describe("record store recovery", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", makeStorage());
  });

  it("uses the fallback when storage is empty", () => {
    const store = new RecordStore("key", [makeRecord()]);
    expect(store.all()).toHaveLength(1);
  });

  it("recovers a valid versioned envelope", () => {
    const record = makeRecord();
    localStorage.setItem("key", JSON.stringify({ version: 1, records: [record], savedAt: "2026-08-01T00:00:00Z" }));
    const store = new RecordStore("key", []);
    expect(store.all()[0]?.id).toBe("one");
  });

  it("trims record ids during recovery", () => {
    const record = makeRecord({ id: "  one  " });
    localStorage.setItem("key", JSON.stringify({ version: 1, records: [record], savedAt: "2026-08-01T00:00:00Z" }));
    const store = new RecordStore("key", []);
    expect(store.all()[0]?.id).toBe("one");
  });

  it("trims all string fields during recovery", () => {
    const record = makeRecord({
      id: "  one  ",
      title: "  Example  ",
      category: "  Health  ",
      notes: "  note  ",
    });
    localStorage.setItem("key", JSON.stringify({ version: 1, records: [record], savedAt: "2026-08-01T00:00:00Z" }));
    const store = new RecordStore("key", []);
    expect(store.all()[0]).toMatchObject({
      id: "one",
      title: "Example",
      category: "Health",
      notes: "note",
    });
  });

  it("rejects an envelope whose records contain a non-object entry", () => {
    localStorage.setItem("key", JSON.stringify({ version: 1, records: [null], savedAt: "2026-08-01T00:00:00Z" }));
    const store = new RecordStore("key", []);
    expect(store.all()).toHaveLength(0);
    expect(localStorage.getItem("key")).toBeNull();
  });

  it("rejects an envelope containing an invalid record", () => {
    localStorage.setItem("key", JSON.stringify({ version: 1, records: [{ ...makeRecord(), impact: 9 }], savedAt: "2026-08-01T00:00:00Z" }));
    const store = new RecordStore("key", [makeRecord({ id: "fallback" })]);
    expect(store.all()[0]?.id).toBe("fallback");
    expect(localStorage.getItem("key")).toBeNull();
  });

  it("rejects an envelope containing duplicate record ids", () => {
    const record = makeRecord();
    localStorage.setItem("key", JSON.stringify({ version: 1, records: [record, record], savedAt: "2026-08-01T00:00:00Z" }));
    const store = new RecordStore("key", []);
    expect(store.all()).toHaveLength(0);
    expect(localStorage.getItem("key")).toBeNull();
  });

  it("replaces records and deduplicates trimmed ids", () => {
    const store = new RecordStore("key", []);
    store.replace([makeRecord({ id: "a" }), makeRecord({ id: "a " })]);
    expect(store.all()).toHaveLength(1);
    expect(store.all()[0]?.id).toBe("a");
  });

  it("updates a record when a trimmed id matches an existing record", () => {
    const store = new RecordStore("key", []);
    store.upsert(makeRecord({ id: "a", title: "First" }));
    store.upsert(makeRecord({ id: " a ", title: "Second" }));
    expect(store.all()).toHaveLength(1);
    expect(store.all()[0]?.title).toBe("Second");
  });

  it("clears all records and persists an empty envelope", () => {
    const store = new RecordStore("key", [makeRecord(), makeRecord({ id: "two" })]);
    store.clear();
    expect(store.all()).toHaveLength(0);
    expect(JSON.parse(localStorage.getItem("key") ?? "{}").records).toHaveLength(0);
  });
});
