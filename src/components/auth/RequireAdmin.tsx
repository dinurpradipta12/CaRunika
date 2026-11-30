import { useEffect, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { isAdminAuthenticated } from '@/services/admin/adminService';

/**
 * Strictly guards `/admin` routes. Any visitor without an active verified
 * admin session (guest or regular Google user) is silently redirected to `/`
 * without rendering any admin chrome or revealing the route's existence.
 */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const [isAdmin, setIsAdmin] = useState(() => isAdminAuthenticated());

  useEffect(() => {
    const sync = () => setIsAdmin(isAdminAuthenticated());
    window.addEventListener('carousel:admin-updated', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('carousel:admin-updated', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
