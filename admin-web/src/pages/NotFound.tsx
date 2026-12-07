import { Link, useLocation } from 'react-router-dom';
import { Card } from '../components/ui';

/** رابط غلط: نقول إن الصفحة مش موجودة بدل ما نحوّل للرئيسية من غير ما حد يعرف */
export default function NotFound() {
  const { pathname } = useLocation();
  return (
    <Card className="mx-auto mt-10 max-w-md text-center">
      <div className="num text-4xl font-semibold text-ink-mute">404</div>
      <h1 className="mt-2 text-lg font-semibold text-ink">الصفحة دي مش موجودة</h1>
      <p className="mt-1 text-sm text-ink-mute">
        الرابط <span dir="ltr" className="rounded bg-canvas-soft px-1.5 py-0.5 font-mono text-xs">{pathname}</span> غلط أو اتشال.
      </p>
      <div className="mt-5 flex justify-center gap-2 text-sm">
        <Link to="/" className="rounded-lg bg-ink px-3.5 py-2 font-medium text-white hover:bg-ink-hover">الرئيسية</Link>
        <Link to="/tickets" className="rounded-lg border border-hairline-input px-3.5 py-2 font-medium text-ink hover:bg-canvas-soft">البلاغات</Link>
      </div>
    </Card>
  );
}
