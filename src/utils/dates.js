export const APP_TIME_ZONE = 'America/Sao_Paulo';

const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

function zoneOffsetMinutes(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const value = Object.fromEntries(parts.map((part) => [part.type, Number(part.value)]));
  const asUtc = Date.UTC(value.year, value.month - 1, value.day, value.hour, value.minute, value.second);
  return (asUtc - date.getTime()) / 60000;
}

export function zonedLocalToDate(localValue, timeZone = APP_TIME_ZONE) {
  const match = LOCAL_DATE_TIME.exec(localValue);
  if (!match) {
    return null;
  }
  const [, year, month, day, hour, minute, second = '0'] = match.map((part) => part);
  const naiveUtc = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second)
  );
  const firstGuess = new Date(naiveUtc - zoneOffsetMinutes(new Date(naiveUtc), timeZone) * 60000);
  const corrected = new Date(naiveUtc - zoneOffsetMinutes(firstGuess, timeZone) * 60000);
  return Number.isNaN(corrected.getTime()) ? null : corrected;
}

export function parseDateTimeInput(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (LOCAL_DATE_TIME.test(trimmed)) {
    return zonedLocalToDate(trimmed);
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(trimmed)) {
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

export function isValidDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function todayInAppZone() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: APP_TIME_ZONE }).format(new Date());
}

const dateTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone: APP_TIME_ZONE,
  dateStyle: 'short',
  timeStyle: 'short',
});
const dateFormatter = new Intl.DateTimeFormat('pt-BR', { timeZone: APP_TIME_ZONE, dateStyle: 'short' });
const timeFormatter = new Intl.DateTimeFormat('pt-BR', { timeZone: APP_TIME_ZONE, timeStyle: 'short' });
const weekdayFormatter = new Intl.DateTimeFormat('pt-BR', { timeZone: APP_TIME_ZONE, weekday: 'long' });

export function formatDateTimeBR(value) {
  return value ? dateTimeFormatter.format(new Date(value)) : '—';
}

export function formatDateBR(value) {
  if (!value) {
    return '—';
  }
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-');
    return `${day}/${month}/${year}`;
  }
  return dateFormatter.format(new Date(value));
}

export function formatTimeBR(value) {
  return value ? timeFormatter.format(new Date(value)) : '—';
}

export function formatWeekdayBR(value) {
  return weekdayFormatter.format(new Date(value));
}

export function addDays(dateOnly, days) {
  const [year, month, day] = dateOnly.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

export function startOfWeek(dateOnly) {
  const [year, month, day] = dateOnly.split('-').map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const diff = weekday === 0 ? -6 : 1 - weekday;
  return addDays(dateOnly, diff);
}
