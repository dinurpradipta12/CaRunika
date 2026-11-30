import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { GoogleAuthCard } from '@/components/auth/GoogleAuthCard';
import { isAdminAuthenticated } from '@/services/admin/adminService';
import { isSupabaseConfigured } from '@/services/supabase/client';
import { isGuestRestricted, useAuthStore } from '@/stores/useAuthStore';

interface RequireAuthProps {
  children: ReactNode;
  featureName?: string;
}

export function RequireAuth({ children, featureName }: RequireAuthProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const status = useAuthStore((s) => s.status);
  const forceGateForTest = useAuthStore((s) => s.forceGateForTest);
  const isAdminBypass = useAuthStore((s) => s.isAdminBypass);

  const gateEnabled = isSupabaseConfigured() || Boolean(forceGateForTest);

  if (gateEnabled && status === 'loading' && !isAdminBypass && !isAdminAuthenticated()) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-[var(--border-color)] border-t-[var(--text-primary)]" />
          <p className="text-sm text-[var(--text-secondary)]">Memeriksa sesi akun Cozel...</p>
        </div>
      </div>
    );
  }

  if (isGuestRestricted({ status, forceGateForTest, isAdminBypass })) {
    const label = featureName ? `halaman ${featureName}` : 'fitur ini';
    return (
      <div className="flex min-h-[75vh] items-center justify-center p-4 sm:p-8">
        <GoogleAuthCard
          title="Login Diperlukan"
          reason={`Anda sedang menggunakan Mode Tamu. Untuk mengakses ${label} dan menyimpan progres Anda ke cloud, silakan masuk dengan akun Google terlebih dahulu.`}
          redirectPath={`${location.pathname}${location.search}`}
          onBackToCreate={() => navigate('/')}
        />
      </div>
    );
  }

  return <>{children}</>;
}
