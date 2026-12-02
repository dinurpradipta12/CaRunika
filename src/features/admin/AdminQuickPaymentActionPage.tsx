import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Crown, Loader2, XCircle } from 'lucide-react';
import { Button } from '@/components/common/Button';
import {
  formatIdr,
  quickReviewPaymentByTelegramKey,
  type QuickReviewPaymentResult,
} from '@/services/monetization/monetizationService';

export default function AdminQuickPaymentActionPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<QuickReviewPaymentResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const id = searchParams.get('id') || '';
    const key = searchParams.get('key') || '';
    const action = searchParams.get('action') === 'rejected' ? 'rejected' : 'approved';

    const run = async () => {
      if (!id || !key) {
        setErrorMsg('Parameter tautan konfirmasi tidak lengkap.');
        setLoading(false);
        return;
      }
      try {
        const res = await quickReviewPaymentByTelegramKey(id, key, action);
        if (!cancelled) {
          setResult(res);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses konfirmasi pembayaran.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--app-background)] p-4">
      <div className="w-full max-w-md space-y-4 rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-6 text-center shadow-lg">
        {loading ? (
          <div className="space-y-3 py-6">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-[var(--editorial-highlight)]" />
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Memproses konfirmasi pembayaran...
            </p>
          </div>
        ) : errorMsg ? (
          <div className="space-y-3">
            <XCircle className="mx-auto h-10 w-10 text-rose-600" />
            <h1 className="text-base font-bold text-[var(--text-primary)]">Konfirmasi Gagal</h1>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{errorMsg}</p>
            <Button size="sm" onClick={() => navigate('/admin?tab=pro-package')}>
              Buka Panel Admin Pro
            </Button>
          </div>
        ) : result ? (
          <div className="space-y-3">
            {result.status === 'approved' ? (
              <CheckCircle2 className="mx-auto h-11 w-11 text-emerald-600" />
            ) : (
              <XCircle className="mx-auto h-11 w-11 text-rose-600" />
            )}

            <div className="space-y-1">
              <p className="inline-flex items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--surface-secondary)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                <Crown className="h-3 w-3 text-amber-600" />
                {result.alreadyProcessed ? 'Sudah Diproses Sebelumnya' : 'Konfirmasi Cepat Telegram'}
              </p>
              <h1 className="text-lg font-bold text-[var(--text-primary)]">
                {result.status === 'approved'
                  ? 'Pembayaran Disetujui — Pro Aktif!'
                  : 'Pembayaran Ditolak'}
              </h1>
            </div>

            <div className="space-y-1 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-secondary)]/55 p-3 text-left text-xs">
              <p>
                <span className="text-[var(--text-muted)]">Akun:</span>{' '}
                <strong className="text-[var(--text-primary)]">{result.userEmail || '-'}</strong>
              </p>
              <p>
                <span className="text-[var(--text-muted)]">Paket:</span>{' '}
                <strong className="text-[var(--text-primary)]">{result.tierName || '-'}</strong>
              </p>
              <p>
                <span className="text-[var(--text-muted)]">Nominal:</span>{' '}
                <strong className="text-[var(--text-primary)]">
                  {formatIdr(result.amountIdr || 0)}
                </strong>
              </p>
              {result.status === 'approved' && result.expiresAt ? (
                <p>
                  <span className="text-[var(--text-muted)]">
                    {result.accumulated ? 'Terakumulasi s/d:' : 'Aktif hingga:'}
                  </span>{' '}
                  <strong className="text-emerald-700">
                    {new Date(result.expiresAt).toLocaleDateString('id-ID', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </strong>
                </p>
              ) : null}
            </div>

            <div className="flex items-center justify-center gap-2 pt-2">
              <Button size="sm" onClick={() => navigate('/admin?tab=pro-package')}>
                Buka Panel Admin Pro
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
