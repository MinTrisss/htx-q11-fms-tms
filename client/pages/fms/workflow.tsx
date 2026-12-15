import { Link } from 'react-router';
import { useTranslation } from '@nocobase/i18n/client';
import { FlowDiagram } from '#components/flow-diagram';
export function FmsWorkflow() {
  const { t } = useTranslation();
  const steps = ['schedule', 'current', 'window', 'notify', 'history'];
  return (
    <section className='flex flex-col gap-4'>
      <h2 className='text-lg font-semibold'>{t('fms.workflow')}</h2>
      <FlowDiagram
        ariaLabel={t('fms.workflow')}
        direction='DOWN'
        autoHeight
        nodes={steps.map((id, i) => ({
          id,
          label: t(`fms.steps.${id}`),
          kind:
            i === 0 ? 'initial' : i === steps.length - 1 ? 'final' : 'state',
          configurable: id === 'window',
        }))}
        edges={steps.slice(1).map((id, i) => ({
          id: `${steps[i]}-${id}`,
          source: steps[i],
          target: id,
        }))}
        nodeActions={(node) =>
          node.configurable ? (
            <Link className='text-primary' to='/settings/fms'>
              {t('fms.settings')}
            </Link>
          ) : null
        }
      />
      <Link className='text-primary' to='/settings/fms'>
        {t('fms.checkHistory')}
      </Link>
      <Link className='text-primary' to='/settings/automation/schedules'>
        {t('fms.scheduleManagement')}
      </Link>
    </section>
  );
}
