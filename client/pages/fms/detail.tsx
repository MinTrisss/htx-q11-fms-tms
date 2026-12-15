import { useState, useRef } from 'react';
import {
  Link,
  Outlet,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router';
import {
  useApiClient,
  useSubmission,
  resolveAppUrl,
} from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@nocobase/i18n/client';
import { RouteDrawer } from '#components/route-drawer';
import { Button } from '#components/ui/button';
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from '#components/ui/alert-dialog';
import { AttachmentList } from '#components/attachment-list';
import { Input } from '#components/ui/input';
import { fields, type Entity, type Row } from './config.js';
import { FmsError } from './shared.js';
import { useData, usePermission } from './hooks.js';

export default function FmsDetail() {
  const { recordId } = useParams();
  const location = useLocation();
  const entity = location.pathname.split('/')[2] as Entity;
  const { t } = useTranslation();
  const api = useApiClient();
  const cache = useQueryClient();
  const navigate = useNavigate();
  const { session } = useAuthentication();
  const query = useData<{ data: Row }>(`records/${entity}/${recordId}`);
  const attachments = useData<{ data: Row[] }>(
    `attachments/${entity}/${recordId}`,
  );
  const canEdit = usePermission('edit'),
    canDelete = usePermission('delete'),
    canAttach = usePermission('attach'),
    canAssign = usePermission('assign'),
    canRenew = usePermission('renew');
  const [error, setError] = useState<unknown>();
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const submission = useSubmission({
    scope: `${session?.user.id}:fms:delete:${entity}:${recordId}`,
  });
  async function remove() {
    try {
      await submission.run({ recordId }, (key, signal) =>
        api.request({
          path: `fms/records/${entity}/${recordId}`,
          method: 'DELETE',
          headers: { 'Idempotency-Key': key },
          signal,
        }),
      );
      await cache.invalidateQueries({ queryKey: ['fms'] });
      void navigate(`/fms/${entity}${location.search}`);
    } catch (cause) {
      setError(cause);
    }
  }
  async function upload(file?: File) {
    if (!file) return;
    setUploading(true);
    setError(undefined);
    try {
      const body = new FormData();
      body.set('file', file);
      await api.request({
        path: `fms/attachments/${entity}/${recordId}`,
        method: 'POST',
        body,
      });
      await attachments.refetch();
    } catch (cause) {
      setError(cause);
    } finally {
      setUploading(false);
    }
  }
  return (
    <RouteDrawer
      title={t(`fms.entities.${entity}`)}
      closeTo={`/fms/${entity}${location.search}`}
    >
      {query.error ? (
        <FmsError error={query.error} retry={() => void query.refetch()} />
      ) : query.data ? (
        <div className='flex flex-col gap-5'>
          <div className='flex flex-wrap gap-2'>
            {canEdit && (
              <Button render={<Link to={`edit${location.search}`} />}>
                {t('fms.edit')}
              </Button>
            )}
            {canDelete && (
              <AlertDialog>
                <AlertDialogTrigger render={<Button variant='outline' />}>
                  {t('fms.delete')}
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogTitle>
                    {t('fms.deleteTitle', {
                      name: String(
                        query.data.data.vehicle_code ??
                          query.data.data.owner_code ??
                          query.data.data.driver_code,
                      ),
                    })}
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    {t('fms.deleteHelp')}
                  </AlertDialogDescription>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{t('fms.cancel')}</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => void remove()}
                      disabled={submission.submitting}
                    >
                      {t('fms.delete')}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </div>
          {!!error && <FmsError error={error} />}
          <dl className='grid grid-cols-1 gap-3'>
            {fields[entity]
              .filter((f) => f.key !== 'person_id')
              .map((f) => (
                <div
                  className='grid grid-cols-2 gap-3 border-b pb-2'
                  key={f.key}
                >
                  <dt className='text-sm text-muted-foreground'>
                    {t(`fms.fields.${f.key}`)}
                  </dt>
                  <dd className='break-words text-sm'>
                    {f.options
                      ? t(`fms.values.${String(query.data.data[f.key])}`)
                      : String(query.data.data[f.key] ?? '—')}
                  </dd>
                </div>
              ))}
          </dl>
          {entity === 'vehicles' && (
            <div className='flex flex-wrap gap-2'>
              <Button
                variant='outline'
                render={<Link to={`/fms/assignments?vehicleId=${recordId}`} />}
              >
                {t('fms.assignmentHistory')}
              </Button>
              <Button
                variant='outline'
                render={<Link to={`/fms/badges?vehicleId=${recordId}`} />}
              >
                {t('fms.badgeHistory')}
              </Button>
              {canAssign && (
                <Button
                  variant='outline'
                  render={
                    <Link to={`/fms/assignments/new?vehicleId=${recordId}`} />
                  }
                >
                  {t('fms.assign')}
                </Button>
              )}
              {canRenew && (
                <Button
                  variant='outline'
                  render={<Link to={`/fms/badges/new?vehicleId=${recordId}`} />}
                >
                  {t('fms.renew')}
                </Button>
              )}
            </div>
          )}
          {entity === 'owners' && (
            <Link
              className='text-primary'
              to={`/fms/vehicles?ownerId=${recordId}`}
            >
              {t('fms.ownedVehicles')}
            </Link>
          )}
          <section className='flex flex-col gap-3'>
            <h2 className='text-lg font-semibold'>{t('fms.files')}</h2>
            {attachments.error && (
              <FmsError
                error={attachments.error}
                retry={() => void attachments.refetch()}
              />
            )}
            <AttachmentList
              labels={{
                title: t('fms.files'),
                images: t('fms.images'),
                files: t('fms.files'),
                pending: t('fms.values.pending'),
                upload: t('fms.upload'),
                preview: t('fms.preview'),
                download: t('fms.download'),
                remove: t('fms.delete'),
                uploading: t('fms.uploading'),
                removeTitle: t('fms.delete'),
                removeDescription: t('fms.deleteHelp'),
                removeConfirm: t('fms.delete'),
                cancel: t('fms.cancel'),
                previous: t('fms.previous'),
                next: t('fms.next'),
              }}
              files={(attachments.data?.data ?? []).map((f) => ({
                id: String(f.id),
                name: String(f.filename),
                size: Number(f.size),
                image: false,
                url: resolveAppUrl(`/api/fms/files/${String(f.id)}`),
                downloadUrl: resolveAppUrl(`/api/fms/files/${String(f.id)}`),
              }))}
            />
            {canAttach && (
              <>
                <Button
                  type='button'
                  variant='outline'
                  disabled={uploading}
                  onClick={() => fileInput.current?.click()}
                >
                  {t(uploading ? 'fms.uploading' : 'fms.upload')}
                </Button>
                <Input
                  ref={fileInput}
                  className='sr-only'
                  aria-label={t('fms.upload')}
                  type='file'
                  disabled={uploading}
                  onChange={(e) => void upload(e.target.files?.[0])}
                />
                <p className='text-sm text-muted-foreground'>
                  {t(uploading ? 'fms.uploading' : 'fms.fileHelp')}
                </p>
              </>
            )}
          </section>
        </div>
      ) : (
        <p role='status'>{t('fms.loading')}</p>
      )}
      <Outlet />
    </RouteDrawer>
  );
}
