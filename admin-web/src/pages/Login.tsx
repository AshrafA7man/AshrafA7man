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
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-brand-band p-12 text-white lg:flex lg:flex-col lg:justify-end">
        <div className="absolute -left-24 -top-24 h-96 w-96 rounded-full bg-brand-sky/30 blur-3xl" />
        <div className="absolute bottom-10 right-10 h-64 w-64 rounded-full bg-brand/30 blur-3xl" />
        <div className="relative max-w-md">
          <h2 className="text-3xl font-semibold leading-snug">إدارة الصيانة والتأجير من مكان واحد</h2>
          <p className="mt-3 text-white/80">البلاغات، الفنيين، العهد، الفواتير وعقود الإيجار — كل حاجة متابعة لحظة بلحظة.</p>
        </div>
      </div>
      <div className="flex items-center justify-center bg-canvas-soft p-6">
        <form onSubmit={submit} className="card w-full max-w-sm space-y-5 p-8 shadow-level-2">
          <div className="text-center">
            <img src="/logo.png" alt="wecan" className="mx-auto h-12 w-auto" />
            <h1 className="mt-5 text-xl font-semibold text-ink">لوحة الإدارة</h1>
            <p className="text-sm text-ink-mute">سجّل دخولك للمتابعة</p>
          </div>
          <Field label="الإيميل"><input className="input" type="email" dir="ltr" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required autoFocus /></Field>
          <Field label="كلمة السر"><input className="input" type="password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
          <ErrorBox error={error} />
          <Button type="submit" className="w-full" loading={busy}>دخول</Button>
        </form>
      </div>
    </div>
  );
}
