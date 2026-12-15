import type { Application } from '@nocobase/app-server/application';
import type { AppRouteContribution } from '@nocobase/app-server/router';
import fmsRoutes from './fms.js';

const routes: readonly AppRouteContribution<Application>[] = [fmsRoutes];

export default routes;
