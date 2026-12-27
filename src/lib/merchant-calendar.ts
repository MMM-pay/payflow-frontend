import type { ApiMandate } from "./api";
import { escapeIcsText, foldIcsLine, toIcsDate } from "./calendar";

export const MERCHANT_CALENDAR_FILENAME = "payflow-expected-charges.ics";

export interface MerchantCalendarOptions {
  /** Unix seconds. Injectable so tests do not depend on the wall clock. */
  now?: number;
  /** Maximum number of future events per mandate (default: 12). */
  horizon?: number;
}

/**
 * Builds an iCalendar (.ics) file for the merchant showing upcoming charges
 * they will collect from their active subscribers.
 *
 * Only `Active` mandates are included; paused/cancelled mandates are skipped.
 * Each mandate produces at most `horizon` future events (default 12) so the
 * calendar does not balloon for open-ended plans.
 */
export function buildMerchantChargesCalendar(
  mandates: ApiMandate[],
  options: MerchantCalendarOptions = {},
): string {
  const now = options.now ?? Math.floor(Date.now() / 1000);
  const horizon = options.horizon ?? 12;

  const active = mandates.filter((m) => m.status === "Active" && m.next_charge > 0);

  const events: string[] = [];
  for (const mandate of active) {
    let next = mandate.next_charge;
    const remaining =
      mandate.max_charges > 0
        ? Math.max(0, mandate.max_charges - mandate.charges_made)
        : Infinity;
    const count = Math.min(remaining === Infinity ? horizon : remaining, horizon);

    for (let i = 0; i < count; i++) {
      if (next < now) {
        if (mandate.period > 0) {
          const missed = Math.ceil((now - next) / mandate.period);
          next += missed * mandate.period;
        } else {
          break;
        }
      }

      const dtStart = toIcsDate(next);
      const dtEnd = toIcsDate(next + 15 * 60);
      const uid = `payflow-merchant-${mandate.id}-${next}@payflow`;
      const summary = escapeIcsText(
        `Charge from ${mandate.subscriber.slice(0, 8)}… — ${mandate.amount}`,
      );
      const description = escapeIcsText(
        `Subscriber: ${mandate.subscriber}\nMandate: ${mandate.id}\nAmount: ${mandate.amount}`,
      );

      events.push(
        [
          "BEGIN:VEVENT",
          foldIcsLine(`UID:${uid}`),
          `DTSTART:${dtStart}`,
          `DTEND:${dtEnd}`,
          foldIcsLine(`SUMMARY:${summary}`),
          foldIcsLine(`DESCRIPTION:${description}`),
          "END:VEVENT",
        ].join("\r\n"),
      );

      if (mandate.period <= 0) break;
      next += mandate.period;
    }
  }

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Payflow//Merchant Expected Charges//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...events,
    "END:VCALENDAR",
  ].join("\r\n");
}
