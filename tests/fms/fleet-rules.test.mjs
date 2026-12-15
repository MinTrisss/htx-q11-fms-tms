import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assignmentsOverlap,
  badgeExpiration,
  normalizeLicensePlate,
  shouldRemind,
  validateBadgeDates,
} from '../../server/fms/rules.ts';

const now = new Date('2026-12-11T00:00:00Z');

for (const [expiryDate, expected] of [
  ['2026-12-27', { status: 'valid', remainingDays: 16 }],
  ['2026-12-26', { status: 'expiring', remainingDays: 15 }],
  ['2026-12-12', { status: 'expiring', remainingDays: 1 }],
  ['2026-12-11', { status: 'expires_today', remainingDays: 0 }],
  ['2026-12-10', { status: 'expired', remainingDays: -1 }],
  [null, { status: 'missing', remainingDays: null }],
]) {
  test('phân loại phù hiệu có ngày hết hạn ' + expiryDate, () => {
    assert.deepEqual(badgeExpiration(expiryDate, { now }), expected);
  });
}

test('ngày Việt Nam đổi lúc 17:00 UTC', () => {
  const before = new Date('2026-12-10T16:59:59.999Z');
  const after = new Date('2026-12-10T17:00:00.000Z');
  assert.equal(badgeExpiration('2026-12-11', { now: before }).remainingDays, 1);
  assert.equal(badgeExpiration('2026-12-11', { now: after }).remainingDays, 0);
});

test('chấp nhận ngưỡng 10 ngày và từ chối ngưỡng âm', () => {
  assert.equal(
    badgeExpiration('2026-12-22', { now, reminderDays: 10 }).status,
    'valid',
  );
  assert.equal(
    badgeExpiration('2026-12-21', { now, reminderDays: 10 }).status,
    'expiring',
  );
  assert.throws(
    () => badgeExpiration('2026-12-21', { now, reminderDays: -1 }),
    RangeError,
  );
});

test('chuẩn hóa các cách nhập cùng một biển số', () => {
  assert.equal(normalizeLicensePlate(' ｔｅｓｔ-０１.２３ '), 'TEST0123');
  assert.equal(normalizeLicensePlate('TEST0123'), 'TEST0123');
  assert.throws(() => normalizeLicensePlate('TEST/0123'), RangeError);
  assert.throws(() => normalizeLicensePlate('---'), RangeError);
});

test('từ chối ngày hết hạn trước ngày cấp và ngày lịch không hợp lệ', () => {
  assert.doesNotThrow(() => validateBadgeDates('2028-02-29', '2028-02-29'));
  assert.throws(
    () => validateBadgeDates('2026-12-12', '2026-12-11'),
    RangeError,
  );
  assert.throws(
    () => validateBadgeDates('2026-02-30', '2026-12-11'),
    RangeError,
  );
});

test('xét toàn bộ cửa sổ nhắc, bỏ qua phù hiệu cũ và xe ngừng hoạt động', () => {
  const current = {
    vehicleStatus: 'active',
    isCurrent: true,
    expiryDate: '2026-12-24',
  };
  assert.equal(shouldRemind(current, { now }), true);
  assert.equal(shouldRemind({ ...current, isCurrent: false }, { now }), false);
  assert.equal(
    shouldRemind({ ...current, vehicleStatus: 'inactive' }, { now }),
    false,
  );
  assert.equal(
    shouldRemind({ ...current, expiryDate: '2026-12-10' }, { now }),
    false,
  );
});

test('phát hiện khoảng phân công chồng nhau và cho phép chuyển giao cùng ngày', () => {
  const former = { startDate: '2026-12-01', endDate: '2026-12-11' };
  assert.equal(assignmentsOverlap(former, { startDate: '2026-12-10' }), true);
  assert.equal(assignmentsOverlap(former, { startDate: '2026-12-11' }), false);
  assert.equal(
    assignmentsOverlap(
      { startDate: '2026-12-11' },
      { startDate: '2027-01-01' },
    ),
    true,
  );
  assert.throws(
    () =>
      assignmentsOverlap(former, {
        startDate: '2026-12-11',
        endDate: '2026-12-11',
      }),
    RangeError,
  );
});
