import { FormEvent, useState } from 'react';
import { Button, ErrorBox, Field } from '../components/ui';
import { useAuth } from '../lib/auth';

export default function Login() {
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try { await login(identifier, password); } catch (err) { setError(err); } finally { setBusy(false); }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-900 to-brand-900 p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6">
        <div className="text-center">
          <div className="text-4xl">🖨</div>
          <h1 className="mt-2 text-xl font-bold">لوحة إدارة الصيانة</h1>
          <p className="text-sm text-slate-500">سجّل دخولك للمتابعة</p>
        </div>
        <Field label="الإيميل"><input className="input" type="email" dir="ltr" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required autoFocus /></Field>
        <Field label="كلمة السر"><input className="input" type="password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
        <ErrorBox error={error} />
        <Button type="submit" className="w-full" loading={busy}>دخول</Button>
      </form>
    </div>
  );
}
