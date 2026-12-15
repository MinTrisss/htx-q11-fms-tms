import type { PermissionWorkspaceSelection } from '@nocobase/app-plugin-authorization/client/settings';

/**
 * Configure this selection whenever the app adds a business feature. Give each action a localized description,
 * map each page's primary and related objects, and name additional scope slots with registered collection titles.
 * The authorization plugin reads it through its `workspace` option in `client/plugins.ts`; see
 * .agents/skills/nocobase-app-development/references/authorization.md for the role editor example.
 */
export const permissionWorkspaceSelection: PermissionWorkspaceSelection = {
  business: [
    {
      type: 'composite',
      id: 'fms.fleet',
      actions: [
        'view',
        'create',
        'edit',
        'delete',
        'assign',
        'renew',
        'attach',
      ],
      actionDescriptions: {
        view: { key: 'fms.actionHelp.view' },
        create: { key: 'fms.actionHelp.create' },
        edit: { key: 'fms.actionHelp.edit' },
        delete: { key: 'fms.actionHelp.delete' },
        assign: { key: 'fms.actionHelp.assign' },
        renew: { key: 'fms.actionHelp.renew' },
        attach: { key: 'fms.actionHelp.attach' },
      },
      scopeTitles: {
        persons: { key: 'fms.tables.persons' },
        owners: { key: 'fms.tables.owners' },
        drivers: { key: 'fms.tables.drivers' },
        vehicles: { key: 'fms.tables.vehicles' },
        driver_assignments: { key: 'fms.tables.driver_assignments' },
        vehicle_badges: { key: 'fms.tables.vehicle_badges' },
        notification_logs: { key: 'fms.tables.notification_logs' },
        fleet_settings: { key: 'fms.tables.fleet_settings' },
        fmsFiles: { key: 'fms.tables.fmsFiles' },
        fmsAttachments: { key: 'fms.tables.fmsAttachments' },
        fmsChecks: { key: 'fms.tables.fmsChecks' },
      },
    },
  ],
  pages: {
    'fms-dashboard': { primary: ['fms.fleet'] },
    'fms-owners': { primary: ['fms.fleet'] },
    'fms-drivers': { primary: ['fms.fleet'] },
    'fms-vehicles': { primary: ['fms.fleet'] },
    'fms-assignments': { primary: ['fms.fleet'] },
    'fms-badges': { primary: ['fms.fleet'] },
    'fms-logs': { primary: ['fms.fleet'] },
  },
};
