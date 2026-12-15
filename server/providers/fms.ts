import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { schedulerServiceToken } from '@nocobase/app-plugin-scheduler/server/tokens';
import { notificationTemplateRegistryToken } from '@nocobase/app-plugin-notification/server';
import { serverFileRepositoryManagerToken } from '@nocobase/app-plugin-file/server';
import { ServiceProvider } from '@nocobase/service-provider';
import { fleet, tables } from '../fms/resources.js';
import { getSettings } from '../fms/service.js';
import { runBadgeCheck } from '../fms/notifications.js';

export async function syncFmsSchedule(
  app: Application,
  sync = true,
): Promise<void> {
  const scheduler = app.container.resolve(schedulerServiceToken);
  const settings = await getSettings(
    app.container.resolve(databaseManagerToken).connection(),
  );
  void settings;
  scheduler.defineSchedule({
    key: 'fms.badge-expiry',
    title: 'FMS · Kiểm tra hạn phù hiệu',
    description:
      'Kiểm tra phù hiệu hiện hành của xe hoạt động và gửi thông báo nội bộ theo ngưỡng đã cấu hình.',
    schedule: { cron: '* * * * *', timezone: 'Asia/Ho_Chi_Minh' },
    target: { type: 'app.fms.badge-expiry', config: {} },
  });
  void sync;
}
export default class FmsProvider extends ServiceProvider<Application> {
  public readonly name = 'app/fms';
  private release?: () => void;
  override async boot(): Promise<void> {
    const authz = this.app.container.resolve(authorizationToken);
    for (const name of tables)
      authz.database.collections.add({
        name,
        title: { key: `fms.tables.${name}`, ns: 'nocobase' },
      });
    const reference = authz.compositeResources.define(fleet);
    authz.ui.sections.add({
      name: 'fms',
      title: { key: 'fms.title', ns: 'nocobase' },
      parent: 'business',
    });
    authz.ui.place(reference, { section: 'fms' });
    authz.settings.add({
      id: 'fms',
      title: { key: 'fms.settings', ns: 'nocobase' },
      actions: [{ name: 'read' }, { name: 'manage' }],
    });
    authz.ui.sections.add({
      name: 'fms.admin',
      title: { key: 'fms.settings', ns: 'nocobase' },
      parent: 'administration',
    });
    authz.ui.place({ type: 'settings', id: 'fms' }, { section: 'fms.admin' });
    this.app.container.resolve(serverFileRepositoryManagerToken).registerUsage({
      id: 'fms.documents',
      title: { key: 'fms.files', ns: 'nocobase' },
      collection: 'fmsFiles',
      disk: { name: 'local' },
      download: 'authenticated',
    });
    this.release = this.app.container
      .resolve(notificationTemplateRegistryToken)
      .register({
        id: 'fms.badge-expiry',
        contributor: 'nocobase',
        category: 'Basic FMS',
        name: 'Phù hiệu sắp hết hạn',
        trigger: 'Kiểm tra hằng ngày hoặc chạy kiểm tra thủ công.',
        recipients: 'Người dùng được chọn trong Cài đặt FMS.',
        businessRule:
          'Xe hoạt động; phù hiệu hiện hành còn từ 0 đến số ngày nhắc; mỗi phù hiệu/ngưỡng/người nhận chỉ gửi một lần.',
        locales: ['vi-VN'],
        languagePolicy: 'Tiếng Việt.',
        variables: [
          { name: 'plate', description: 'Biển số' },
          { name: 'badge', description: 'Số phù hiệu' },
          { name: 'expiry', description: 'Ngày hết hạn' },
        ],
        channels: { 'in-app': 'required' },
        content: ({ data }) => ({
          title: 'Phù hiệu sắp hết hạn',
          body: `Phù hiệu ${String(data.badge)} của xe ${String(data.plate)} hết hạn ngày ${String(data.expiry)}.`,
        }),
        sample: { plate: 'TEST001', badge: 'PH-TEST', expiry: '2030-12-31' },
      });
    this.app.container.resolve(schedulerServiceToken).registerTarget({
      type: 'app.fms.badge-expiry',
      title: 'FMS · Kiểm tra hạn phù hiệu',
      validate: (value) =>
        value !== null &&
        typeof value === 'object' &&
        Object.keys(value).length === 0
          ? { valid: true }
          : { valid: false, reason: 'empty-config-required' },
      start: async (_config, context) => {
        const current = await getSettings(
          this.app.container.resolve(databaseManagerToken).connection(),
        );
        const clock = new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Ho_Chi_Minh',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        }).format(new Date());
        if (clock !== current.daily_check_time.slice(0, 5))
          return { state: 'skipped', reason: 'outside-configured-check-time' };
        const result = await runBadgeCheck(
          this.app,
          'scheduled',
          context.occurrenceId,
        );
        return result.status === 'succeeded'
          ? { state: 'completed', outcome: 'succeeded' }
          : { state: 'failed', reason: 'notification-failed' };
      },
    });
    await syncFmsSchedule(this.app, false);
  }
  override async shutdown(): Promise<void> {
    this.release?.();
  }
}
