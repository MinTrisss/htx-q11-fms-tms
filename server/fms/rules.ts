export interface Period {
  startDate: string;
  endDate?: string | null;
}
export const timeZone = 'Asia/Ho_Chi_Minh';
export const defaultReminderDays = 15;

const calendar = new Intl.DateTimeFormat('en-CA', {
  timeZone,
  calendar: 'gregory',
  numberingSystem: 'latn',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function calendarDay(value: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new RangeError('Ngày phải có định dạng YYYY-MM-DD.');
  }
  const date = new Date(value + 'T00:00:00.000Z');
  const milliseconds = date.getTime();
  if (
    !Number.isFinite(milliseconds) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new RangeError('Ngày không hợp lệ.');
  }
  return milliseconds / 86_400_000;
}

export function localDate(now: Date) {
  const parts = calendar.formatToParts(now);
  return ['year', 'month', 'day']
    .map((type) => parts.find((part) => part.type === type)!.value)
    .join('-');
}

export function normalizeLicensePlate(input: string) {
  if (typeof input !== 'string')
    throw new TypeError('Biển số xe phải là văn bản.');
  const plate = input
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[\s.-]+/g, '');
  if (!/^[A-Z0-9]{1,24}$/.test(plate)) {
    throw new RangeError(
      'Biển số xe chỉ được chứa chữ cái A–Z, chữ số và dấu phân cách hợp lệ.',
    );
  }
  return plate;
}

export function validateBadgeDates(issueDate: string, expiryDate: string) {
  if (calendarDay(expiryDate) < calendarDay(issueDate)) {
    throw new RangeError('Ngày hết hạn phải bằng hoặc sau ngày cấp.');
  }
}

export function badgeExpiration(
  expiryDate: string | null,
  { now = new Date(), reminderDays = defaultReminderDays } = {},
) {
  if (!Number.isSafeInteger(reminderDays) || reminderDays < 0) {
    throw new RangeError('Số ngày nhắc phải là số nguyên không âm.');
  }
  if (expiryDate == null) return { status: 'missing', remainingDays: null };
  const remainingDays = calendarDay(expiryDate) - calendarDay(localDate(now));
  let status = 'valid';
  if (remainingDays < 0) status = 'expired';
  else if (remainingDays === 0) status = 'expires_today';
  else if (remainingDays <= reminderDays) status = 'expiring';
  return { status, remainingDays };
}

export function shouldRemind(
  {
    vehicleStatus,
    isCurrent,
    expiryDate,
  }: { vehicleStatus: string; isCurrent: boolean; expiryDate: string },
  options?: { now?: Date; reminderDays?: number },
) {
  if (vehicleStatus !== 'active' || !isCurrent) return false;
  const { status } = badgeExpiration(expiryDate, options);
  return status === 'expiring' || status === 'expires_today';
}

// Assignment periods are [start, end). A null end represents an open period.
export function assignmentsOverlap(first: Period, second: Period) {
  const range = ({ startDate, endDate }: Period) => {
    const start = calendarDay(startDate);
    const end = endDate == null ? Infinity : calendarDay(endDate);
    if (end <= start)
      throw new RangeError('Ngày kết thúc phải sau ngày bắt đầu.');
    return { start, end };
  };
  const a = range(first);
  const b = range(second);
  return a.start < b.end && b.start < a.end;
}

export function scalarText(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
    ? String(value)
    : '';
}
