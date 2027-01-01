import type { ItemStatus, LifeRecord, RecurrenceType, ThemeConfig } from "../types";

const MAX_ID_LENGTH = 128;
const RECURRENCE_VALUES: readonly RecurrenceType[] = ["none", "daily", "weekly", "monthly"];
const STATUS_VALUES: readonly ItemStatus[] = ["planned", "active", "done"];
const RECORD_FIELDS = new Set([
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
const DOCUMENT_FIELDS = new Set(["schema", "records"]);
const CSV_FIELDS = new Set([
  "id",
  "title",
  "category",
  "dueDate",
  "effort",
  "impact",
  "status",
  "notes",
  "recurrence",
  "pinned",
  "createdAt",
  "updatedAt",
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value as object);
  return prototype === Object.prototype || prototype === null;
}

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

export function validateRecord(input: unknown, theme: ThemeConfig): string[] {
  if (typeof input === "object" && input !== null && !Array.isArray(input)) {
    const prototype = Object.getPrototypeOf(input as object);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new Error("Unsupported backup format");
    }
  }
  if (!isPlainObject(input)) return ["Unsupported backup format"];

  const sourceObject = input as Record<string, unknown>;
  const record = Object.create(null) as Record<string, unknown>;
  for (const key of Object.keys(sourceObject)) {
    const value = sourceObject[key];
    record[key] = typeof value === "string" ? value.trim() : value;
  }

  for (const key of Object.keys(sourceObject)) {
    if (!RECORD_FIELDS.has(key)) throw new Error("Unsupported backup format");
  }

  const errors: string[] = [];

  if (typeof record.id !== "string" || !record.id) {
    errors.push("id is required.");
  } else if (record.id.length > MAX_ID_LENGTH) {
    errors.push("id is too long.");
  }
  if (typeof record.title !== "string" || !record.title) {
    errors.push(`${theme.itemLabel} needs a title.`);
  }
  if (typeof record.category !== "string" || !theme.categories.includes(record.category)) {
    errors.push("Choose a valid category.");
  }
  if (
    typeof record.dueDate !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(record.dueDate) ||
    !isCalendarDay(record.dueDate)
  ) {
    errors.push("Choose a valid date.");
  }
  if (
    typeof record.effort !== "number" ||
    !Number.isFinite(record.effort) ||
    record.effort < 1 ||
    record.effort > 480
  ) {
    errors.push("Effort must be between 1 and 480 minutes.");
  }
  if (
    typeof record.impact !== "number" ||
    !Number.isInteger(record.impact) ||
    record.impact < 1 ||
    record.impact > 5
  ) {
    errors.push("Impact must be between 1 and 5.");
  }
  if (typeof record.status !== "string" || !STATUS_VALUES.includes(record.status as ItemStatus)) {
    errors.push("Choose a valid status.");
  }
  if (typeof record.notes !== "string") {
    errors.push("Notes must be text.");
  }
  if (typeof record.createdAt !== "string" || !isTimestamp(record.createdAt)) {
    errors.push("createdAt must be a valid timestamp.");
  }
  if (typeof record.updatedAt !== "string" || !isTimestamp(record.updatedAt)) {
    errors.push("updatedAt must be a valid timestamp.");
  }
  if (record.pinned !== undefined && typeof record.pinned !== "boolean") {
    errors.push("pinned must be a boolean.");
  }
  if (
    record.recurrence !== undefined &&
    (typeof record.recurrence !== "string" ||
      !RECURRENCE_VALUES.includes(record.recurrence as RecurrenceType))
  ) {
    errors.push("recurrence must be a valid recurrence value.");
  }

  return errors;
}

export function parseCsv(input: unknown): string[][] {
  if (typeof input !== "string") throw new Error("Unsupported CSV format");
  const text = input.replace(/^\uFEFF+/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let fieldStarted = false;
  let i = 0;

  while (i < text.length) {
    const char = text[i]!;

    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += char;
      i += 1;
      continue;
    }

    if (char === '"') {
      if (field === "" && !fieldStarted) {
        inQuotes = true;
        fieldStarted = true;
        i += 1;
        continue;
      }
      field += char;
      fieldStarted = true;
      i += 1;
      continue;
    }

    if (char === ",") {
      row.push(field);
      field = "";
      fieldStarted = false;
      i += 1;
      continue;
    }

    if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      fieldStarted = false;
      i += 1;
      continue;
    }

    if (char === "\r") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      fieldStarted = false;
      if (text[i + 1] === "\n") i += 2;
      else i += 1;
      continue;
    }

    field += char;
    fieldStarted = true;
    i += 1;
  }

  if (inQuotes) throw new Error("unclosed quote");
  if (field !== "" || fieldStarted || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

export function csvEscape(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function trimStringFields(value: unknown): unknown {
  if (!isPlainObject(value)) return value;
  const source = value as Record<string, unknown>;
  const trimmed = Object.create(null) as Record<string, unknown>;
  for (const key of Object.keys(source)) {
    const fieldValue = source[key];
    trimmed[key] = typeof fieldValue === "string" ? fieldValue.trim() : fieldValue;
  }
  return trimmed;
}

export function importJson(input: unknown, theme: ThemeConfig): LifeRecord[] {
  if (typeof input !== "string") throw new Error("Unsupported backup format");
  const text = input.replace(/^\uFEFF+/, "");

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Unsupported backup format");
  }

  if (!isPlainObject(parsed)) throw new Error("Unsupported backup format");
  const parsedObject = parsed as Record<string, unknown>;
  const document = Object.create(null) as Record<string, unknown>;
  for (const key of Object.keys(parsedObject)) {
    document[key] = parsedObject[key];
  }
  for (const key of Object.keys(parsedObject)) {
    if (!DOCUMENT_FIELDS.has(key)) throw new Error("Unsupported backup format");
  }
  if (document.schema !== 1) throw new Error("Unsupported backup format");
  if (!Array.isArray(document.records)) throw new Error("Unsupported backup format");

  const seen = new Set<string>();
  const records: LifeRecord[] = [];

  for (const entry of document.records) {
    const trimmedEntry = trimStringFields(entry);
    const errors = validateRecord(trimmedEntry, theme);
    if (errors.length > 0) throw new Error(errors.join(" "));
    if (!isPlainObject(trimmedEntry)) throw new Error("Unsupported backup format");
    const sourceObject = trimmedEntry as Record<string, unknown>;
    const source = Object.create(null) as Record<string, unknown>;
    for (const key of Object.keys(sourceObject)) {
      source[key] = sourceObject[key];
    }
    const normalized: LifeRecord = {
      id: String(source.id).trim(),
      title: source.title as string,
      category: source.category as string,
      dueDate: source.dueDate as string,
      effort: source.effort as number,
      impact: source.impact as number,
      status: source.status as ItemStatus,
      notes: source.notes as string,
      createdAt: source.createdAt as string,
      updatedAt: source.updatedAt as string,
      pinned: source.pinned as boolean | undefined,
      recurrence: source.recurrence as RecurrenceType | undefined,
    };
    if (seen.has(normalized.id)) throw new Error("duplicate id");
    seen.add(normalized.id);
    records.push(normalized);
  }

  return records;
}

export function importJsonLines(input: unknown, theme: ThemeConfig): LifeRecord[] {
  if (typeof input !== "string") throw new Error("Unsupported backup format");
  const text = input.replace(/^\uFEFF+/, "");
  const lines = text.split(/\r\n|\r|\n/);
  const seen = new Set<string>();
  const records: LifeRecord[] = [];

  for (const rawLine of lines) {
    if (rawLine.trim() === "") continue;

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawLine);
    } catch {
      throw new Error("Unsupported backup format");
    }

    const trimmedParsed = trimStringFields(parsed);
    const errors = validateRecord(trimmedParsed, theme);
    if (errors.length > 0) throw new Error(errors.join(" "));
    if (!isPlainObject(trimmedParsed)) throw new Error("Unsupported backup format");

    const sourceObject = trimmedParsed as Record<string, unknown>;
    const source = Object.create(null) as Record<string, unknown>;
    for (const key of Object.keys(sourceObject)) {
      source[key] = sourceObject[key];
    }
    for (const key of Object.keys(sourceObject)) {
      if (!RECORD_FIELDS.has(key)) throw new Error("Unsupported backup format");
    }

    const normalized: LifeRecord = {
      id: String(source.id).trim(),
      title: source.title as string,
      category: source.category as string,
      dueDate: source.dueDate as string,
      effort: source.effort as number,
      impact: source.impact as number,
      status: source.status as ItemStatus,
      notes: source.notes as string,
      createdAt: source.createdAt as string,
      updatedAt: source.updatedAt as string,
      pinned: source.pinned as boolean | undefined,
      recurrence: source.recurrence as RecurrenceType | undefined,
    };
    if (seen.has(normalized.id)) throw new Error("duplicate id");
    seen.add(normalized.id);
    records.push(normalized);
  }

  if (records.length === 0) throw new Error("Unsupported backup format");
  return records;
}

export function importCsv(input: unknown, theme: ThemeConfig): LifeRecord[] {
  if (typeof input !== "string") throw new Error("Unsupported CSV format");
  const rows = parseCsv(input);
  if (rows.length === 0) throw new Error("Unsupported CSV format");

  const header = rows[0]!.map((value) => value.trim());
  if (header.length !== new Set(header).size) throw new Error("Unsupported CSV format");
  if (header.some((name) => !CSV_FIELDS.has(name))) throw new Error("Unsupported CSV format");
  const indexOf = (name: string): number => header.indexOf(name);
  const required = ["id", "title", "category", "dueDate", "effort", "impact", "status", "notes", "recurrence", "pinned"];
  if (required.some((name) => indexOf(name) < 0)) throw new Error("Unsupported CSV format");

  const get = (row: string[], name: string): string => {
    const index = indexOf(name);
    if (index < 0 || index >= row.length) return "";
    return row[index]!;
  };

  const seen = new Set<string>();
  const records: LifeRecord[] = [];

  for (const row of rows.slice(1)) {
    if (row.every((cell) => cell.trim() === "")) continue;
    if (row.length > header.length) throw new Error("Unsupported CSV format");

    const recurrenceRaw = get(row, "recurrence").trim();
    const pinnedRaw = get(row, "pinned").trim();
    let pinned: boolean | undefined;
    if (pinnedRaw === "") pinned = undefined;
    else if (pinnedRaw === "true") pinned = true;
    else if (pinnedRaw === "false") pinned = false;
    else throw new Error("pinned must be a boolean");

    const recurrence = recurrenceRaw === "" ? undefined : (recurrenceRaw as RecurrenceType);
    const record = {
      id: get(row, "id").trim(),
      title: get(row, "title").trim(),
      category: get(row, "category").trim(),
      dueDate: get(row, "dueDate").trim(),
      effort: Number(get(row, "effort").trim()),
      impact: Number(get(row, "impact").trim()),
      status: get(row, "status").trim(),
      notes: get(row, "notes").trim(),
      createdAt: get(row, "createdAt").trim() || new Date().toISOString(),
      updatedAt: get(row, "updatedAt").trim() || new Date().toISOString(),
      pinned,
      recurrence,
    };

    const errors = validateRecord(record, theme);
    if (errors.length > 0) throw new Error(errors.join(" "));

    const normalized: LifeRecord = {
      id: record.id,
      title: record.title,
      category: record.category,
      dueDate: record.dueDate,
      effort: record.effort,
      impact: record.impact,
      status: record.status as ItemStatus,
      notes: record.notes,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      pinned: record.pinned,
      recurrence: record.recurrence,
    };
    if (seen.has(normalized.id)) throw new Error("duplicate id");
    seen.add(normalized.id);
    records.push(normalized);
  }

  return records;
}

export function exportCsv(records: readonly LifeRecord[]): string {
  const header = ["id", "title", "category", "dueDate", "effort", "impact", "status", "notes", "recurrence", "pinned", "createdAt", "updatedAt"];
  const rows = records.map((record) =>
    [
      csvEscape(record.id),
      csvEscape(record.title),
      csvEscape(record.category),
      csvEscape(record.dueDate),
      csvEscape(record.effort),
      csvEscape(record.impact),
      csvEscape(record.status),
      csvEscape(record.notes),
      csvEscape(record.recurrence ?? ""),
      csvEscape(record.pinned === undefined ? "" : record.pinned),
      csvEscape(record.createdAt),
      csvEscape(record.updatedAt),
    ].join(",")
  );
  return [header.join(","), ...rows].join("\n");
}

export function exportJson(records: readonly LifeRecord[]): string {
  const sanitized = records.map((record) => ({
    id: record.id,
    title: record.title,
    category: record.category,
    dueDate: record.dueDate,
    effort: record.effort,
    impact: record.impact,
    status: record.status,
    notes: record.notes,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    pinned: record.pinned,
    recurrence: record.recurrence,
  }));
  return JSON.stringify({ schema: 1, records: sanitized }, null, 2);
}

export function exportJsonLines(records: readonly LifeRecord[]): string {
  const sanitized = records.map((record) => ({
    id: record.id,
    title: record.title,
    category: record.category,
    dueDate: record.dueDate,
    effort: record.effort,
    impact: record.impact,
    status: record.status,
    notes: record.notes,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    pinned: record.pinned,
    recurrence: record.recurrence,
  }));
  return sanitized.map((record) => JSON.stringify(record)).join("\n");
}

export function download(filename: string, content: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
