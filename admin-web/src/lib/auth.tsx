import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { api, setUnauthorizedHandler } from './api';
import type { User } from './types';

interface AuthCtx {
  user: User | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => void;
  refresh: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => {
    setUser(null);
    api('/auth/logout', { method: 'POST' }).catch(() => {});
  }, []);

  const refresh = useCallback(async () => {
    try {
      setUser(await api<User>('/auth/me'));
      // تجديد الجلسة: طول ما المدير بيفتح اللوحة مش هيتطلب منه يدخل تاني
      api('/auth/refresh', { method: 'POST' }).catch(() => {});
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [logout]);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    refresh();
  }, [logout, refresh]);

  const login = async (identifier: string, password: string) => {
    const res = await api<{ user: User }>('/auth/login', { body: { identifier, password } });
    if (res.user.role !== 'ADMIN') {
      await api('/auth/logout', { method: 'POST' }).catch(() => {});
      throw new Error('لوحة الإدارة للمديرين فقط');
    }
    setUser(res.user);
  };

  return <Ctx.Provider value={{ user, loading, login, logout, refresh }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
