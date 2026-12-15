import { SettingsModulePage } from '../settings-module-page.js';
import { FmsWorkflow } from '../../fms/workflow.js';
export default function WorkflowDefinitionsPage() {
  return (
    <SettingsModulePage>
      <FmsWorkflow />
    </SettingsModulePage>
  );
}
