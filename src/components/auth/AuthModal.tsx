import { useEffect } from 'react';
import { GoogleAuthCard } from '@/components/auth/GoogleAuthCard';
import { useAuthStore } from '@/stores/useAuthStore';

export function AuthModal() {
  const open = useAuthStore((s) => s.authModalOpen);
  const reason = useAuthStore((s) => s.authModalReason);
  const closeAuthModal = useAuthStore((s) => s.closeAuthModal);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAuthModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, closeAuthModal]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Masuk dengan Google"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeAuthModal();
      }}
    >
      <div className="my-auto w-full max-w-4xl">
        <GoogleAuthCard reason={reason || undefined} onClose={closeAuthModal} />
      </div>
    </div>
  );
}
