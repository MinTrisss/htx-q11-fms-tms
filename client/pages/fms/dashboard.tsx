import { Link } from 'react-router';
import { useTranslation } from '@nocobase/i18n/client';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Button } from '#components/ui/button';
import { Stat, FmsError } from './shared.js';
import { useData, usePermission } from './hooks.js';
import type { Row } from './config.js';
export default function FmsDashboard() {
  const { t } = useTranslation();
  const canSettings = usePermission('read', true);
  const query = useData<{
    data: {
      owners: number;
      drivers: number;
      vehicles: number;
      badges: Record<string, number>;
      due: Row[];
      reminderDays: number;
    };
  }>('dashboard');
  const data = query.data?.data;
  return (
    <PageContainer>
      <PageHeader
        title={t('fms.dashboard')}
        description={t('fms.dashboardHelp')}
        actions={
          canSettings ? (
            <Button variant='outline' render={<Link to='/settings/fms' />}>
              {t('fms.settings')}
            </Button>
          ) : null
        }
      />
      {query.error && (
        <FmsError error={query.error} retry={() => void query.refetch()} />
      )}
      <div className='grid grid-cols-1 gap-4 sm:grid-cols-3'>
        {(['owners', 'drivers', 'vehicles'] as const).map((entity) => (
          <Stat
            key={entity}
            title={t(`fms.entities.${entity}`)}
            value={data?.[entity] ?? '—'}
          >
            <Link className='text-sm text-primary' to={`/fms/${entity}`}>
              {t('fms.openList')}
            </Link>
          </Stat>
        ))}
      </div>
      <div className='grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4'>
        {['valid', 'expiring', 'expires_today', 'expired'].map((status) => (
          <Stat
            key={status}
            title={t(`fms.values.${status}`)}
            value={data?.badges[status] ?? '—'}
          >
            <Link
              className='text-sm text-primary'
              to={`/fms/badges?current=true&expiry=${status}`}
            >
              {t('fms.openList')}
            </Link>
          </Stat>
        ))}
      </div>
      <section className='flex flex-col gap-3 rounded-xl border p-5'>
        <h2 className='text-lg font-semibold'>
          {t('fms.dueTitle', { days: data?.reminderDays ?? 15 })}
        </h2>
        {!data ? (
          <p role='status'>{t('fms.loading')}</p>
        ) : !data.due.length ? (
          <p className='text-muted-foreground'>{t('fms.noDue')}</p>
        ) : (
          <ul className='divide-y'>
            {data.due.map((b) => (
              <li
                key={String(b.id)}
                className='flex flex-wrap items-center justify-between gap-2 py-3'
              >
                <Link
                  className='text-primary'
                  to={`/fms/vehicles/${String(b.vehicle_id)}`}
                >
                  {String(b.badge_number)} · {t('fms.fields.vehicle_id')} #
                  {String(b.vehicle_id)}
                </Link>
                <span>{String(b.expiry_date)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </PageContainer>
  );
}
