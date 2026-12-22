import raw from "./whats-new.json";

/**
 * The "What's new" release notes and the local marker for the last version
 * the reader opened.
 *
 * The list is plain JSON so a release updates data, not markup. Storage access
 * is guarded because private browsing and blocked storage throw on access, and
 * the panel must still work when nothing can be remembered.
 */

export interface WhatsNewEntry {
  version: string;
  date: string;
  title: string;
  changes: string[];
}

export interface WhatsNewData {
  entries: WhatsNewEntry[];
}

export const WHATS_NEW_STORAGE_KEY = "payflow.whats-new-seen";

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/**
 * Read the release notes defensively. Unknown or malformed entries are skipped
 * so a bad edit to the JSON file hides one note instead of breaking the shell.
 */
export function parseWhatsNew(rawData: unknown): WhatsNewEntry[] {
  const source =
    rawData && typeof rawData === "object" && "entries" in rawData
      ? (rawData as { entries?: unknown }).entries
      : rawData;
  if (!Array.isArray(source)) return [];
  const entries: WhatsNewEntry[] = [];
  for (const item of source) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    if (!nonEmptyString(record.version) || !nonEmptyString(record.title)) continue;
    const changes = Array.isArray(record.changes)
      ? record.changes.filter(nonEmptyString).map((change) => change.trim())
      : [];
    entries.push({
      version: record.version.trim(),
      date: typeof record.date === "string" ? record.date.trim() : "",
      title: record.title.trim(),
      changes,
    });
  }
  return entries;
}

/** The bundled release notes, newest first. */
export const WHATS_NEW_ENTRIES: WhatsNewEntry[] = parseWhatsNew(raw);

/** The newest release version in a list, or null when the list is empty. */
export function latestWhatsNewVersion(
  entries: ReadonlyArray<WhatsNewEntry> = WHATS_NEW_ENTRIES,
): string | null {
  return entries.length > 0 ? entries[0]?.version ?? null : null;
}

/** Read the last opened version, treating missing or blocked storage as unseen. */
export function readSeenWhatsNewVersion(
  storage: Pick<Storage, "getItem"> | null | undefined,
): string | null {
  if (!storage) return null;
  try {
    const value = storage.getItem(WHATS_NEW_STORAGE_KEY);
    return value && value.trim() !== "" ? value : null;
  } catch {
    return null;
  }
}

/** Record the version the reader opened; failures leave the panel usable. */
export function saveSeenWhatsNewVersion(
  storage: Pick<Storage, "setItem"> | null | undefined,
  version: string,
): void {
  if (!storage) return;
  try {
    storage.setItem(WHATS_NEW_STORAGE_KEY, version);
  } catch {
    // Storage is optional; the panel still opens for this visit.
  }
}

/** True when there is a current version the reader has not opened yet. */
export function hasUnseenWhatsNew(
  seenVersion: string | null,
  currentVersion: string | null,
): boolean {
  return Boolean(currentVersion) && seenVersion !== currentVersion;
}
