const DAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;

/**
 * Compute the next ISO timestamp in Asia/Kolkata (+05:30) for an RRULE-style repeat_rule.
 * Supports: DAILY, WEEKDAYS, WEEKLY;BYDAY=TU, MONTHLY;BYMONTHDAY=1
 */
export function nextOccurrenceIso(baseIso: string | undefined, repeatRule: string): string {
  const base = baseIso ? new Date(baseIso) : new Date();
  const rule = repeatRule.trim().toUpperCase();

  // Shift to IST (+05:30) wall-clock for calendar arithmetic
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
  const ist = new Date(base.getTime() + IST_OFFSET_MS);

  if (rule === "DAILY") {
    ist.setUTCDate(ist.getUTCDate() + 1);
  } else if (rule === "WEEKDAYS") {
    do {
      ist.setUTCDate(ist.getUTCDate() + 1);
    } while (ist.getUTCDay() === 0 || ist.getUTCDay() === 6);
  } else if (rule.startsWith("WEEKLY")) {
    const byDayMatch = rule.match(/BYDAY=([A-Z]{2})/);
    if (byDayMatch) {
      const targetDay = DAY_CODES.indexOf(byDayMatch[1] as (typeof DAY_CODES)[number]);
      if (targetDay >= 0) {
        let diff = (targetDay - ist.getUTCDay() + 7) % 7;
        if (diff === 0) diff = 7;
        ist.setUTCDate(ist.getUTCDate() + diff);
      } else {
        ist.setUTCDate(ist.getUTCDate() + 7);
      }
    } else {
      ist.setUTCDate(ist.getUTCDate() + 7);
    }
  } else if (rule.startsWith("MONTHLY")) {
    const byMonthDay = rule.match(/BYMONTHDAY=(\d+)/);
    ist.setUTCMonth(ist.getUTCMonth() + 1);
    if (byMonthDay) {
      const day = Math.min(28, Math.max(1, Number(byMonthDay[1])));
      ist.setUTCDate(day);
    }
  } else {
    ist.setUTCDate(ist.getUTCDate() + 1);
  }

  return new Date(ist.getTime() - IST_OFFSET_MS).toISOString();
}
