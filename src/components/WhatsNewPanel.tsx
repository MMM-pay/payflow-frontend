"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/provider";
import { Dialog } from "@/components/Dialog";
import {
  WHATS_NEW_ENTRIES,
  hasUnseenWhatsNew,
  latestWhatsNewVersion,
  readSeenWhatsNewVersion,
  saveSeenWhatsNewVersion,
  type WhatsNewEntry,
} from "@/lib/whats-new";

function visibleStorage(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * A compact header control that opens the latest release notes.
 *
 * It starts closed on every visit, including the first, so a new reader is
 * never interrupted by a popup. The accent dot marks a version the reader has
 * not opened yet and disappears as soon as the panel opens.
 */
export function WhatsNewPanel({
  entries = WHATS_NEW_ENTRIES,
  currentVersion,
}: {
  entries?: ReadonlyArray<WhatsNewEntry>;
  /** Version of this build; defaults to the newest entry's version. */
  currentVersion?: string;
}) {
  const { t: tr } = useI18n();
  const targetVersion = currentVersion || latestWhatsNewVersion(entries);
  const [open, setOpen] = useState(false);
  const [unseen, setUnseen] = useState(false);

  useEffect(() => {
    if (!targetVersion || entries.length === 0) return;
    const storage = visibleStorage();
    const seen = readSeenWhatsNewVersion(storage);
    setUnseen(hasUnseenWhatsNew(seen, targetVersion));
  }, [entries.length, targetVersion]);

  if (entries.length === 0 || !targetVersion) return null;

  function show() {
    setOpen(true);
    setUnseen(false);
    saveSeenWhatsNewVersion(visibleStorage(), targetVersion!);
  }

  return (
    <>
      <button
        type="button"
        onClick={show}
        aria-label={tr("What's new")}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={tr("What's new")}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-edge text-muted transition hover:border-muted hover:bg-fg/5 hover:text-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-4 w-4"
          aria-hidden="true"
        >
          <path d="M12 3v2M12 19v2M5.6 5.6 7 7M17 17l1.4 1.4M3 12h2M19 12h2M5.6 18.4 7 17M17 7l1.4-1.4" />
          <circle cx="12" cy="12" r="3.5" />
        </svg>
        {unseen && (
          <span
            data-testid="whats-new-dot"
            aria-hidden="true"
            className="absolute end-1.5 top-1.5 h-2 w-2 rounded-full bg-accent"
          />
        )}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={tr("What's new")}>
        <div className="space-y-4">
          {entries.map((entry) => (
            <article key={entry.version} className="space-y-2">
              <header>
                <p className="text-xs font-medium uppercase tracking-wide text-muted">
                  {tr("Version {0}", { "0": entry.version })}
                  {entry.date ? ` · ${entry.date}` : ""}
                </p>
                <h3 className="text-sm font-semibold text-fg">{tr(entry.title)}</h3>
              </header>
              {entry.changes.length > 0 ? (
                <ul className="list-disc space-y-1 ps-5 text-sm text-muted">
                  {entry.changes.map((change) => (
                    <li key={change}>{tr(change)}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">{tr("No details for this release.")}</p>
              )}
            </article>
          ))}
        </div>
      </Dialog>
    </>
  );
}
