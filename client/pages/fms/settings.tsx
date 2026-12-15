import type { ColumnDef } from '@tanstack/react-table';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { useApiClient, useSubmission } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@nocobase/i18n/client';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { FeedbackForm } from '#components/feedback-form';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Checkbox } from '#components/ui/checkbox';
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldDescription,
} from '#components/ui/field';
import { DataTable } from '#components/data-table';
import { FmsError } from './shared.js';
import { useData, usePermission } from './hooks.js';
import type { Row } from './config.js';
type Settings = {
  reminder_days: number;
  daily_check_time: string;
  time_zone: string;
  channel: string;
  recipient_user_ids: string[];
};
export default function FmsSettings() {
  const { t } = useTranslation();
  const api = useApiClient();
  const cache = useQueryClient();
  const { session } = useAuthentication();
  const formId = useId();
  const canManage = usePermission('manage', true);
  const query = useData<{ data: Settings }>('settings');
  const users = useData<{ data: Row[] }>('recipients', canManage);
  const history = useData<{ data: Row[] }>('checks');
  const [values, setValues] = useState<Settings>({
    reminder_days: 15,
    daily_check_time: '08:00:00',
    time_zone: 'Asia/Ho_Chi_Minh',
    channel: 'in_app',
    recipient_user_ids: [],
  });
  const [error, setError] = useState<unknown>();
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState(values);
  if (query.data && !loaded) {
    const {
      reminder_days,
      daily_check_time,
      time_zone,
      channel,
      recipient_user_ids,
    } = query.data.data;
    const next = {
      reminder_days,
      daily_check_time,
      time_zone,
      channel,
      recipient_user_ids,
    };
    setLoaded(true);
    setValues(next);
    setSaved(next);
  }
  const submission = useSubmission({
    scope: `${session?.user.id}:fms:settings`,
  });
  async function save() {
    setError(undefined);
    setMessage('');
    try {
      const result = await submission.run(values, (key, signal, input) =>
        api.request({
          path: 'fms/settings',
          method: 'PUT',
          json: input,
          signal,
          headers: { 'Idempotency-Key': key },
        }),
      );
      if (result) {
        await cache.invalidateQueries({ queryKey: ['fms'] });
        setSaved(values);
        setMessage(t('fms.saved'));
      }
    } catch (cause) {
      setError(cause);
    }
  }
  async function check() {
    setChecking(true);
    setError(undefined);
    try {
      await api.request({ path: 'fms/check', method: 'POST', json: {} });
      await cache.invalidateQueries({ queryKey: ['fms'] });
      setMessage(t('fms.checked'));
    } catch (cause) {
      setError(cause);
    } finally {
      setChecking(false);
    }
  }
  return (
    <PageContainer>
      <PageHeader
        title={t('fms.settings')}
        description={t('fms.settingsHelp')}
      />
      {query.error && (
        <FmsError error={query.error} retry={() => void query.refetch()} />
      )}
      <FeedbackForm
        id={formId}
        onSubmit={(e) => {
          e.preventDefault();
          return save();
        }}
        values={() => values}
        savedValues={saved}
        submitting={submission.submitting}
        error={error}
        errorContent={error ? <FmsError error={error} /> : undefined}
      >
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor='fms-reminder'>
              {t('fms.fields.reminder_days')}
            </FieldLabel>
            <Input
              id='fms-reminder'
              type='number'
              min={0}
              max={365}
              required
              disabled={!canManage}
              value={values.reminder_days}
              onChange={(e) =>
                setValues((p) => ({
                  ...p,
                  reminder_days: Number(e.target.value),
                }))
              }
            />
          </Field>
          <Field>
            <FieldLabel htmlFor='fms-check-time'>
              {t('fms.dailyTime')}
            </FieldLabel>
            <Input
              id='fms-check-time'
              type='time'
              required
              disabled={!canManage}
              value={values.daily_check_time.slice(0, 5)}
              onChange={(e) =>
                setValues((p) => ({
                  ...p,
                  daily_check_time: `${e.target.value}:00`,
                }))
              }
            />
            <FieldDescription>{t('fms.timezoneHelp')}</FieldDescription>
          </Field>
          <Field>
            <FieldLabel>{t('fms.recipients')}</FieldLabel>
            {canManage ? (
              users.error ? (
                <FmsError
                  error={users.error}
                  retry={() => void users.refetch()}
                />
              ) : (
                (users.data?.data ?? []).map((user) => (
                  <label
                    className='flex items-center gap-3 py-2'
                    key={String(user.id)}
                  >
                    <Checkbox
                      checked={values.recipient_user_ids.includes(
                        String(user.id),
                      )}
                      onCheckedChange={(checked) =>
                        setValues((p) => ({
                          ...p,
                          recipient_user_ids: checked
                            ? [...p.recipient_user_ids, String(user.id)]
                            : p.recipient_user_ids.filter(
                                (id) => id !== String(user.id),
                              ),
                        }))
                      }
                    />
                    {String(user.name)} · {String(user.username ?? '')}
                  </label>
                ))
              )
            ) : (
              <p>{values.recipient_user_ids.length}</p>
            )}
            <FieldDescription>{t('fms.recipientHelp')}</FieldDescription>
          </Field>
        </FieldGroup>
        {canManage && (
          <div className='mt-4 flex flex-wrap gap-2'>
            <Button
              type='submit'
              disabled={submission.submitting || !query.data}
            >
              {t(submission.submitting ? 'fms.saving' : 'fms.save')}
            </Button>
            <Button
              variant='outline'
              type='button'
              disabled={checking}
              onClick={() => void check()}
            >
              {t(checking ? 'fms.checking' : 'fms.checkNow')}
            </Button>
          </div>
        )}
      </FeedbackForm>
      {message && (
        <p role='status' className='text-sm'>
          {message}
        </p>
      )}
      <div className='flex flex-wrap gap-4'>
        <Link className='text-primary' to='/settings/automation/schedules'>
          {t('fms.scheduleManagement')}
        </Link>
        <Link className='text-primary' to='/fms/logs'>
          {t('fms.entities.logs')}
        </Link>
      </div>
      <h2 className='text-lg font-semibold'>{t('fms.checkHistory')}</h2>
      {history.error && (
        <FmsError error={history.error} retry={() => void history.refetch()} />
      )}
      <DataTable
        data={history.data?.data ?? []}
        loading={history.isPending}
        columns={[
          'startedAt',
          'source',
          'status',
          'examined',
          'submitted',
          'failed',
        ].map<ColumnDef<Row>>((key) => ({
          accessorKey: key,
          header: t(`fms.fields.${key}`),
          cell: ({ row }) =>
            key === 'status'
              ? t(`fms.values.${String(row.original[key])}`)
              : String(row.original[key] ?? '—'),
        }))}
        renderCard={(r) => (
          <div className='flex flex-col gap-2 p-3'>
            <strong>{String(r.original.startedAt)}</strong>
            <span>
              {t(`fms.values.${String(r.original.status)}`)} ·{' '}
              {t('fms.fields.submitted')}: {String(r.original.submitted)}
            </span>
          </div>
        )}
      />
    </PageContainer>
  );
}
