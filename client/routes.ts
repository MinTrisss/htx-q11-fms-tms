import databaseExplorerRoutes from './pages/settings/database-explorer/routes.js';
import {
  Home,
  Truck,
  Users,
  UserRound,
  CalendarDays,
  BadgeCheck,
  Bell,
  LayoutDashboard,
  Settings2,
} from 'lucide-react';
import personalSettingsRoutes from './pages/me/routes.js';
import workflowSettingsRoutes from './pages/settings/workflows/routes.js';
import settingsShellRoutes from './pages/settings/shell-routes.js';
import {
  defineAppRoutes,
  defineSystemSettingsRoutes,
  SYSTEM_SETTINGS_CATEGORIES,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';

const appRoutes: AppClientRouteContribution = defineAppRoutes([
  {
    name: 'fms-dashboard',
    path: '/fms/dashboard',
    auth: 'required',
    authz: {
      resource: { type: 'page', id: 'fms.dashboard' },
      action: 'access',
    },
    navigation: { title: 'fms.dashboard', icon: LayoutDashboard },
    componentLoader: () => import('./pages/fms/dashboard.js'),
  },
  {
    name: 'fms-owners',
    path: '/fms/owners',
    auth: 'required',
    authz: { resource: { type: 'page', id: 'fms.owners' }, action: 'access' },
    navigation: { title: 'fms.entities.owners', icon: Users },
    componentLoader: () => import('./pages/fms/index.js'),
    children: [
      {
        name: 'fms-owners-new',
        path: 'new',
        authz: 'skip',
        componentLoader: () => import('./pages/fms/form.js'),
      },
      {
        name: 'fms-owners-detail',
        path: ':recordId',
        authz: 'skip',
        componentLoader: () => import('./pages/fms/detail.js'),
        children: [
          {
            name: 'fms-owners-edit',
            path: 'edit',
            authz: 'skip',
            componentLoader: () => import('./pages/fms/form.js'),
          },
        ],
      },
    ],
  },
  {
    name: 'fms-drivers',
    path: '/fms/drivers',
    auth: 'required',
    authz: { resource: { type: 'page', id: 'fms.drivers' }, action: 'access' },
    navigation: { title: 'fms.entities.drivers', icon: UserRound },
    componentLoader: () => import('./pages/fms/index.js'),
    children: [
      {
        name: 'fms-drivers-new',
        path: 'new',
        authz: 'skip',
        componentLoader: () => import('./pages/fms/form.js'),
      },
      {
        name: 'fms-drivers-detail',
        path: ':recordId',
        authz: 'skip',
        componentLoader: () => import('./pages/fms/detail.js'),
        children: [
          {
            name: 'fms-drivers-edit',
            path: 'edit',
            authz: 'skip',
            componentLoader: () => import('./pages/fms/form.js'),
          },
        ],
      },
    ],
  },
  {
    name: 'fms-vehicles',
    path: '/fms/vehicles',
    auth: 'required',
    authz: { resource: { type: 'page', id: 'fms.vehicles' }, action: 'access' },
    navigation: { title: 'fms.entities.vehicles', icon: Truck },
    componentLoader: () => import('./pages/fms/index.js'),
    children: [
      {
        name: 'fms-vehicles-new',
        path: 'new',
        authz: 'skip',
        componentLoader: () => import('./pages/fms/form.js'),
      },
      {
        name: 'fms-vehicles-detail',
        path: ':recordId',
        authz: 'skip',
        componentLoader: () => import('./pages/fms/detail.js'),
        children: [
          {
            name: 'fms-vehicles-edit',
            path: 'edit',
            authz: 'skip',
            componentLoader: () => import('./pages/fms/form.js'),
          },
        ],
      },
    ],
  },
  {
    name: 'fms-assignments',
    path: '/fms/assignments',
    auth: 'required',
    authz: {
      resource: { type: 'page', id: 'fms.assignments' },
      action: 'access',
    },
    navigation: { title: 'fms.entities.assignments', icon: CalendarDays },
    componentLoader: () => import('./pages/fms/index.js'),
    children: [
      {
        name: 'fms-assignments-new',
        path: 'new',
        authz: 'skip',
        componentLoader: () => import('./pages/fms/form.js'),
      },
    ],
  },
  {
    name: 'fms-badges',
    path: '/fms/badges',
    auth: 'required',
    authz: { resource: { type: 'page', id: 'fms.badges' }, action: 'access' },
    navigation: { title: 'fms.entities.badges', icon: BadgeCheck },
    componentLoader: () => import('./pages/fms/index.js'),
    children: [
      {
        name: 'fms-badges-new',
        path: 'new',
        authz: 'skip',
        componentLoader: () => import('./pages/fms/form.js'),
      },
    ],
  },
  {
    name: 'fms-logs',
    path: '/fms/logs',
    auth: 'required',
    authz: { resource: { type: 'page', id: 'fms.logs' }, action: 'access' },
    navigation: { title: 'fms.entities.logs', icon: Bell },
    componentLoader: () => import('./pages/fms/index.js'),
  },
  {
    // Every signed-in user reaches the landing page. `authz: 'skip'` takes it out of page authorization entirely, so
    // no permission change can leave a user signed in with nowhere to land.
    authz: 'skip',
    auth: 'required',
    componentLoader: () => import('./pages/home/index.js'),
    name: 'home',
    navigation: { title: 'navigation.home', icon: Home },
    path: '/',
  },
  {
    auth: 'guest',
    authz: 'skip',
    componentLoader: () => import('./pages/auth/login.js'),
    name: 'login',
    path: '/login',
  },
  {
    auth: 'guest',
    authz: 'skip',
    componentLoader: () => import('./pages/auth/register.js'),
    name: 'register',
    path: '/register',
  },
  {
    auth: 'guest',
    authz: 'skip',
    componentLoader: () => import('./pages/auth/forgot-password.js'),
    name: 'forgot-password',
    path: '/forgot-password',
  },
  {
    auth: 'guest',
    authz: 'skip',
    componentLoader: () => import('./pages/auth/reset-password.js'),
    name: 'reset-password',
    path: '/reset-password',
  },
  {
    // Where a command line's sign-in sends the person to approve it (`pages/auth/device.tsx`). Optional rather than
    // required so it renders outside the shell, like the sign-in pages; the page sends a guest to sign in and back.
    auth: 'optional',
    authz: 'skip',
    componentLoader: () => import('./pages/auth/device.js'),
    name: 'device',
    path: '/device',
  },
]);

// The System settings shell shows only the modules a viewer may open. The Users and Authorization plugins contribute
// their modules to the same shell as Workflow management and Database Explorer, and `@nocobase/app-plugin-notification`
// adds Messages › Notifications.
export function createApplicationRoutes(): readonly AppClientRouteContribution[] {
  return [
    appRoutes,
    defineSystemSettingsRoutes([
      {
        name: 'fms-settings',
        path: '/fms',
        parent: SYSTEM_SETTINGS_CATEGORIES.automation,
        auth: 'required',
        authz: { resource: { type: 'settings', id: 'fms' }, action: 'read' },
        navigation: { title: 'fms.settings', icon: Settings2 },
        breadcrumb: { title: 'fms.settings' },
        componentLoader: () => import('./pages/fms/settings.js'),
      },
    ]),
    settingsShellRoutes,
    personalSettingsRoutes,
    workflowSettingsRoutes,
    databaseExplorerRoutes,
  ];
}

const routes: readonly AppClientRouteContribution[] = createApplicationRoutes();

export default routes;
