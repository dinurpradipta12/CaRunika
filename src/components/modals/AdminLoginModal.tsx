import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck, X } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { loginAdminAsync } from '@/services/admin/adminService';
import { useToastStore } from '@/stores/useToastStore';

export function AdminLoginModal({
  open,
  onClose,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pushToast = useToastStore((s) => s.pushToast);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setError(null);
      setPassword('');
      if (!dialog.open && !dialog.hasAttribute('open')) {
        try {
          dialog.showModal();
        } catch {
          dialog.setAttribute('open', '');
        }
      }
    } else if (dialog.open || dialog.hasAttribute('open')) {
      try {
        dialog.close();
      } catch {
        dialog.removeAttribute('open');
      }
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    const handleClose = () => {
      if (open) onClose();
    };
    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, [open, onClose]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await loginAdminAsync(username, password);
      if (!res.ok) {
        setError(res.error || 'Kredensial tidak valid.');
        return;
      }
      setUsername('');
      setPassword('');
      setError(null);
      if (res.cloudWarning) {
        pushToast({
          title: 'Mode Admin Aktif (Lokal Saja)',
          description: res.cloudWarning,
          variant: 'warning',
        });
      } else {
        pushToast({
          title: 'Mode Administrator Aktif',
          description: 'Statistik sistem & pengaturan Early Access kini terbuka.',
          variant: 'success',
        });
      }
      onSuccess?.();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-label="Akses Sistem"
      className="fixed inset-0 z-50 m-auto max-h-fit w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-0 shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-xs"
    >
      <form onSubmit={handleSubmit} className="space-y-4 p-5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--editorial-highlight)]">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Administrator Access
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Masuk untuk mengelola statistik &amp; link Early Access.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Tutup dialog"
            onClick={onClose}
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] cs-focus cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3">
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-[var(--text-secondary)]">Username</span>
            <input
              type="text"
              autoComplete="username"
              autoFocus={open}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Masukkan username"
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-[var(--text-secondary)]">Password</span>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan password"
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-background)] py-2 pl-3 pr-9 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--editorial-highlight)]"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </label>
        </div>

        {error ? (
          <p role="alert" className="text-xs font-medium text-[var(--danger-color)]">
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button type="button" size="sm" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button
            type="submit"
            size="sm"
            variant="primary"
            disabled={!username.trim() || !password || submitting}
          >
            <Lock className="h-3.5 w-3.5" />
            <span>{submitting ? 'Memverifikasi...' : 'Masuk Mode Admin'}</span>
          </Button>
        </div>
      </form>
    </dialog>
  );
}
