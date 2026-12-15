import { defineCompositeResource } from '@nocobase/authorization/core';
import { defineDatabasePermission } from '@nocobase/app-plugin-authorization/server';

export const tables = [
  'persons',
  'owners',
  'drivers',
  'vehicles',
  'driver_assignments',
  'vehicle_badges',
  'notification_logs',
  'fleet_settings',
  'fmsFiles',
  'fmsAttachments',
  'fmsChecks',
] as const;
export const actions = [
  'view',
  'create',
  'edit',
  'delete',
  'assign',
  'renew',
  'attach',
] as const;
export const fleet = defineCompositeResource('fms.fleet', (r) => {
  let resource = r.title({ key: 'fms.title', ns: 'nocobase' });
  for (const action of actions) {
    resource = resource.action(action, (a) => {
      let grant = a.title({ key: `fms.actions.${action}`, ns: 'nocobase' });
      for (const table of tables) {
        let data = defineDatabasePermission((p) =>
          p.collection(table).read('*'),
        );
        if (
          action === 'create' &&
          ['persons', 'owners', 'drivers', 'vehicles'].includes(table)
        )
          data = data.create('*');
        if (
          action === 'edit' &&
          ['persons', 'owners', 'drivers', 'vehicles'].includes(table)
        )
          data = data.update('*');
        if (
          action === 'delete' &&
          ['owners', 'drivers', 'vehicles'].includes(table)
        )
          data = data.delete();
        if (action === 'assign' && table === 'driver_assignments')
          data = data.create('*').update('*');
        if (['assign', 'renew'].includes(action) && table === 'vehicles')
          data = data.update(['updated_at']);
        if (action === 'renew' && table === 'vehicle_badges')
          data = data.create('*').update('*');
        if (
          action === 'attach' &&
          ['fmsFiles', 'fmsAttachments'].includes(table)
        )
          data = data.create('*');
        grant = grant.grant(table, data);
      }
      return grant;
    });
  }
  return resource;
});
