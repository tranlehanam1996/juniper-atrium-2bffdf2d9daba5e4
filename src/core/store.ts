import type { ItemStatus, LifeRecord, RecurrenceType } from "../types";

interface StoreEnvelope { version: 1; records: LifeRecord[]; savedAt: string }
type Listener = (records: readonly LifeRecord[]) => void;

const MAX_ID_LENGTH = 128;
const LIFE_RECORD_FIELDS = new Set([
  "id",
  "title",
  "category",
  "dueDate",
  "effort",
  "impact",
  "status",
  "notes",
  "createdAt",
  "updatedAt",
  "pinned",
  "recurrence",
]);
const STORE_ENVELOPE_FIELDS = new Set(["version", "records", "savedAt"]);

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isCalendarDay(value: string): boolean {
  const text = value.trim();
  const parsed = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text;
}

function isTimestamp(value: string): boolean {
  const text = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/.exec(text);
  if (!match) return false;
  const parsed = Date.parse(text);
  if (!Number.isFinite(parsed)) return false;
  const date = new Date(parsed);
  const [, year, month, day, hour, minute, second] = match;
  return (
    date.getUTCFullYear() === Number(year) &&
    date.getUTCMonth() + 1 === Number(month) &&
    date.getUTCDate() === Number(day) &&
    date.getUTCHours() === Number(hour) &&
    date.getUTCMinutes() === Number(minute) &&
    date.getUTCSeconds() === Number(second)
  );
}

function cloneLifeRecord(record: LifeRecord): LifeRecord {
  return {
    id: record.id.trim(),
    title: record.title.trim(),
    category: record.category.trim(),
    dueDate: record.dueDate.trim(),
    effort: record.effort,
    impact: record.impact,
    status: record.status.trim() as ItemStatus,
    notes: record.notes.trim(),
    createdAt: record.createdAt.trim(),
    updatedAt: record.updatedAt.trim(),
    pinned: record.pinned,
    recurrence:
      record.recurrence === undefined ? undefined : (record.recurrence.trim() as RecurrenceType),
  };
}

export function isLifeRecord(value: unknown): value is LifeRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value as object);
  if (prototype !== Object.prototype && prototype !== null) return false;
  const source = value as Record<string, unknown>;
  const record = Object.create(null) as Record<string, unknown>;
  for (const key of Object.keys(source)) {
    record[key] = source[key];
  }
  for (const key of Object.keys(source)) {
    if (!LIFE_RECORD_FIELDS.has(key)) return false;
  }
  return (
    isNonEmptyString(record.id) &&
    (record.id as string).trim().length <= MAX_ID_LENGTH &&
    isNonEmptyString(record.title) &&
    isNonEmptyString(record.category) &&
    typeof record.dueDate === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test((record.dueDate as string).trim()) &&
    isCalendarDay((record.dueDate as string).trim()) &&
    typeof record.effort === "number" &&
    Number.isFinite(record.effort as number) &&
    (record.effort as number) >= 1 &&
    (record.effort as number) <= 480 &&
    typeof record.impact === "number" &&
    Number.isInteger(record.impact as number) &&
    (record.impact as number) >= 1 &&
    (record.impact as number) <= 5 &&
    typeof record.status === "string" &&
    ["planned", "active", "done"].includes((record.status as string).trim()) &&
    typeof record.notes === "string" &&
    typeof record.createdAt === "string" &&
    isTimestamp((record.createdAt as string).trim()) &&
    typeof record.updatedAt === "string" &&
    isTimestamp((record.updatedAt as string).trim()) &&
    (record.pinned === undefined || typeof record.pinned === "boolean") &&
    (record.recurrence === undefined ||
      (typeof record.recurrence === "string" &&
        ["none", "daily", "weekly", "monthly"].includes((record.recurrence as string).trim())))
  );
}

export function isStoreEnvelope(value: unknown): value is StoreEnvelope {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value as object);
  if (prototype !== Object.prototype && prototype !== null) return false;
  const source = value as Record<string, unknown>;
  const envelope = Object.create(null) as Record<string, unknown>;
  for (const key of Object.keys(source)) {
    envelope[key] = source[key];
  }
  for (const key of Object.keys(source)) {
    if (!STORE_ENVELOPE_FIELDS.has(key)) return false;
  }
  if (envelope.version !== 1) return false;
  if (!Array.isArray(envelope.records)) return false;
  if (typeof envelope.savedAt !== "string" || !isTimestamp(envelope.savedAt as string)) return false;
  const records = envelope.records as unknown[];
  if (!records.every(isLifeRecord)) return false;
  const ids = records.map((record) => (record as LifeRecord).id.trim());
  return new Set(ids).size === ids.length;
}

export class RecordStore {
  private readonly listeners = new Set<Listener>();
  private records: LifeRecord[];

  constructor(private readonly key: string, initial: readonly LifeRecord[] = []) {
    const safeInitial = Array.isArray(initial) ? initial : [];
    const normalizedInitial = safeInitial
      .filter(isLifeRecord)
      .map(cloneLifeRecord)
      .filter((record, index, records) => records.findIndex((candidate) => candidate.id === record.id) === index);
    this.records = this.read(normalizedInitial);
  }

  all(): readonly LifeRecord[] { return this.records.map((item) => cloneLifeRecord(item)); }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    try {
      listener(this.all());
    } catch {
      // Keep subscriptions usable even if a listener throws.
    }
    return () => this.listeners.delete(listener);
  }

  upsert(record: LifeRecord): void {
    if (!record || typeof record !== "object" || Array.isArray(record)) return;
    if (!isLifeRecord(record)) return;
    const normalized = cloneLifeRecord(record);
    const at = this.records.findIndex((item) => item.id === normalized.id);
    if (at >= 0) {
      this.records[at] = normalized;
      this.records = this.records.filter((item, index) => item.id !== normalized.id || index === at);
    } else {
      this.records.push(normalized);
    }
    this.commit();
  }

  remove(id: string): void {
    if (typeof id !== "string") return;
    const target = id.trim();
    if (!target) return;
    this.records = this.records.filter((item) => item.id !== target);
    this.commit();
  }

  clear(): void {
    this.records = [];
    this.commit();
  }

  replace(records: readonly LifeRecord[]): void {
    if (!Array.isArray(records)) return;
    const normalized = records
      .filter(isLifeRecord)
      .map(cloneLifeRecord)
      .filter((record, index, records) =>
        records.findIndex((candidate) => candidate.id === record.id) === index
      );
    this.records = normalized;
    this.commit();
  }

  private read(fallback: LifeRecord[]): LifeRecord[] {
    const safeFallback = Array.isArray(fallback) ? fallback : [];
    const normalizedFallback = safeFallback
      .filter(isLifeRecord)
      .map(cloneLifeRecord)
      .filter((record, index, records) => {
        const id = record.id;
        if (id === "") return false;
        return (
          records.findIndex((candidate) => candidate.id === id) === index
        );
      });

    let raw: string | null;
    try {
      raw = localStorage.getItem(this.key);
    } catch {
      return normalizedFallback;
    }
    if (raw === null) return normalizedFallback;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw.replace(/^\uFEFF+/, "")) as unknown;
    } catch {
      try {
        localStorage.removeItem(this.key);
      } catch {
        // Ignore storage cleanup failures.
      }
      return normalizedFallback;
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      try {
        localStorage.removeItem(this.key);
      } catch {
        // Ignore storage cleanup failures.
      }
      return normalizedFallback;
    }
    const parsedPrototype = Object.getPrototypeOf(parsed as object);
    if (parsedPrototype !== Object.prototype && parsedPrototype !== null) {
      try {
        localStorage.removeItem(this.key);
      } catch {
        // Ignore storage cleanup failures.
      }
      return normalizedFallback;
    }
    const parsedObject = parsed as Record<string, unknown>;
    const envelope = Object.create(null) as Record<string, unknown>;
    for (const key of Object.keys(parsedObject)) {
      envelope[key] = parsedObject[key];
    }
    if (!isStoreEnvelope(envelope)) {
      try {
        localStorage.removeItem(this.key);
      } catch {
        // Ignore storage cleanup failures.
      }
      return normalizedFallback;
    }
    const storedRecords = envelope.records as LifeRecord[];
    const cleanedRecords = storedRecords.map(cloneLifeRecord);
    const cleanedIds = cleanedRecords.map((record) => record.id);
    if (
      cleanedIds.every((id) => id !== "" && id.length <= MAX_ID_LENGTH) &&
      new Set(cleanedIds).size === cleanedIds.length
    ) {
      return cleanedRecords;
    }
    try {
      localStorage.removeItem(this.key);
    } catch {
      // Ignore storage cleanup failures.
    }
    return normalizedFallback;
  }

  private commit(): void {
    const envelope: StoreEnvelope = { version: 1, records: this.records, savedAt: new Date().toISOString() };
    try {
      localStorage.setItem(this.key, JSON.stringify(envelope));
    } catch {
      // Keep in-memory state usable even when persistence is unavailable.
    }
    for (const listener of this.listeners) {
      try {
        listener(this.all());
      } catch {
        // Ignore listener failures so persistence notifications continue.
      }
    }
  }
}
