import { scalarText } from './rules.js';
import { where } from './filter.js';
import type { DatabaseConnection, RepositoryPolicy } from '@nocobase/db';
import { ApiError } from '@nocobase/app-server/router';
import { randomUUID } from 'node:crypto';
import {
  badgeExpiration,
  normalizeLicensePlate,
  localDate,
  shouldRemind,
} from './rules.js';
import { createFleetService } from './fleet-service.js';
import {
  entityTables,
  ownerSchema,
  driverSchema,
  vehicleSchema,
  type Entity,
} from './schemas.js';

export type Row = import('@nocobase/db').RepositoryRecord;
export type Policies = Record<string, RepositoryPolicy>;
export function problem(
  reason: string,
  message: string,
  status:
    | 'FAILED_PRECONDITION'
    | 'NOT_FOUND'
    | 'PERMISSION_DENIED' = 'FAILED_PRECONDITION',
): never {
  throw new ApiError({ status, reason, domain: 'fms', message });
}
// Bind every nested transaction and repository to the operation's policy, including related lookups.
export function scoped(
  db: DatabaseConnection,
  policies: Policies,
): DatabaseConnection {
  return new Proxy(db, {
    get(target, key) {
      if (key === 'repository')
        return (name: string) =>
          target.repository(name).withPolicy(
            policies[name] ?? {
              read: false,
              create: false,
              update: false,
              delete: false,
            },
          );
      if (key === 'transaction')
        return <T>(fn: (connection: DatabaseConnection) => Promise<T>) =>
          target.transaction((connection) => fn(scoped(connection, policies)));
      const value: unknown = Reflect.get(target, key, target);
      return value;
    },
  });
}
export async function saveRecord(
  db: DatabaseConnection,
  entity: Entity,
  input: Record<string, unknown>,
  recordId?: number,
): Promise<Row> {
  if (!['owners', 'drivers', 'vehicles'].includes(entity))
    problem(
      'FMS_IMMUTABLE_HISTORY',
      'Lịch sử chỉ thay đổi qua thao tác nghiệp vụ.',
    );
  const schema =
    entity === 'owners'
      ? ownerSchema
      : entity === 'drivers'
        ? driverSchema
        : vehicleSchema;
  const parsed = schema.safeParse(input);
  if (!parsed.success)
    problem(
      'FMS_INVALID_INPUT',
      'Vui lòng kiểm tra các trường bắt buộc và định dạng dữ liệu.',
    );
  const values: Row = { ...parsed.data };
  const now = new Date().toISOString();
  const repo = db.repository(entityTables[entity]);
  const previous = recordId
    ? await repo.findOne({ filter: { id: recordId } })
    : null;
  if (recordId && !previous)
    problem('FMS_NOT_FOUND', 'Không tìm thấy hồ sơ.', 'NOT_FOUND');
  if (entity === 'vehicles') {
    if (
      !(await db
        .repository('owners')
        .findOne({ filter: { id: Number(values.owner_id) } }))
    )
      problem(
        'FMS_OWNER_REQUIRED',
        'Chủ xe không tồn tại hoặc ngoài phạm vi được cấp.',
      );
    values.license_plate = normalizeLicensePlate(
      scalarText(values.license_plate),
    );
    values.updated_at = now;
    if (!recordId) values.created_at = now;
  } else {
    const personValues: Row = {};
    for (const field of [
      'full_name',
      'phone',
      'email',
      'identity_number',
      'identity_issued_date',
      'identity_issued_place',
      'date_of_birth',
      'address',
    ]) {
      personValues[field] = values[field] ?? null;
      delete values[field];
    }
    personValues.updated_at = now;
    const personId = previous?.person_id ?? values.person_id;
    if (personId) {
      const person = await db
        .repository('persons')
        .findOne({ filter: { id: Number(personId) } });
      if (!person)
        problem(
          'FMS_PERSON_REQUIRED',
          'Hồ sơ cá nhân không tồn tại hoặc ngoài phạm vi được cấp.',
        );
      // An explicit shared person keeps their existing identity; updates are permitted only through Edit.
      if (recordId)
        await db.repository('persons').updateOne({
          filter: { id: Number(personId) },
          values: personValues,
        });
      values.person_id = personId;
    } else {
      const result = await db
        .repository('persons')
        .createOne({ values: { ...personValues, created_at: now } });
      values.person_id = result.record.id;
    }
  }
  const result = recordId
    ? await repo.updateOne({ filter: { id: recordId }, values })
    : await repo.createOne({ values });
  return result.record;
}
export const businessService = (db: DatabaseConnection) =>
  createFleetService(db);
export async function getSettings(db: DatabaseConnection) {
  const row = await db
    .repository('fleet_settings')
    .findOne({ filter: { key: 'default' } });
  let recipients: unknown = row?.recipient_user_ids;
  if (typeof recipients === 'string') recipients = JSON.parse(recipients);
  return {
    key: 'default',
    reminder_days: Number(row?.reminder_days ?? 15),
    daily_check_time: scalarText(row?.daily_check_time ?? '08:00:00').slice(
      0,
      8,
    ),
    time_zone: 'Asia/Ho_Chi_Minh' as const,
    channel: 'in_app' as const,
    recipient_user_ids: Array.isArray(recipients)
      ? recipients.filter((v): v is string => typeof v === 'string')
      : [],
  };
}
export async function decorate(
  db: DatabaseConnection,
  entity: Entity,
  rows: Row[],
) {
  // Bounded batched relations; never one query per row.
  if (!rows.length) return rows;
  if (entity === 'owners' || entity === 'drivers') {
    const persons = await db.repository('persons').findMany({
      filter: where({ id: { $in: rows.map((r) => Number(r.person_id)) } }),
    });
    const byId = new Map(persons.map((p) => [p.id, p]));
    return rows.flatMap((r) => {
      const p = byId.get(Number(r.person_id));
      return p ? [{ ...p, ...r, full_name: p.full_name, phone: p.phone }] : [];
    });
  }
  if (entity === 'vehicles') {
    const owners = await db.repository('owners').findMany({
      filter: where({ id: { $in: rows.map((r) => Number(r.owner_id)) } }),
    });
    const people = owners.length
      ? await db.repository('persons').findMany({
          filter: where({
            id: { $in: owners.map((r) => Number(r.person_id)) },
          }),
        })
      : [];
    const peopleById = new Map(people.map((r) => [r.id, r.full_name]));
    const ownersById = new Map(
      owners.map((r) => [r.id, peopleById.get(r.person_id)]),
    );
    return rows.map((r) => ({
      ...r,
      owner_name: ownersById.get(r.owner_id) ?? null,
    }));
  }
  if (entity === 'assignments') {
    const vehicles = await db.repository('vehicles').findMany({
      filter: where({ id: { $in: rows.map((r) => Number(r.vehicle_id)) } }),
    });
    const drivers = await db.repository('drivers').findMany({
      filter: where({ id: { $in: rows.map((r) => Number(r.driver_id)) } }),
    });
    const people = drivers.length
      ? await db.repository('persons').findMany({
          filter: where({
            id: { $in: drivers.map((r) => Number(r.person_id)) },
          }),
        })
      : [];
    const vehicleNames = new Map(vehicles.map((r) => [r.id, r.license_plate]));
    const peopleNames = new Map(people.map((r) => [r.id, r.full_name]));
    const driverNames = new Map(
      drivers.map((r) => [r.id, peopleNames.get(r.person_id)]),
    );
    return rows.map((r) => ({
      ...r,
      license_plate: vehicleNames.get(r.vehicle_id) ?? null,
      driver_name: driverNames.get(r.driver_id) ?? null,
    }));
  }
  if (entity === 'badges') {
    const settings = await getSettings(db);
    return rows.map((r) => ({
      ...r,
      ...badgeExpiration(scalarText(r.expiry_date), {
        reminderDays: settings.reminder_days,
      }),
    }));
  }
  return rows;
}
export function expiryFilter(expiry: string, reminderDays: number): Row {
  const today = localDate(new Date());
  const cutoff = new Date(
    Date.parse(today + 'T00:00:00Z') + reminderDays * 86400000,
  )
    .toISOString()
    .slice(0, 10);
  if (expiry === 'expired') return { expiry_date: { $lt: today } };
  if (expiry === 'expires_today') return { expiry_date: today };
  if (expiry === 'due') return { expiry_date: { $gte: today, $lte: cutoff } };
  if (expiry === 'expiring')
    return { expiry_date: { $gt: today, $lte: cutoff } };
  return { expiry_date: { $gt: cutoff } };
}
export async function checkBadges(
  db: DatabaseConnection,
  notify: (input: {
    to: string[];
    data: Row;
    idempotencyKey: string;
  }) => Promise<unknown>,
  source: string,
  id: string = randomUUID(),
) {
  const checks = db.repository('fmsChecks');
  const prior = await checks.findOne({ filter: { id } });
  if (prior?.status === 'succeeded') return prior;
  if (!prior)
    await checks.createOne({
      values: {
        id,
        source,
        status: 'running',
        startedAt: new Date().toISOString(),
      },
    });
  const settings = await getSettings(db);
  let examined = 0,
    submitted = 0,
    failed = 0;
  try {
    const vehicles = await db
      .repository('vehicles')
      .findMany({ filter: { status: 'active' } });
    const vehicleById = new Map(vehicles.map((v) => [v.id, v]));
    const badges = await db.repository('vehicle_badges').findMany({
      filter: where({
        is_current: true,
        ...expiryFilter('due', settings.reminder_days),
      }),
    });
    for (const badge of badges) {
      const vehicle = vehicleById.get(badge.vehicle_id);
      if (
        !vehicle ||
        !shouldRemind(
          {
            vehicleStatus: scalarText(vehicle.status),
            isCurrent: !!badge.is_current,
            expiryDate: scalarText(badge.expiry_date),
          },
          { reminderDays: settings.reminder_days },
        )
      )
        continue;
      examined++;
      for (const recipient of settings.recipient_user_ids) {
        const filter = {
          badge_id: Number(badge.id),
          notification_type: 'badge_expiry',
          reminder_days: settings.reminder_days,
          recipient,
          channel: 'in_app',
        };
        const logs = db.repository('notification_logs');
        const priorLog = await logs.findOne({ filter });
        if (priorLog?.status === 'sent') continue;
        const data = {
          plate: vehicle.license_plate,
          expiry: badge.expiry_date,
          badge: badge.badge_number,
        };
        // Stable payload and key across retries, including a crash after accepted delivery.
        const message = `Phù hiệu ${scalarText(data.badge)} của xe ${scalarText(data.plate)} hết hạn ngày ${scalarText(data.expiry)}.`;
        const log =
          priorLog ??
          (
            await logs.createOne({
              values: { ...filter, vehicle_id: vehicle.id, message },
            })
          ).record;
        try {
          const current = await db
            .repository('vehicle_badges')
            .findOne({ filter: { id: Number(badge.id), is_current: true } });
          if (!current) continue;
          await notify({
            to: [recipient],
            data,
            idempotencyKey: `fms.badge:${scalarText(badge.id)}:${settings.reminder_days}:${recipient}`,
          });
          await logs.updateOne({
            filter: { id: Number(log.id) },
            values: {
              status: 'sent',
              sent_at: new Date().toISOString(),
              error_message: null,
            },
          });
          submitted++;
        } catch {
          failed++;
          await logs.updateOne({
            filter: { id: Number(log.id) },
            values: {
              status: 'failed',
              error_message: 'FMS_NOTIFICATION_FAILED',
            },
          });
        }
      }
    }
    return (
      await checks.updateOne({
        filter: { id },
        values: {
          status: failed ? 'failed' : 'succeeded',
          examined,
          submitted,
          failed,
          finishedAt: new Date().toISOString(),
        },
      })
    ).record;
  } catch (error) {
    await checks.updateOne({
      filter: { id },
      values: {
        status: 'failed',
        examined,
        submitted,
        failed: failed + 1,
        finishedAt: new Date().toISOString(),
      },
    });
    throw error;
  }
}
