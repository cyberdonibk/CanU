import { CheckCircle2, Download } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall.ts';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, promptInstall } = usePWAInstall();

  if (isInstalled) {
    if (compact) return null;
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Installed App
      </span>
    );
  }

  if (!isInstallable) return null;

  return (
    <button
      type="button"
      onClick={() => void promptInstall()}
      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600/30 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold text-xs px-3 py-2 transition-colors cursor-pointer"
      title="Install CanYou on your device"
    >
      <Download className="w-3.5 h-3.5" />
      <span>{compact ? 'Install' : 'Install App'}</span>
    </button>
  );
}
