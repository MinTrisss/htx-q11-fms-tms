import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import { notificationServiceToken } from '@nocobase/app-plugin-notification/server';
import { checkBadges } from './service.js';

// Serialize scheduled and manual checks in this single-process SQLite installation.
const pending = new WeakMap<Application, Promise<unknown>>();
export async function runBadgeCheck(
  app: Application,
  source: string,
  id?: string,
) {
  const task = (pending.get(app) ?? Promise.resolve())
    .catch(() => undefined)
    .then(async () =>
      checkBadges(
        app.container.resolve(databaseManagerToken).connection(),
        async (input) => {
          const result = await app.container
            .resolve(notificationServiceToken)
            .notify('fms.badge-expiry', input);
          if (!result.send)
            throw new Error('FMS_NOTIFICATION_CHANNEL_UNAVAILABLE');
          return result;
        },
        source,
        id,
      ),
    );
  pending.set(app, task);
  return task;
}
