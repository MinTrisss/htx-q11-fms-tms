import { DatePicker } from '#components/date-picker';
import { parseDateOnly, formatDateOnly } from '../../lib/date-only.js';
import { useId, useState } from 'react';
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router';
import { useApiClient, useSubmission } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@nocobase/i18n/client';
import { RouteDialog } from '#components/route-dialog';
import { FeedbackForm } from '#components/feedback-form';
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldDescription,
} from '#components/ui/field';
import { Input } from '#components/ui/input';
import { Textarea } from '#components/ui/textarea';
import { Button } from '#components/ui/button';
import {
  fields,
  label,
  type Entity,
  type FieldSpec,
  type Row,
} from './config.js';
import { FmsSelect, FmsError } from './shared.js';
import { useData } from './hooks.js';

function RelationField({
  spec,
  value,
  onChange,
  vehicleId,
}: {
  spec: FieldSpec;
  value: string;
  onChange: (v: string, selected?: Row) => void;
  vehicleId?: string;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const query = useData<{ data: Row[] }>(
    spec.relation === 'persons'
      ? `persons?search=${encodeURIComponent(search)}`
      : `records/${spec.relation}?pageSize=100&search=${encodeURIComponent(search)}${spec.relation === 'assignments' ? `&status=active${vehicleId ? `&vehicleId=${vehicleId}` : ''}` : ''}`,
  );
  return (
    <div className='flex flex-col gap-2'>
      <Input
        aria-label={t('fms.search')}
        placeholder={t('fms.search')}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {query.error ? (
        <FmsError error={query.error} retry={() => void query.refetch()} />
      ) : (
        <FmsSelect
          label={t(`fms.fields.${spec.key}`)}
          value={value}
          onChange={(v) =>
            onChange(
              v,
              query.data?.data.find((r) => String(r.id) === v),
            )
          }
          options={[
            { value: '', label: t('fms.choose') },
            ...(query.data?.data ?? []).map((r) => ({
              value: String(r.id),
              label: label(r),
            })),
          ]}
        />
      )}
      {!query.isPending && !query.data?.data.length && (
        <p className='text-sm text-muted-foreground'>{t('fms.noRelated')}</p>
      )}
    </div>
  );
}
export default function FmsForm() {
  const entity = useLocation().pathname.split('/')[2] as Entity;
  const { recordId } = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const api = useApiClient();
  const client = useQueryClient();
  const { t } = useTranslation();
  const { session } = useAuthentication();
  const formId = useId();
  const [values, setValues] = useState<Record<string, string>>({
    status: 'active',
    transport_type: 'cargo',
    badgeType: 'cargo',
    vehicleId: search.get('vehicleId') ?? '',
  });
  const [saved, setSaved] = useState(values);
  const [error, setError] = useState<unknown>();
  const query = useData<{ data: Row }>(
    `records/${entity}/${recordId}`,
    !!recordId,
  );
  const [loaded, setLoaded] = useState<string>();
  if (query.data && loaded !== `${entity}:${recordId}`) {
    const next = Object.fromEntries(
      fields[entity].map((f) => [f.key, String(query.data.data[f.key] ?? '')]),
    );
    setLoaded(`${entity}:${recordId}`);
    setValues(next);
    setSaved(next);
  }
  const submission = useSubmission({
    scope: `${session?.user.id}:fms:${entity}:${recordId ?? 'new'}`,
  });
  const closeTo = `/fms/${entity}${search.size ? `?${search}` : ''}`;
  const close = () => {
    void navigate(closeTo);
  };
  async function submit() {
    setError(undefined);
    try {
      const result = await submission.run(
        values,
        async (key, signal, input) => {
          const parsed: Row = {};
          for (const field of fields[entity]) {
            const v = input[field.key]?.trim() ?? '';
            if (!v) {
              if (
                [
                  'person_id',
                  'replacesAssignmentId',
                  'issuingAuthority',
                  'notes',
                ].includes(field.key)
              )
                continue;
              if (field.required) throw new Error('FMS_INVALID_INPUT');
              parsed[field.key] = null;
            } else
              parsed[field.key] =
                field.type === 'number' || field.relation ? Number(v) : v;
          }
          const path =
            entity === 'assignments'
              ? 'fms/assign'
              : entity === 'badges'
                ? 'fms/renew'
                : `fms/records/${entity}${recordId ? `/${recordId}` : ''}`;
          return api.request({
            path,
            method: recordId ? 'PUT' : 'POST',
            json: ['assignments', 'badges'].includes(entity)
              ? parsed
              : { values: parsed },
            headers: { 'Idempotency-Key': key },
            signal,
          });
        },
      );
      if (!result) return;
      setSaved(values);
      await client.invalidateQueries({ queryKey: ['fms'] });
      close();
    } catch (cause) {
      setError(cause);
    }
  }
  return (
    <RouteDialog
      title={t(
        recordId
          ? 'fms.edit'
          : entity === 'badges'
            ? 'fms.renew'
            : entity === 'assignments'
              ? 'fms.assign'
              : 'fms.new',
      )}
      closeTo={closeTo}
      beforeClose={() => !submission.submitting}
      footer={
        <>
          <Button
            variant='outline'
            onClick={close}
            disabled={submission.submitting}
          >
            {t('fms.cancel')}
          </Button>
          <Button
            type='submit'
            form={formId}
            disabled={submission.submitting || (!!recordId && !query.data)}
          >
            {t(submission.submitting ? 'fms.saving' : 'fms.save')}
          </Button>
        </>
      }
    >
      {query.error && recordId ? (
        <FmsError error={query.error} retry={() => void query.refetch()} />
      ) : (
        <FeedbackForm
          id={formId}
          submitting={submission.submitting}
          error={error}
          errorContent={error ? <FmsError error={error} /> : undefined}
          values={() => values}
          savedValues={saved}
          onSubmit={(e) => {
            e.preventDefault();
            return submit();
          }}
        >
          <FieldGroup>
            {fields[entity]
              .filter((spec) => !recordId || spec.key !== 'person_id')
              .map((spec) => (
                <Field key={spec.key}>
                  <FieldLabel htmlFor={`${formId}-${spec.key}`}>
                    {t(`fms.fields.${spec.key}`)}
                    {spec.required ? ' *' : ''}
                  </FieldLabel>
                  {spec.relation ? (
                    <RelationField
                      spec={spec}
                      value={values[spec.key] ?? ''}
                      vehicleId={values.vehicleId}
                      onChange={(v, selected) =>
                        setValues((p) => ({
                          ...p,
                          [spec.key]: v,
                          ...(spec.key === 'person_id' && selected
                            ? Object.fromEntries(
                                [
                                  'full_name',
                                  'phone',
                                  'email',
                                  'identity_number',
                                  'identity_issued_date',
                                  'identity_issued_place',
                                  'date_of_birth',
                                  'address',
                                ].map((k) => [k, String(selected[k] ?? '')]),
                              )
                            : {}),
                        }))
                      }
                    />
                  ) : spec.options ? (
                    <FmsSelect
                      label={t(`fms.fields.${spec.key}`)}
                      value={values[spec.key] ?? ''}
                      onChange={(v) =>
                        setValues((p) => ({ ...p, [spec.key]: v }))
                      }
                      options={spec.options.map((v) => ({
                        value: v,
                        label: t(`fms.values.${v}`),
                      }))}
                    />
                  ) : spec.type === 'date' ? (
                    <DatePicker
                      id={`${formId}-${spec.key}`}
                      value={parseDateOnly(values[spec.key])}
                      disabled={
                        !recordId &&
                        !!values.person_id &&
                        ['identity_issued_date', 'date_of_birth'].includes(
                          spec.key,
                        )
                      }
                      clearable={!spec.required}
                      onChange={(v) =>
                        setValues((p) => ({
                          ...p,
                          [spec.key]: formatDateOnly(v),
                        }))
                      }
                    />
                  ) : spec.type === 'textarea' ? (
                    <Textarea
                      id={`${formId}-${spec.key}`}
                      value={values[spec.key] ?? ''}
                      onChange={(e) =>
                        setValues((p) => ({ ...p, [spec.key]: e.target.value }))
                      }
                    />
                  ) : (
                    <Input
                      id={`${formId}-${spec.key}`}
                      required={spec.required}
                      type={
                        spec.type === 'number'
                          ? 'number'
                          : spec.key === 'email'
                            ? 'email'
                            : 'text'
                      }
                      step={
                        spec.key === 'payload_capacity_kg' ? '0.01' : undefined
                      }
                      value={values[spec.key] ?? ''}
                      onChange={(e) =>
                        setValues((p) => ({ ...p, [spec.key]: e.target.value }))
                      }
                    />
                  )}
                  {spec.type === 'date' && (
                    <FieldDescription>{t('fms.dateHelp')}</FieldDescription>
                  )}
                  {spec.key === 'person_id' && (
                    <FieldDescription>{t('fms.sharedPerson')}</FieldDescription>
                  )}
                  {spec.key === 'replacesAssignmentId' && (
                    <FieldDescription>{t('fms.replaceHelp')}</FieldDescription>
                  )}
                </Field>
              ))}
          </FieldGroup>
        </FeedbackForm>
      )}
    </RouteDialog>
  );
}
