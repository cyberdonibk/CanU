import { useEffect, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';

export function MapsQuotaBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onQuota = () => setVisible(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  if (!visible) return null;

  return (
    <div
      role="alert"
      className="sticky top-0 z-50 bg-amber-50 border-b border-amber-200 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-amber-900"
    >
      <div className="flex items-center gap-2">
        <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
        <span>
          Map service quota reached for this preview key. District quick-picks and coordinate inputs remain active so you can complete requests without interruption.
        </span>
      </div>
      <button
        type="button"
        onClick={() => setVisible(false)}
        aria-label="Dismiss map quota notice"
        className="p-1 rounded hover:bg-amber-100 text-amber-800 cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
