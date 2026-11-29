import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useToast } from '../components/ui';
import { api } from './api';

export function useApi<T = any>(path: string | null, query?: Record<string, unknown>, opts: { refetchInterval?: number } = {}) {
  return useQuery<T>({
    queryKey: [path, query],
    queryFn: () => api<T>(path!, { query }),
    enabled: !!path,
    refetchInterval: opts.refetchInterval,
  });
}

/** تنفيذ عملية مع رسالة نجاح وتحديث كل البيانات المعروضة */
export function useAction<A = any, R = any>(fn: (args: A) => Promise<R>, success?: string) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation<R, Error, A>({
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries();
      if (success) toast(success);
    },
    onError: (e) => toast(e.message, true),
  });
}

export function usePage() {
  return useState(1);
}
