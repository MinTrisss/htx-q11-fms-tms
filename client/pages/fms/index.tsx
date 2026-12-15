import { useMemo } from 'react';
import { Link, Outlet, useLocation, useSearchParams } from 'react-router';
import { useTranslation } from '@nocobase/i18n/client';
import type {
  ColumnDef,
  PaginationState,
  SortingState,
  Updater,
} from '@tanstack/react-table';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Button } from '#components/ui/button';
import { DataTable, DataTableColumnHeader } from '#components/data-table';
import { columns, type Entity, type Row } from './config.js';
import { FmsError, FmsSelect } from './shared.js';
import { useData, usePermission } from './hooks.js';

export default function FmsList() {
  const entity = useLocation().pathname.split('/')[2] as Entity;
  const { t } = useTranslation();
  const [search, setSearch] = useSearchParams();
  const page = Number(search.get('page') ?? 1),
    pageSize = Number(search.get('pageSize') ?? 20);
  const params = new URLSearchParams(search);
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  const query = useData<{ data: Row[]; meta: { total: number } }>(
    `records/${entity}?${params}`,
  );
  const canCreate = usePermission(
    entity === 'assignments'
      ? 'assign'
      : entity === 'badges'
        ? 'renew'
        : 'create',
  );
  const update = (key: string, value: string) =>
    setSearch((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value);
      else next.delete(key);
      if (key !== 'page') next.set('page', '1');
      return next;
    });
  const sort = search.get('sort') ?? 'id',
    direction = search.get('direction') ?? 'desc';
  const sorting: SortingState = [{ id: sort, desc: direction === 'desc' }];
  const tableColumns = useMemo<ColumnDef<Row>[]>(
    () =>
      columns[entity].map((key, i) => ({
        accessorKey: key,
        id: key,
        enableSorting:
          !(entity === 'badges' && key === 'status') &&
          ![
            'full_name',
            'phone',
            'owner_id',
            'vehicle_id',
            'driver_id',
            'license_expiry_date',
            'inspection_expiry_date',
            'is_current',
            'previous_badge_id',
            'sent_at',
            'reminder_days',
            'badge_id',
          ].includes(key),
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t(`fms.fields.${key}`)}
          />
        ),
        cell: ({ row }) => {
          const value =
            (key === 'owner_id'
              ? row.original.owner_name
              : key === 'vehicle_id'
                ? row.original.license_plate
                : key === 'driver_id'
                  ? row.original.driver_name
                  : undefined) ?? row.original[key];
          const display =
            typeof value === 'boolean'
              ? t(value ? 'fms.yes' : 'fms.no')
              : key === 'status' || key === 'transport_type'
                ? t(`fms.values.${String(value)}`, {
                    defaultValue: String(value ?? '—'),
                  })
                : String(value ?? '—');
          return i === 0 &&
            ['owners', 'drivers', 'vehicles'].includes(entity) ? (
            <Link
              className='font-medium text-primary underline-offset-4 hover:underline'
              to={`${String(row.original.id)}${search.size ? `?${search}` : ''}`}
            >
              {display}
            </Link>
          ) : (
            display
          );
        },
      })),
    [entity, t, search],
  );
  return (
    <PageContainer>
      <PageHeader
        title={t(`fms.entities.${entity}`)}
        description={t('fms.subtitle')}
        actions={
          entity !== 'logs' && canCreate ? (
            <Button
              render={<Link to={`new${search.size ? `?${search}` : ''}`} />}
            >
              {t(
                entity === 'badges'
                  ? 'fms.renew'
                  : entity === 'assignments'
                    ? 'fms.assign'
                    : 'fms.new',
              )}
            </Button>
          ) : null
        }
      />
      {query.error && (
        <FmsError error={query.error} retry={() => void query.refetch()} />
      )}
      <DataTable
        columns={tableColumns}
        data={query.data?.data ?? []}
        rowCount={query.data?.meta.total ?? 0}
        manualPagination
        manualSorting
        paginationState={{ pageIndex: page - 1, pageSize }}
        sortingState={sorting}
        loading={query.isPending}
        onRetry={() => void query.refetch()}
        onPaginationChange={(u: Updater<PaginationState>) => {
          const next =
            typeof u === 'function' ? u({ pageIndex: page - 1, pageSize }) : u;
          setSearch((prev) => {
            const s = new URLSearchParams(prev);
            s.set('page', String(next.pageIndex + 1));
            s.set('pageSize', String(next.pageSize));
            return s;
          });
        }}
        onSortingChange={(u: Updater<SortingState>) => {
          const next = typeof u === 'function' ? u(sorting) : u;
          setSearch((prev) => {
            const s = new URLSearchParams(prev);
            s.set('sort', next[0]?.id ?? 'id');
            s.set('direction', next[0]?.desc ? 'desc' : 'asc');
            s.set('page', '1');
            return s;
          });
        }}
        getRowId={(r) => String(r.id)}
        getColumnLabel={(c) => t(`fms.fields.${c.id}`)}
        searchBox={{
          value: search.get('search') ?? '',
          onSearch: (v) => update('search', v),
          label: t('fms.search'),
          placeholder: t('fms.search'),
        }}
        filters={
          <div className='flex flex-wrap gap-2'>
            {entity === 'badges' ? (
              <>
                <FmsSelect
                  label={t('fms.fields.is_current')}
                  value={search.get('current') ?? ''}
                  onChange={(v) => update('current', v)}
                  options={[
                    { value: '', label: t('fms.allHistory') },
                    { value: 'true', label: t('fms.current') },
                    { value: 'false', label: t('fms.previous') },
                  ]}
                />
                <FmsSelect
                  label={t('fms.expiry')}
                  value={search.get('expiry') ?? ''}
                  onChange={(v) => update('expiry', v)}
                  options={[
                    '',
                    'valid',
                    'expiring',
                    'expires_today',
                    'expired',
                  ].map((v) => ({
                    value: v,
                    label: t(v ? `fms.values.${v}` : 'fms.all'),
                  }))}
                />
              </>
            ) : (
              <FmsSelect
                label={t('fms.fields.status')}
                value={search.get('status') ?? ''}
                onChange={(v) => update('status', v)}
                options={[
                  '',
                  ...(entity === 'logs'
                    ? ['pending', 'sent', 'failed']
                    : entity === 'assignments'
                      ? ['active', 'ended', 'cancelled']
                      : entity === 'vehicles'
                        ? ['active', 'inactive', 'suspended']
                        : ['active', 'inactive']),
                ].map((v) => ({
                  value: v,
                  label: t(v ? `fms.values.${v}` : 'fms.all'),
                }))}
              />
            )}
          </div>
        }
        filterCount={
          ['status', 'expiry', 'current', 'vehicleId', 'ownerId'].filter((k) =>
            search.has(k),
          ).length
        }
        filtered={search.size > 0}
        onClearFilters={() => setSearch({})}
        renderCard={(row) => (
          <div className='flex flex-col gap-2 p-3'>
            {columns[entity].map((key, i) => (
              <div className='flex justify-between gap-3' key={key}>
                <span className='text-sm text-muted-foreground'>
                  {t(`fms.fields.${key}`)}
                </span>
                {i === 0 &&
                ['owners', 'drivers', 'vehicles'].includes(entity) ? (
                  <Link className='text-primary' to={String(row.original.id)}>
                    {String(row.original[key] ?? '—')}
                  </Link>
                ) : (
                  <span className='text-sm'>
                    {key === 'status'
                      ? t(`fms.values.${String(row.original[key])}`)
                      : String(row.original[key] ?? '—')}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      />
      <Outlet />
    </PageContainer>
  );
}
