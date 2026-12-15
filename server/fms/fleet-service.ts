import { scalarText } from './rules.js';
import type { DatabaseManager, DatabaseConnection } from '@nocobase/db';
export interface BadgeInput {
  vehicleId: number;
  badgeNumber: string;
  badgeType: string;
  issueDate: string;
  expiryDate: string;
  issuingAuthority?: string;
  notes?: string;
}
export interface AssignmentInput {
  vehicleId: number;
  driverId: number;
  startDate: string;
  endDate?: string | null;
  replacesAssignmentId?: number;
  notes?: string;
}
import {
  assignmentsOverlap,
  normalizeLicensePlate,
  validateBadgeDates,
} from './rules.js';

export function createFleetService(
  database: DatabaseManager | DatabaseConnection,
) {
  return {
    async createVehicle(values: Record<string, unknown>) {
      const timestamp = new Date().toISOString();
      return (
        await database.repository('vehicles').createOne({
          values: {
            ...values,
            license_plate: normalizeLicensePlate(
              scalarText(values.license_plate),
            ),
            created_at: timestamp,
            updated_at: timestamp,
          },
        })
      ).record;
    },

    async renewBadge({
      vehicleId,
      badgeNumber,
      badgeType,
      issueDate,
      expiryDate,
      issuingAuthority,
      notes,
    }: BadgeInput) {
      validateBadgeDates(issueDate, expiryDate);
      return database.transaction(async (connection) => {
        const timestamp = await lockVehicle(connection, vehicleId);
        const badges = connection.repository('vehicle_badges');
        const current = await badges.findMany({
          filter: { vehicle_id: vehicleId, is_current: true },
        });
        if (current.length > 1) {
          throw new Error(
            'Phương tiện có nhiều phù hiệu hiện hành. Cần kiểm tra hồ sơ.',
          );
        }
        const previous = current[0];
        if (previous) {
          await badges.updateOne({
            filter: { id: Number(previous.id) },
            values: { is_current: false, updated_at: timestamp },
          });
        }
        return (
          await badges.createOne({
            values: {
              vehicle_id: vehicleId,
              badge_number: badgeNumber,
              badge_type: badgeType,
              issue_date: issueDate,
              expiry_date: expiryDate,
              issuing_authority: issuingAuthority ?? null,
              notes: notes ?? null,
              previous_badge_id: previous?.id ?? null,
              is_current: true,
              created_at: timestamp,
              updated_at: timestamp,
            },
          })
        ).record;
      });
    },

    async assignDriver({
      vehicleId,
      driverId,
      startDate,
      endDate,
      replacesAssignmentId,
      notes,
    }: AssignmentInput) {
      const period = { startDate, endDate };
      assignmentsOverlap(period, period);
      return database.transaction(async (connection) => {
        await lockVehicle(connection, vehicleId);
        const assignments = connection.repository('driver_assignments');
        const history = await assignments.findMany({
          filter: { vehicle_id: vehicleId },
        });
        const replacement =
          replacesAssignmentId == null
            ? undefined
            : history.find(
                (record) =>
                  record.id === replacesAssignmentId &&
                  record.status === 'active' &&
                  record.end_date == null &&
                  scalarText(record.start_date) < startDate,
              );
        if (replacesAssignmentId != null && !replacement) {
          throw new Error(
            'Không thể kết thúc phân công được chọn vào ngày bắt đầu mới.',
          );
        }

        const overlaps = history.some(
          (record) =>
            record.status !== 'cancelled' &&
            assignmentsOverlap(period, {
              startDate: scalarText(record.start_date),
              endDate:
                record === replacement
                  ? startDate
                  : record.end_date == null
                    ? null
                    : scalarText(record.end_date),
            }),
        );
        if (overlaps)
          throw new Error(
            'Phương tiện đã có phân công tài xế trong khoảng ngày này.',
          );

        if (replacement) {
          await assignments.updateOne({
            filter: { id: Number(replacement.id) },
            values: { end_date: startDate, status: 'ended' },
          });
        }
        return (
          await assignments.createOne({
            values: {
              vehicle_id: vehicleId,
              driver_id: driverId,
              start_date: startDate,
              end_date: endDate ?? null,
              notes: notes ?? null,
            },
          })
        ).record;
      });
    },
  };
}

// Make the same vehicle row the first write in both operations. PostgreSQL holds
// its row lock and SQLite holds its write lock until the transaction finishes.
async function lockVehicle(connection: DatabaseConnection, vehicleId: number) {
  const timestamp = new Date().toISOString();
  const { record } = await connection.repository('vehicles').updateOne({
    filter: { id: vehicleId },
    values: { updated_at: timestamp },
  });
  if (!record) throw new Error('Không tìm thấy phương tiện.');
  return timestamp;
}
