import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { databaseManagerToken } from '@nocobase/db';
import { createStandaloneServer } from '../../server/standalone.js';
import { checkBadges } from '../../server/fms/service.js';
import { localDate } from '../../server/fms/rules.js';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { defineRecordAccess } from '@nocobase/authorization/core';
import { fleet, tables } from '../../server/fms/resources.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  connections: ['main'],
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'fms-test-secret-at-least-32-characters' },
    notification: { channels: { inbox: { type: 'in-app' } } },
  },
});
const key = () => `${Date.now()}.${randomUUID()}`;
function json(body: unknown, method = 'POST', operation = key()) {
  return {
    method,
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://localhost',
      'Idempotency-Key': operation,
    },
    body: JSON.stringify(body),
  };
}

test('FMS runs on the actual application: CRUD, relations, idempotency, history, files and RBAC', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const ownerBody = {
    values: {
      owner_code: 'O-TEST',
      full_name: 'Chủ xe kiểm thử',
      phone: '0900000000',
    },
  };
  const operation = key();
  const ownerResponse = await admin.fetch(
    '/fms/records/owners',
    json(ownerBody, 'POST', operation),
  );
  expect(ownerResponse.status).toBe(200);
  const owner = (await ownerResponse.json()).data;
  const replay = await admin.fetch(
    '/fms/records/owners',
    json(ownerBody, 'POST', operation),
  );
  expect(replay.status).toBe(200);
  expect((await replay.json()).data.id).toBe(owner.id);
  const create = async (entity: string, values: Record<string, unknown>) => {
    const response = await admin.fetch(
      `/fms/records/${entity}`,
      json({ values }),
    );
    expect(response.status).toBe(200);
    return (await response.json()).data;
  };
  const driver = await create('drivers', {
    driver_code: 'D-TEST',
    full_name: 'Tài xế kiểm thử',
    person_id: owner.person_id,
  });
  expect(driver.person_id).toBe(owner.person_id);
  const vehicle = await create('vehicles', {
    vehicle_code: 'V-TEST',
    license_plate: 'test-001',
    owner_id: owner.id,
    transport_type: 'cargo',
  });
  expect(vehicle.license_plate).toBe('TEST001');
  const duplicate = await admin.fetch(
    '/fms/records/vehicles',
    json({
      values: {
        vehicle_code: 'V-TEST-OTHER',
        license_plate: 'test.001',
        owner_id: owner.id,
        transport_type: 'cargo',
      },
    }),
  );
  expect(duplicate.status).toBe(409);
  const assignment = {
    vehicleId: vehicle.id,
    driverId: driver.id,
    startDate: '2026-01-01',
  };
  const first = await admin.fetch('/fms/assign', json(assignment));
  expect(first.status).toBe(200);
  expect((await admin.fetch('/fms/assign', json(assignment))).status).toBe(400);
  const replace = await admin.fetch(
    '/fms/assign',
    json({
      ...assignment,
      startDate: '2026-02-01',
      replacesAssignmentId: (await first.json()).data.id,
    }),
  );
  expect(replace.status).toBe(200);
  const badge = {
    vehicleId: vehicle.id,
    badgeNumber: 'PH-TEST-01',
    badgeType: 'cargo',
    issueDate: '2026-01-01',
    expiryDate: '2027-01-01',
  };
  const original = await admin.fetch('/fms/renew', json(badge));
  expect(original.status).toBe(200);
  expect(
    (
      await admin.fetch(
        '/fms/renew',
        json({ ...badge, expiryDate: '2025-12-31' }),
      )
    ).status,
  ).toBe(400);
  const renewal = await admin.fetch(
    '/fms/renew',
    json({ ...badge, badgeNumber: 'PH-TEST-02', expiryDate: '2028-01-01' }),
  );
  expect(renewal.status).toBe(200);
  expect((await renewal.json()).data.previous_badge_id).toBe(
    (await original.json()).data.id,
  );
  const list = await admin.fetch(
    '/fms/records/owners?search=ki%E1%BB%83m&pageSize=1&sort=owner_code&direction=asc',
  );
  expect(list.status).toBe(200);
  expect((await list.json()).meta.total).toBe(1);
  expect(
    (await admin.fetch('/fms/records/vehicles?status=inactive')).status,
  ).toBe(200);
  expect(
    (
      await admin.fetch(`/fms/records/owners/${owner.id}`, {
        method: 'DELETE',
        headers: json({}).headers,
      })
    ).status,
  ).toBe(400);
  const form = new FormData();
  form.set('file', new File(['FMS TEST'], 'test.txt', { type: 'text/plain' }));
  const upload = await admin.fetch(`/fms/attachments/vehicles/${vehicle.id}`, {
    method: 'POST',
    headers: { Origin: 'http://localhost' },
    body: form,
  });
  expect(upload.status).toBe(200);
  const fileId = (await upload.json()).data.id;
  const download = await admin.fetch(`/fms/files/${fileId}`);
  expect(download.status).toBe(200);
  expect(await download.text()).toBe('FMS TEST');
  const newUser = async (username: string, role: string) => {
    const password = 'Fms-test-only-123!';
    const response = await admin.fetch(
      '/users',
      json({
        username,
        name: username,
        email: `${username}@example.test`,
        password,
        roleScopes: { app: [role] },
      }),
    );
    expect(response.status).toBe(201);
    return signIn(testApp, { username, password });
  };
  const viewer = await newUser('fmsviewer', 'fms-viewer');
  expect((await viewer.fetch('/fms/records/vehicles')).status).toBe(200);
  expect((await viewer.fetch(`/fms/files/${fileId}`)).status).toBe(200);
  expect(
    (await viewer.fetch('/fms/records/owners', json(ownerBody))).status,
  ).toBe(403);
  expect((await viewer.fetch('/fms/renew', json(badge))).status).toBe(403);
  expect((await viewer.fetch('/fms/settings')).status).toBe(403);
  const member = await newUser('fmsnogrant', 'member');
  expect((await member.fetch('/fms/dashboard')).status).toBe(403);
  expect((await member.fetch(`/fms/files/${fileId}`)).status).toBe(403);
  const staff = await newUser('fmsstaff', 'fms-staff');
  expect((await staff.fetch('/fms/assign', json(assignment))).status).toBe(403);
  expect(
    (
      await staff.fetch(
        '/fms/records/owners',
        json({ values: { owner_code: 'STAFF-O', full_name: 'Nhân viên tạo' } }),
      )
    ).status,
  ).toBe(200);
  const manager = await newUser('fmsmanager', 'fms-manager');
  expect((await manager.fetch('/fms/settings')).status).toBe(200);
  const currentSettings = (await (await manager.fetch('/fms/settings')).json())
    .data;
  const { key: _settingsKey, ...settingsValues } = currentSettings;
  expect((await manager.fetch('/fms/recipients')).status).toBe(200);
  expect(
    (
      await manager.fetch(
        '/fms/settings',
        json({ ...settingsValues, reminder_days: 10 }, 'PUT'),
      )
    ).status,
  ).toBe(200);
  expect(
    (
      await manager.fetch(
        '/fms/settings',
        json({ ...settingsValues, reminder_days: 15 }, 'PUT'),
      )
    ).status,
  ).toBe(200);
  expect((await manager.fetch('/fms/check', json({}))).status).toBe(200);
  // Direct in-process access without a session must still be denied by the real route.
  expect((await testApp.request('/fms/dashboard')).status).toBe(401);
});

test('expiry checks catch the full window and deduplicate stable notification events', async ({
  app,
}) => {
  const db = app.container.resolve(databaseManagerToken).connection();
  const timestamp = new Date().toISOString();
  const person = (
    await db.repository('persons').createOne({
      values: {
        full_name: 'Synthetic reminder',
        created_at: timestamp,
        updated_at: timestamp,
      },
    })
  ).record;
  const owner = (
    await db
      .repository('owners')
      .createOne({ values: { owner_code: 'REMINDER-O', person_id: person.id } })
  ).record;
  const vehicle = (
    await db.repository('vehicles').createOne({
      values: {
        vehicle_code: 'REMINDER-V',
        license_plate: 'REMINDER01',
        owner_id: owner.id,
        transport_type: 'cargo',
        created_at: timestamp,
        updated_at: timestamp,
      },
    })
  ).record;
  await db.repository('vehicle_badges').createOne({
    values: {
      vehicle_id: vehicle.id,
      badge_number: 'REMINDER-PH',
      badge_type: 'cargo',
      issue_date: '2020-01-01',
      expiry_date: localDate(new Date()),
      is_current: true,
      created_at: timestamp,
      updated_at: timestamp,
    },
  });
  let calls = 0;
  const notify = async () => {
    calls++;
  };
  await checkBadges(db, notify, 'test');
  await checkBadges(db, notify, 'test');
  expect(calls).toBe(1);
});

test('row scopes protect lists, record URLs and attachment bytes', async ({
  testApp,
  app,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const authorization = app.container.resolve(authorizationToken);
  authorization.recordAccess.define(
    defineRecordAccess('fms-test-none', (a) =>
      a
        .title('No vehicles (test)')
        .collections('vehicles')
        .resolver(() => false),
    ),
  );
  const scopes = Object.fromEntries(
    tables.map((t) => [t, t === 'vehicles' ? 'fms-test-none' : 'allRecords']),
  );
  await authorization.permissionSets.create({
    key: 'fms-test-scoped',
    grants: [fleet.reference().grant({ view: scopes })],
  });
  const account = await admin.fetch(
    '/users',
    json({
      username: 'fmsscoped',
      name: 'FMS scoped test',
      email: 'fmsscoped@example.test',
      password: 'Fms-test-only-123!',
      roleScopes: { app: ['fms-test-scoped'] },
    }),
  );
  expect(account.status).toBe(201);
  const session = await signIn(testApp, {
    username: 'fmsscoped',
    password: 'Fms-test-only-123!',
  });
  const vehicles = await session.fetch('/fms/records/vehicles');
  expect(vehicles.status).toBe(200);
  expect((await vehicles.json()).meta.total).toBe(0);
  const db = app.container.resolve(databaseManagerToken);
  const vehicle = (await db.repository('vehicles').findMany({ limit: 1 }))[0];
  expect(
    (await session.fetch(`/fms/records/vehicles/${Number(vehicle.id)}`)).status,
  ).toBe(404);
  const link = (
    await db.repository('fmsAttachments').findMany({ limit: 1 })
  )[0];
  expect(
    (await session.fetch(`/fms/files/${String(link.fileId)}`)).status,
  ).toBe(403);
});
