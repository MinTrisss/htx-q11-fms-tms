import CliActionGateProvider from './cli-action-gate.js';
import ConversationSharingProvider from './conversation-sharing.js';
import SubmissionProvider from './submission.js';
import FmsProvider from './fms.js';
import type { ApplicationServiceProviderConstructor } from '@nocobase/app-server/application';

const serviceProviders: readonly ApplicationServiceProviderConstructor[] = [
  SubmissionProvider,
  ConversationSharingProvider,
  CliActionGateProvider,
  FmsProvider,
];

export default serviceProviders;
