import { scalarText } from '../fms/rules.js';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { authenticationToken } from '@nocobase/app-plugin-authentication/server';
import {
  authorizationToken,
  type AuthorizationEnv,
} from '@nocobase/app-plugin-authorization/server';
import { databaseManagerToken } from '@nocobase/db';
import { driveManagerToken } from '@nocobase/app-server/drive';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponses,
  apiValidator,
  defineApiRoutes,
  describeRoute,
  executeIdempotentMutation,
  dataResponse,
} from '@nocobase/app-server/router';
import {
  isUniqueConstraintViolation,
  type DatabaseConnection,
} from '@nocobase/db';
import { serverFileRepositoryManagerToken } from '@nocobase/app-plugin-file/server';
import {
  assignmentSchema,
  badgeSchema,
  entitySchema,
  entityTables,
  listSchema,
  settingsSchema,
} from '../fms/schemas.js';
import {
  businessService,
  decorate,
  expiryFilter,
  getSettings,
  problem,
  saveRecord,
  scoped,
  type Policies,
  type Row,
} from '../fms/service.js';
import { runBadgeCheck } from '../fms/notifications.js';
import { where } from '../fms/filter.js';
import { syncFmsSchedule } from '../providers/fms.js';

const anyResult = z.unknown();
const paramSchema = z.object({
  entity: entitySchema,
  id: z.coerce.number().int().positive(),
});
const descriptor = (operationId: string, summary: string) =>
  describeRoute({
    operationId,
    summary,
    tags: ['Basic FMS'],
    responses: { '200': dataResponse(anyResult), ...apiErrorResponses },
  });

export default defineApiRoutes<Application>((app) => {
  const outer = new Hono();
  const router = new Hono<AuthorizationEnv>();
  const auth = app.container.resolve(authenticationToken);
  const authz = app.container.resolve(authorizationToken);
  const database = app.container.resolve(databaseManagerToken);
  const root = database.connection();
  router.use('/fms/*', auth.required(), authz.middleware());
  async function policies(
    context: Context<AuthorizationEnv>,
    action: string,
  ): Promise<Policies> {
    const decision = await context
      .get('authz')
      .authorize({ resource: { type: 'composite', id: 'fms.fleet' }, action });
    if (decision.effect === 'deny' || !decision.conditions?.database)
      problem(
        'FMS_DENIED',
        'Bạn chưa được cấp quyền thao tác FMS.',
        'PERMISSION_DENIED',
      );
    return decision.conditions.database;
  }
  // Settings have their own capability. Business page access alone grants no settings access.
  const settingsAccess = async (
    c: Parameters<typeof policies>[0],
    action: 'read' | 'manage',
  ) => {
    if (
      !(await c
        .get('authz')
        .can({ resource: { type: 'settings', id: 'fms' }, action }))
    )
      problem(
        'FMS_SETTINGS_DENIED',
        'Bạn chưa được cấp quyền cài đặt FMS.',
        'PERMISSION_DENIED',
      );
  };
  const mutate = async <T>(
    c: Parameters<typeof policies>[0],
    operation: string,
    input: unknown,
    authorize: () => Promise<unknown>,
    execute: (connection: DatabaseConnection) => Promise<T>,
  ) => {
    const session = await auth.getSession(c.req.raw.headers);
    if (!session)
      problem(
        'FMS_UNAUTHENTICATED',
        'Vui lòng đăng nhập.',
        'PERMISSION_DENIED',
      );
    const result = await executeIdempotentMutation({
      connection: root,
      key: c.req.header('Idempotency-Key') ?? '',
      principal: `${app.appName}:${session.user.id}`,
      operation,
      input,
      authorize: async () => {
        await authorize();
      },
      authorizeReplay: async (result) => {
        const current = await authorize();
        if (
          !current ||
          typeof current !== 'object' ||
          !result ||
          typeof result !== 'object' ||
          !('id' in result)
        )
          return;
        const granted = current as Policies;
        const parts = operation.split('.');
        const table =
          parts[1] === 'assign'
            ? 'driver_assignments'
            : parts[1] === 'renew'
              ? 'vehicle_badges'
              : parts[1] === 'delete'
                ? undefined
                : entityTables[parts[2] as keyof typeof entityTables];
        if (
          table &&
          !(await scoped(root, granted)
            .repository(table)
            .findOne({ filter: { id: Number(result.id) } }))
        )
          problem(
            'REPLAY_FORBIDDEN',
            'Bạn không còn quyền xem kết quả thao tác này.',
            'PERMISSION_DENIED',
          );
      },
      execute,
    });
    if (result.replayed) c.header('Idempotency-Replayed', 'true');
    return c.json({ data: result.data });
  };
  router.get(
    '/fms/persons',
    descriptor('fmsPersonOptions', 'Chọn hồ sơ cá nhân dùng chung'),
    apiValidator(
      'query',
      z.object({ search: z.string().max(150).default('') }),
    ),
    async (c) => {
      const db = scoped(root, await policies(c, 'view'));
      const { search } = c.req.valid('query');
      const rows = await db.repository('persons').findMany({
        filter: (f) =>
          f.string('full_name').includes(search, { mode: 'insensitive' }),
        sort: (s) => s.field('full_name').asc(),
        limit: 100,
      });
      return c.json({ data: rows });
    },
  );
  router.get(
    '/fms/settings',
    descriptor('fmsSettings', 'Cài đặt đội xe'),
    async (c) => {
      await settingsAccess(c, 'read');
      return c.json({ data: await getSettings(root) });
    },
  );
  router.put(
    '/fms/settings',
    descriptor('fmsSaveSettings', 'Lưu cấu hình nhắc phù hiệu'),
    apiValidator('json', settingsSchema),
    async (c) => {
      const values = c.req.valid('json');
      const response = await mutate(
        c,
        'fms.settings',
        values,
        () => settingsAccess(c, 'manage'),
        async (db) => {
          for (const id of values.recipient_user_ids) {
            if (
              !(await db.repository('user').findOne({
                filter: (f) =>
                  f.and([
                    f.string('id').eq(id),
                    f.date('deletedAt').empty(),
                    f.date('disabledAt').empty(),
                  ]),
              }))
            )
              problem(
                'FMS_RECIPIENT_INVALID',
                'Người nhận không tồn tại hoặc đã vô hiệu hóa.',
              );
          }
          await db
            .repository('fleet_settings')
            .updateOne({ filter: { key: 'default' }, values });
          return values;
        },
      );
      await syncFmsSchedule(app);
      return response;
    },
  );
  router.get(
    '/fms/recipients',
    descriptor('fmsRecipients', 'Chọn người nhận thông báo'),
    async (c) => {
      await settingsAccess(c, 'manage');
      return c.json({
        data: await root.repository('user').findMany({
          filter: (f) =>
            f.and([f.date('deletedAt').empty(), f.date('disabledAt').empty()]),
          select: (s) => s.fields('id', 'name', 'username'),
          limit: 100,
        }),
      });
    },
  );
  router.post(
    '/fms/check',
    descriptor('fmsCheckBadges', 'Kiểm tra phù hiệu và gửi nhắc'),
    apiValidator('json', z.object({}).strict()),
    async (c) => {
      await settingsAccess(c, 'manage');
      return c.json({ data: await runBadgeCheck(app, 'manual') });
    },
  );
  router.get(
    '/fms/checks',
    descriptor('fmsCheckHistory', 'Lịch sử kiểm tra phù hiệu'),
    async (c) => {
      await settingsAccess(c, 'read');
      return c.json({
        data: await root
          .repository('fmsChecks')
          .findMany({ sort: (s) => s.field('startedAt').desc(), limit: 100 }),
      });
    },
  );
  router.get(
    '/fms/dashboard',
    descriptor('fmsDashboard', 'Tổng quan đội xe'),
    async (c) => {
      const db = scoped(root, await policies(c, 'view'));
      const settings = await getSettings(db);
      const counts = await Promise.all(
        ['owners', 'drivers', 'vehicles'].map((t) => db.repository(t).count()),
      );
      const badgeCounts: Row = {};
      for (const status of ['valid', 'expiring', 'expired', 'expires_today'])
        badgeCounts[status] = await db.repository('vehicle_badges').count({
          filter: where({
            is_current: true,
            ...expiryFilter(status, settings.reminder_days),
          }),
        });
      const due = await db.repository('vehicle_badges').findMany({
        filter: where({
          is_current: true,
          ...expiryFilter('due', settings.reminder_days),
        }),
        sort: (s) => s.field('expiry_date').asc(),
        limit: 10,
      });
      return c.json({
        data: {
          owners: counts[0],
          drivers: counts[1],
          vehicles: counts[2],
          badges: badgeCounts,
          due,
          reminderDays: settings.reminder_days,
        },
      });
    },
  );
  router.get(
    '/fms/records/:entity',
    descriptor(
      'fmsListRecords',
      'Danh sách có tìm kiếm, bộ lọc, sắp xếp và phân trang',
    ),
    apiValidator('param', z.object({ entity: entitySchema })),
    apiValidator('query', listSchema),
    async (c) => {
      const { entity } = c.req.valid('param');
      const q = c.req.valid('query');
      const db = scoped(root, await policies(c, 'view'));
      const filter: Row = {};
      if (q.status) filter.status = q.status;
      if (q.vehicleId) filter.vehicle_id = q.vehicleId;
      if (q.ownerId && entity === 'vehicles') filter.owner_id = q.ownerId;
      if (q.current && entity === 'badges')
        filter.is_current = q.current === 'true';
      if (q.expiry && entity === 'badges')
        Object.assign(
          filter,
          expiryFilter(q.expiry, (await getSettings(db)).reminder_days),
        );
      const searchFields: Record<string, string[]> = {
        owners: ['owner_code'],
        drivers: ['driver_code', 'license_number'],
        vehicles: ['vehicle_code', 'license_plate'],
        badges: ['badge_number'],
        logs: ['message'],
        assignments: ['notes'],
      };
      if (q.search) {
        const or: Row[] = searchFields[entity].map((k) => ({
          [k]: { $includes: q.search },
        }));
        if (entity === 'owners' || entity === 'drivers') {
          const persons = await db.repository('persons').findMany({
            filter: where({
              $or: ['full_name', 'phone'].map((k) => ({
                [k]: { $includes: q.search },
              })),
            }),
          });
          or.push({ person_id: { $in: persons.map((p) => p.id) } });
        }
        filter.$or = or;
      }
      const allowed = [
        'id',
        'status',
        ...searchFields[entity],
        ...(entity === 'badges' ? ['issue_date', 'expiry_date'] : []),
        ...(entity === 'assignments' ? ['start_date', 'end_date'] : []),
      ];
      if (!allowed.includes(q.sort))
        problem('FMS_INVALID_SORT', 'Trường sắp xếp không hợp lệ.');
      const repo = db.repository(entityTables[entity]);
      const [rows, total] = await Promise.all([
        repo.findMany({
          filter: where(filter),
          limit: q.pageSize,
          offset: (q.page - 1) * q.pageSize,
          sort: (s) =>
            q.direction === 'asc'
              ? q.sort === 'id'
                ? [s.field('id').asc()]
                : [s.field(q.sort).asc(), s.field('id').asc()]
              : q.sort === 'id'
                ? [s.field('id').desc()]
                : [s.field(q.sort).desc(), s.field('id').desc()],
        }),
        repo.count({ filter: where(filter) }),
      ]);
      return c.json({
        data: await decorate(db, entity, rows),
        meta: { total, page: q.page, pageSize: q.pageSize },
      });
    },
  );
  router.get(
    '/fms/records/:entity/:id',
    descriptor('fmsGetRecord', 'Chi tiết hồ sơ'),
    apiValidator('param', paramSchema),
    async (c) => {
      const { entity, id } = c.req.valid('param');
      const db = scoped(root, await policies(c, 'view'));
      const row = await db
        .repository(entityTables[entity])
        .findOne({ filter: { id } });
      if (!row) problem('FMS_NOT_FOUND', 'Không tìm thấy hồ sơ.', 'NOT_FOUND');
      const decorated = await decorate(db, entity, [row]);
      return c.json({ data: decorated[0] });
    },
  );
  const valuesSchema = z
    .object({ values: z.record(z.string(), z.unknown()) })
    .strict();
  router.post(
    '/fms/records/:entity',
    descriptor('fmsCreateRecord', 'Tạo hồ sơ'),
    apiValidator('param', z.object({ entity: entitySchema })),
    apiValidator('json', valuesSchema),
    async (c) => {
      const { entity } = c.req.valid('param');
      const { values } = c.req.valid('json');
      const policy = await policies(c, 'create');
      return mutate(
        c,
        `fms.create.${entity}`,
        values,
        () => policies(c, 'create'),
        (db) => saveRecord(scoped(db, policy), entity, values),
      );
    },
  );
  router.put(
    '/fms/records/:entity/:id',
    descriptor('fmsEditRecord', 'Cập nhật hồ sơ'),
    apiValidator('param', paramSchema),
    apiValidator('json', valuesSchema),
    async (c) => {
      const { entity, id } = c.req.valid('param');
      const { values } = c.req.valid('json');
      const policy = await policies(c, 'edit');
      return mutate(
        c,
        `fms.edit.${entity}.${id}`,
        values,
        () => policies(c, 'edit'),
        (db) => saveRecord(scoped(db, policy), entity, values, id),
      );
    },
  );
  router.delete(
    '/fms/records/:entity/:id',
    descriptor('fmsDeleteRecord', 'Xóa hồ sơ chưa được tham chiếu'),
    apiValidator('param', paramSchema),
    async (c) => {
      const { entity, id } = c.req.valid('param');
      const policy = await policies(c, 'delete');
      if (!['owners', 'drivers', 'vehicles'].includes(entity))
        problem('FMS_IMMUTABLE_HISTORY', 'Không xóa lịch sử nghiệp vụ.');
      return mutate(
        c,
        `fms.delete.${entity}.${id}`,
        { id },
        () => policies(c, 'delete'),
        async (conn) => {
          const db = scoped(conn, policy);
          if (
            await db
              .repository('fmsAttachments')
              .count({ filter: { entity, recordId: id } })
          )
            problem(
              'FMS_REFERENCED',
              'Hồ sơ có tệp đính kèm, hãy ngừng hoạt động thay vì xóa.',
            );
          try {
            await db
              .repository(entityTables[entity])
              .deleteOne({ filter: { id } });
          } catch (error) {
            if (
              error instanceof Error &&
              /FOREIGN KEY constraint failed/i.test(error.message)
            )
              problem(
                'FMS_REFERENCED',
                'Hồ sơ đã được tham chiếu; hãy ngừng hoạt động thay vì xóa.',
              );
            throw error;
          }
          return { id };
        },
      );
    },
  );
  router.post(
    '/fms/assign',
    descriptor('fmsAssignDriver', 'Phân công hoặc thay tài xế'),
    apiValidator('json', assignmentSchema),
    async (c) => {
      const input = c.req.valid('json');
      const policy = await policies(c, 'assign');
      return mutate(
        c,
        `fms.assign.${input.vehicleId}`,
        input,
        () => policies(c, 'assign'),
        async (conn) => {
          const db = scoped(conn, policy);
          const driver = await db
            .repository('drivers')
            .findOne({ filter: { id: input.driverId, status: 'active' } });
          if (!driver)
            problem(
              'FMS_DRIVER_INVALID',
              'Tài xế không hoạt động hoặc ngoài phạm vi được cấp.',
            );
          return businessService(db).assignDriver(input);
        },
      );
    },
  );
  router.post(
    '/fms/renew',
    descriptor('fmsRenewBadge', 'Cấp hoặc gia hạn phù hiệu và giữ lịch sử'),
    apiValidator('json', badgeSchema),
    async (c) => {
      const input = c.req.valid('json');
      const policy = await policies(c, 'renew');
      return mutate(
        c,
        `fms.renew.${input.vehicleId}`,
        input,
        () => policies(c, 'renew'),
        (db) => businessService(scoped(db, policy)).renewBadge(input),
      );
    },
  );
  const attachmentParams = z.object({
    entity: z.enum(['owners', 'drivers', 'vehicles']),
    id: z.coerce.number().int().positive(),
  });
  router.get(
    '/fms/attachments/:entity/:id',
    descriptor('fmsListAttachments', 'Hồ sơ đính kèm'),
    apiValidator('param', attachmentParams),
    async (c) => {
      const { entity, id } = c.req.valid('param');
      const db = scoped(root, await policies(c, 'view'));
      if (!(await db.repository(entity).findOne({ filter: { id } })))
        problem('FMS_NOT_FOUND', 'Không tìm thấy hồ sơ.', 'NOT_FOUND');
      const links = await db
        .repository('fmsAttachments')
        .findMany({ filter: { entity, recordId: id } });
      const files = links.length
        ? await db.repository('fmsFiles').findMany({
            filter: where({ id: { $in: links.map((l) => l.fileId) } }),
            select: (s) => s.fields('id', 'filename', 'size', 'mimeType'),
          })
        : [];
      return c.json({ data: files });
    },
  );
  router.post(
    '/fms/attachments/:entity/:id',
    descriptor('fmsUploadAttachment', 'Tải hồ sơ lên kho tệp riêng tư'),
    apiValidator('param', attachmentParams),
    async (c) => {
      const { entity, id } = c.req.valid('param');
      const policy = await policies(c, 'attach');
      const db = scoped(root, policy);
      if (!(await db.repository(entity).findOne({ filter: { id } })))
        problem('FMS_NOT_FOUND', 'Không tìm thấy hồ sơ.', 'NOT_FOUND');
      const form = await c.req.parseBody();
      const file = form.file;
      if (
        !(file instanceof File) ||
        file.size > 20 * 1024 * 1024 ||
        file.size === 0
      )
        problem(
          'FMS_INVALID_FILE',
          'Chọn tệp có dung lượng từ 1 byte đến 20 MB.',
        );
      return root.transaction(async (conn) => {
        const files = app.container
          .resolve(serverFileRepositoryManagerToken)
          .repository('fmsFiles', {
            transaction: conn,
            disk: 'local',
            storagePrefix: 'fms',
            accessPath: '/api/fms/files',
            policy: policy.fmsFiles,
          });
        const uploaded = await files.uploadOne({ file });
        await scoped(conn, policy)
          .repository('fmsAttachments')
          .createOne({
            values: {
              id: randomUUID(),
              entity,
              recordId: id,
              fileId: uploaded.record.id,
            },
          });
        return c.json({
          data: { id: uploaded.record.id, filename: uploaded.record.filename },
        });
      });
    },
  );
  router.get(
    '/fms/files/:fileId',
    descriptor('fmsDownloadAttachment', 'Tải tệp sau khi kiểm tra quyền hồ sơ'),
    apiValidator('param', z.object({ fileId: z.uuid() })),
    async (c) => {
      const { fileId } = c.req.valid('param');
      const db = scoped(root, await policies(c, 'view'));
      const link = await db
        .repository('fmsAttachments')
        .findOne({ filter: { fileId } });
      if (
        !link ||
        !['owners', 'drivers', 'vehicles'].includes(scalarText(link.entity))
      )
        problem('FMS_NOT_FOUND', 'Không tìm thấy tệp.', 'NOT_FOUND');
      if (
        !(await db
          .repository(scalarText(link.entity))
          .findOne({ filter: { id: Number(link.recordId) } }))
      )
        problem(
          'FMS_FILE_DENIED',
          'Không có quyền xem hồ sơ này.',
          'PERMISSION_DENIED',
        );
      const file = await db
        .repository('fmsFiles')
        .findOne({ filter: { id: fileId } });
      if (!file) problem('FMS_NOT_FOUND', 'Không tìm thấy tệp.', 'NOT_FOUND');
      const stream = await app.container
        .resolve(driveManagerToken)
        .use(scalarText(file.disk))
        .getStream(scalarText(file.key));
      return new Response(Readable.toWeb(stream) as ReadableStream, {
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(scalarText(file.filename))}`,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    },
  );
  router.onError((error) => {
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      error.code === 'SQLITE_CONSTRAINT_FOREIGNKEY'
    )
      problem(
        'FMS_REFERENCED',
        'Hồ sơ đã được tham chiếu; hãy ngừng hoạt động thay vì xóa.',
      );
    if (isUniqueConstraintViolation(error))
      throw new ApiError({
        status: 'ALREADY_EXISTS',
        reason: 'FMS_DUPLICATE',
        domain: 'fms',
        message: 'Mã hồ sơ hoặc biển số đã tồn tại.',
      });
    if (
      error instanceof RangeError ||
      (error instanceof Error &&
        /phân công|phù hiệu|phương tiện/i.test(error.message))
    )
      problem('FMS_BUSINESS_RULE', error.message);
    // The framework owns standard error rendering; never return database messages to callers.
    throw error;
  });
  outer.route('/', router);
  return outer;
});
