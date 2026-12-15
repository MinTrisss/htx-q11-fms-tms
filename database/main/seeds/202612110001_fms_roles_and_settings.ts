import { defineSeed } from '@nocobase/db';
import { definePermissionSet } from '@nocobase/authorization/permission-sets';
import { encodeAuthorizationTitle } from '@nocobase/authorization/core';
const tables = ['persons','owners','drivers','vehicles','driver_assignments','vehicle_badges','notification_logs','fleet_settings','fmsFiles','fmsAttachments','fmsChecks'];
const actions = ['view','create','edit','delete','assign','renew','attach'];

export default defineSeed({
  name: '202612110001_fms_roles_and_settings', transaction: true,
  async run({ query, repository }) {
    for (const [key, title, allowed] of [
      ['fms-manager', 'Quản lý đội xe', actions],
      ['fms-staff', 'Nhân viên đội xe', ['view', 'create', 'edit', 'attach']],
      ['fms-viewer', 'Chỉ xem đội xe', ['view']],
    ] as const) {
      if (await query.selectFrom('authorizationPermissionSets').select('id').where('key', '=', key).executeTakeFirst()) continue;
      const grants = Object.fromEntries(allowed.map(a => [a, Object.fromEntries(tables.map(t => [t, 'allRecords']))]));
      let set = definePermissionSet(key).title(title).grant({ resource: { type: 'composite', id: 'fms.fleet' }, actions: Object.entries(grants).map(([action, scopes]) => ({ action, policy: { type: 'composite', scopes } })) });
      for (const page of ['dashboard', 'owners', 'drivers', 'vehicles', 'assignments', 'badges', 'logs']) set = set.grant({ resource: { type: 'page', id: `fms.${page}` }, actions: [{ action: 'access' }] });
      if (key === 'fms-manager') set = set.grant({ resource: { type: 'settings', id: 'fms' }, actions: [{ action: 'read' }, { action: 'manage' }] });
      const definition = set.build(); const now = new Date();
      await query.insertInto('authorizationPermissionSets').values({ id: key, key, title: encodeAuthorizationTitle(definition.title), grants: JSON.stringify(definition.grants), createdAt: now, updatedAt: now }).execute();
    }
    // Explicitly requested recipient, never a wildcard role assignment.
    if (!await repository('fleet_settings').findOne({ filter: { key: 'default' } })) {
      const admin = await query.selectFrom('user').select('id').where('username', '=', 'nocobase').executeTakeFirst();
      await repository('fleet_settings').createOne({ values: { key: 'default', recipient_user_ids: admin ? [String(admin.id)] : [] } });
    }
  },
});
