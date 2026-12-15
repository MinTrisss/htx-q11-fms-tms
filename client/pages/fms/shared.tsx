import { Card, CardContent, CardHeader, CardTitle } from '#components/ui/card';
import { ApiClientError } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Button } from '#components/ui/button';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '#components/ui/select';
import type { ReactNode } from 'react';
export function FmsSelect({
  value,
  onChange,
  options,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  label: string;
}) {
  return (
    <Select
      value={value}
      onValueChange={(v) => onChange(String(v ?? ''))}
      items={Object.fromEntries(options.map((o) => [o.value, o.label]))}
    >
      <SelectTrigger aria-label={label} className='w-full'>
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
export function FmsError({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  const { t } = useTranslation();
  const reason = error instanceof ApiClientError ? error.reason : '';
  return (
    <div
      role='alert'
      className='flex flex-wrap items-center gap-3 rounded-lg border border-destructive p-4 text-sm'
    >
      <span>{t(`fms.errors.${reason}`, { defaultValue: t('fms.error') })}</span>
      {retry && (
        <Button variant='outline' onClick={retry}>
          {t('fms.retry')}
        </Button>
      )}
    </div>
  );
}
export function Stat({
  title,
  value,
  children,
}: {
  title: string;
  value: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className='text-sm text-muted-foreground'>{title}</CardTitle>
      </CardHeader>
      <CardContent className='flex flex-col gap-2'>
        <p className='text-3xl font-semibold'>{value}</p>
        {children}
      </CardContent>
    </Card>
  );
}
