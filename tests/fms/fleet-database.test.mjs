import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createDatabaseManager, createMigrator } from '@nocobase/db';
import sqlite from '@nocobase/db-sqlite';
import { createFleetService } from '../../server/fms/fleet-service.ts';

test('migration và giao dịch FMS trên SQLite trong bộ nhớ', async (t) => {
  const db = createDatabaseManager({
    default: 'main',
    connections: { main: sqlite({ filename: ':memory:' }) },
  });
  t.after(() => db.destroy());
  await db.connect();
  const migrator = createMigrator({
    database: db,
    packageName: 'fleet',
    directory: fileURLToPath(
      new URL('../../database/main/migrations/', import.meta.url),
    ),
    extensions: ['.ts'],
  });
  await migrator.latest();

  const create = async (collection, values) =>
    (await db.repository(collection).createOne({ values })).record;
  const timestamp = '2026-12-11T00:00:00.000Z';
  const service = createFleetService(db);
  const person = await create('persons', {
    full_name: 'Hồ sơ giả lập 01',
    created_at: timestamp,
    updated_at: timestamp,
  });
  const otherPerson = await create('persons', {
    full_name: 'Hồ sơ giả lập 02',
    created_at: timestamp,
    updated_at: timestamp,
  });
  const owner = await create('owners', {
    owner_code: 'TEST-OWNER-01',
    person_id: person.id,
  });
  const driver = await create('drivers', {
    driver_code: 'TEST-DRIVER-01',
    person_id: person.id,
  });
  const otherDriver = await create('drivers', {
    driver_code: 'TEST-DRIVER-02',
    person_id: otherPerson.id,
  });

  await t.test('dùng chung hồ sơ và một chủ xe có nhiều xe', async () => {
    assert.equal(owner.person_id, driver.person_id);
    const vehicles = db.repository('vehicles');
    await service.createVehicle({
      vehicle_code: 'TEST-VEHICLE-01',
      license_plate: 'test-001',
      owner_id: owner.id,
      transport_type: 'cargo',
      payload_capacity_kg: '1500.00',
    });
    await service.createVehicle({
      vehicle_code: 'TEST-VEHICLE-02',
      license_plate: 'TEST002',
      owner_id: owner.id,
      transport_type: 'passenger',
      seating_capacity: 12,
    });
    assert.equal(await vehicles.count({ filter: { owner_id: owner.id } }), 2);
    await assert.rejects(
      service.createVehicle({
        vehicle_code: 'TEST-DUPLICATE',
        license_plate: ' test.001 ',
        owner_id: owner.id,
        transport_type: 'cargo',
      }),
      /unique/i,
    );
  });

  const vehicle = await db
    .repository('vehicles')
    .findOne({ filter: { vehicle_code: 'TEST-VEHICLE-01' } });

  await t.test(
    'chặn phân công chồng lấn và giữ lịch sử khi đổi tài xế',
    async () => {
      const former = await service.assignDriver({
        vehicleId: vehicle.id,
        driverId: driver.id,
        startDate: '2026-12-01',
      });
      const replacement = {
        vehicleId: vehicle.id,
        driverId: otherDriver.id,
        startDate: '2026-12-11',
      };
      await assert.rejects(
        service.assignDriver(replacement),
        /khoảng ngày này/,
      );
      const next = await service.assignDriver({
        ...replacement,
        replacesAssignmentId: former.id,
      });
      const history = db.repository('driver_assignments');
      const ended = await history.findOne({ filter: { id: former.id } });
      assert.equal(ended.end_date, '2026-12-11');
      assert.equal(ended.status, 'ended');
      assert.equal(next.driver_id, otherDriver.id);
      assert.equal(
        await history.count({ filter: { vehicle_id: vehicle.id } }),
        2,
      );
    },
  );

  let current;
  await t.test(
    'gia hạn liên kết phù hiệu cũ và khôi phục trạng thái nếu ghi thất bại',
    async () => {
      const badge = {
        vehicleId: vehicle.id,
        badgeNumber: 'TEST-BADGE-01',
        badgeType: 'cargo',
        issueDate: '2026-11-01',
        expiryDate: '2026-12-26',
      };
      await assert.rejects(
        service.renewBadge({ ...badge, expiryDate: '2026-10-31' }),
        /Ngày hết hạn/,
      );
      const original = await service.renewBadge(badge);
      await assert.rejects(service.renewBadge({ ...badge, badgeNumber: null }));
      const badges = db.repository('vehicle_badges');
      assert.equal(
        (await badges.findOne({ filter: { id: original.id } })).is_current,
        true,
      );
      current = await service.renewBadge({
        ...badge,
        badgeNumber: 'TEST-BADGE-02',
        issueDate: '2026-12-11',
        expiryDate: '2027-12-11',
      });
      assert.equal(current.previous_badge_id, original.id);
      assert.equal(current.vehicle_id, vehicle.id);
      assert.equal(
        (await badges.findOne({ filter: { id: original.id } })).is_current,
        false,
      );
      assert.equal(
        await badges.count({
          filter: { vehicle_id: vehicle.id, is_current: true },
        }),
        1,
      );
    },
  );

  await t.test(
    'cấu hình mặc định và khóa chống trùng lịch sử gửi',
    async () => {
      const settings = await create('fleet_settings', { key: 'default' });
      assert.equal(settings.reminder_days, 15);
      assert.equal(settings.time_zone, 'Asia/Ho_Chi_Minh');
      const log = {
        vehicle_id: vehicle.id,
        badge_id: current.id,
        reminder_days: 15,
        recipient: 'TEST-RECIPIENT-01',
        message: 'Dữ liệu kiểm thử.',
      };
      await create('notification_logs', log);
      await assert.rejects(create('notification_logs', log), /unique/i);
    },
  );

  await migrator.rollback();
  assert.equal(await db.collections().get('vehicles'), undefined);
  await migrator.latest();
  assert.equal(await db.repository('vehicles').count(), 0);
});
