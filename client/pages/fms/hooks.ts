import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useApiClient } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useQuery } from '@tanstack/react-query';
export function useData<T>(path: string, enabled = true) {
  const api = useApiClient();
  const { session } = useAuthentication();
  return useQuery({
    queryKey: ['fms', session?.user.id, path],
    queryFn: ({ signal }) => api.request<T>({ path: `fms/${path}`, signal }),
    enabled,
  });
}
export function usePermission(action: string, settings = false) {
  return useCan({
    resource: {
      type: settings ? 'settings' : 'composite',
      id: settings ? 'fms' : 'fms.fleet',
    },
    action,
  }).can;
}
