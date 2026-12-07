import type { SupportedLang } from "./schemas.js";

export interface TimezoneOption {
  id: string;
  labelRu: string;
  labelEn: string;
}

export const CLAN_TIMEZONE_PRESETS: TimezoneOption[] = [
  { id: "Europe/Moscow", labelRu: "Москва (МСК, UTC+3)", labelEn: "Moscow (MSK, UTC+3)" },
  { id: "Europe/Kyiv", labelRu: "Киев (EET/EEST)", labelEn: "Kyiv (EET/EEST)" },
  { id: "Europe/Minsk", labelRu: "Минск (UTC+3)", labelEn: "Minsk (UTC+3)" },
  { id: "Europe/Berlin", labelRu: "Берлин / Центральная Европа (CET)", labelEn: "Berlin / Central Europe (CET)" },
  { id: "Europe/London", labelRu: "Лондон (GMT/BST)", labelEn: "London (GMT/BST)" },
  { id: "Asia/Almaty", labelRu: "Алматы / Астана (UTC+5)", labelEn: "Almaty / Astana (UTC+5)" },
  { id: "Asia/Yekaterinburg", labelRu: "Екатеринбург (UTC+5)", labelEn: "Yekaterinburg (UTC+5)" },
  { id: "Asia/Novosibirsk", labelRu: "Новосибирск (UTC+7)", labelEn: "Novosibirsk (UTC+7)" },
  { id: "Asia/Vladivostok", labelRu: "Владивосток (UTC+10)", labelEn: "Vladivostok (UTC+10)" },
  { id: "America/New_York", labelRu: "Нью-Йорк (ET)", labelEn: "New York (ET)" },
  { id: "UTC", labelRu: "UTC (+0)", labelEn: "UTC (+0)" },
];

export function isValidTimeZone(timeZone: string): boolean {
  try {
    Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function getShortOffsetLabel(date: Date, timeZone?: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "shortOffset",
    }).formatToParts(date);
    const tzPart = parts.find((p) => p.type === "timeZoneName")?.value;
    if (tzPart) return tzPart;
  } catch {
    // fallback below
  }
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMin);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `GMT${sign}${h}` : `GMT${sign}${h}:${String(m).padStart(2, "0")}`;
}

export function getTimezoneOptions(detectedTz?: string): TimezoneOption[] {
  const cleanDetected = detectedTz && isValidTimeZone(detectedTz) ? detectedTz : undefined;
  const now = new Date();
  const list: TimezoneOption[] = [];

  if (cleanDetected && !CLAN_TIMEZONE_PRESETS.some((p) => p.id === cleanDetected)) {
    const offset = getShortOffsetLabel(now, cleanDetected);
    list.push({
      id: cleanDetected,
      labelRu: `Мой пояс (${cleanDetected}, ${offset})`,
      labelEn: `My timezone (${cleanDetected}, ${offset})`,
    });
  }

  for (const preset of CLAN_TIMEZONE_PRESETS) {
    if (preset.id === cleanDetected) {
      list.unshift({
        id: preset.id,
        labelRu: `Мой пояс · ${preset.labelRu}`,
        labelEn: `My timezone · ${preset.labelEn}`,
      });
    } else {
      list.push(preset);
    }
  }

  return list;
}

function getDatePartsInTimeZone(date: Date, timeZone?: string) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = fmt.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour) % 24,
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

function getTimeZoneOffsetMs(utcDate: Date, timeZone: string): number {
  const parts = getDatePartsInTimeZone(utcDate, timeZone);
  const asUtcMs = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
    0
  );
  const flooredUtcMs = Math.floor(utcDate.getTime() / 1000) * 1000;
  return asUtcMs - flooredUtcMs;
}

/**
 * Formats a Date into `YYYY-MM-DDTHH:mm` for `<input type="datetime-local">` in the given timezone.
 */
export function formatDateTimeInputValue(date: Date, timeZone?: string): string {
  const tz = timeZone && isValidTimeZone(timeZone) ? timeZone : undefined;
  const p = getDatePartsInTimeZone(date, tz);
  return `${String(p.year).padStart(4, "0")}-${String(p.month).padStart(2, "0")}-${String(
    p.day
  ).padStart(2, "0")}T${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

/**
 * Converts a `YYYY-MM-DDTHH:mm` string interpreted in `timeZone` into an exact UTC ISO string.
 */
export function zonedDateTimeToIso(localDateTime: string, timeZone: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(localDateTime.trim());
  if (!match) {
    throw new Error(`Invalid datetime-local value: ${localDateTime}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);

  if (!isValidTimeZone(timeZone)) {
    throw new Error(`Invalid IANA timeZone: ${timeZone}`);
  }

  const utcGuessMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const offset1 = getTimeZoneOffsetMs(new Date(utcGuessMs), timeZone);
  let candidateMs = utcGuessMs - offset1;
  const offset2 = getTimeZoneOffsetMs(new Date(candidateMs), timeZone);
  if (offset2 !== offset1) {
    candidateMs = utcGuessMs - offset2;
  }

  return new Date(candidateMs).toISOString();
}

export function formatOperationDateTime(
  isoOrDate: string | Date,
  lang: SupportedLang,
  timeZone?: string
): string {
  const date = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return String(isoOrDate);
  const tz = timeZone && isValidTimeZone(timeZone) ? timeZone : undefined;
  const locale = lang === "ru" ? "ru-RU" : "en-US";
  const formatted = date.toLocaleString(locale, {
    timeZone: tz,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const offsetLabel = getShortOffsetLabel(date, tz);
  return `${formatted} (${offsetLabel})`;
}
