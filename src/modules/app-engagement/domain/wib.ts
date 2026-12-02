const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

export function wibDateString(now: Date): string {
  return new Date(now.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 10);
}

export function shiftCalendarDate(ymd: string, deltaDays: number): string {
  const utc = new Date(`${ymd}T00:00:00.000Z`);
  utc.setUTCDate(utc.getUTCDate() + deltaDays);
  return utc.toISOString().slice(0, 10);
}

export function wibHour(d: Date): number {
  return new Date(d.getTime() + WIB_OFFSET_MS).getUTCHours();
}

export function startOfWibDayUtc(ymd: string): Date {
  return new Date(`${ymd}T00:00:00+07:00`);
}

export function lastNDaysWib(endYmd: string, n: number): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    out.push(shiftCalendarDate(endYmd, -i));
  }
  return out;
}

export function windowStartFromDays(endYmd: string, days: number): Date {
  const startYmd = shiftCalendarDate(endYmd, -(days - 1));
  return startOfWibDayUtc(startYmd);
}