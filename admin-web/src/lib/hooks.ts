import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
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

/** تنبيه لو فيه عميل تاني بنفس الاسم بالظبط (مش ممنوع، بس يمكن يكون مكرر) */
export function useSameNameCustomers(name: string, exceptId?: number) {
  const [q, setQ] = useState('');
  useEffect(() => { const t = setTimeout(() => setQ(name.trim()), 400); return () => clearTimeout(t); }, [name]);
  const { data } = useApi<{ items: { id: number; name: string; phone?: string | null }[] }>(q.length >= 3 ? '/customers' : null, { search: q, pageSize: 5 });
  const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  return q.length >= 3 ? (data?.items ?? []).filter((c) => c.id !== exceptId && norm(c.name) === norm(q)) : [];
}
