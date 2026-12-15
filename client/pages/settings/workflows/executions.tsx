import { Link } from 'react-router';
import { useTranslation } from '@nocobase/i18n/client';
import { SettingsModulePage } from '../settings-module-page.js';
export default function WorkflowExecutionsPage() {
  const { t } = useTranslation();
  return (
    <SettingsModulePage>
      <Link to='/settings/fms'>{t('fms.checkHistory')}</Link>
      <Link to='/settings/automation/schedules'>
        {t('fms.scheduleManagement')}
      </Link>
    </SettingsModulePage>
  );
}
