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
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas-soft px-4 py-10">
      <form onSubmit={submit} className="card w-full max-w-[380px] space-y-5 p-8 shadow-level-1">
        <div>
          <img src="/logo.png" alt="wecan" className="h-10 w-auto" />
          <h1 className="mt-6 text-xl font-semibold text-ink">تسجيل الدخول</h1>
          <p className="mt-1 text-sm text-ink-mute">لوحة إدارة الصيانة والتأجير</p>
        </div>
        <Field label="الإيميل"><input className="input" type="email" dir="ltr" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required autoFocus /></Field>
        <Field label="كلمة السر"><input className="input" type="password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
        <ErrorBox error={error} />
        <Button type="submit" className="w-full" loading={busy}>دخول</Button>
      </form>
      <p className="mt-6 text-xs text-ink-mute">wecan · your tech window</p>
    </div>
  );
}
