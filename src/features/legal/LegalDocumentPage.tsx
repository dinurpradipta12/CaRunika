import { Link } from 'react-router-dom';
import { BrandLogo } from '@/components/common/BrandLogo';

interface LegalDocumentPageProps {
  doc: 'privacy' | 'terms';
}

export default function LegalDocumentPage({ doc }: LegalDocumentPageProps) {
  const isPrivacy = doc === 'privacy';

  return (
    <div className="min-h-screen bg-[var(--app-background)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-color)] bg-[var(--surface-primary)]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5 text-sm font-bold text-[var(--text-primary)]">
            <BrandLogo className="h-7 w-7" />
            <span>Cozel App</span>
          </Link>

          <nav aria-label="Legal Navigation" className="flex items-center gap-4 text-xs font-medium">
            <Link to="/" className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
              Back to App
            </Link>
            <Link
              to="/privacy"
              className={
                isPrivacy
                  ? 'font-semibold text-[var(--editorial-highlight)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }
            >
              Privacy Policy
            </Link>
            <Link
              to="/terms"
              className={
                !isPrivacy
                  ? 'font-semibold text-[var(--editorial-highlight)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }
            >
              Terms of Service
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <article className="space-y-5 rounded-3xl border border-[var(--border-color)] bg-[var(--surface-primary)] p-6 shadow-xs sm:p-8">
          <div className="border-b border-[var(--border-color)] pb-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--editorial-highlight)]">
              Cozel App — Legal &amp; Compliance
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
              {isPrivacy ? 'Privacy Policy' : 'Terms of Service'}
            </h1>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Effective Date: November 30, 2026 &bull; Application: <strong>Cozel App</strong> (
              <a
                href="https://cozelapp.dinurpradipta.com"
                className="underline hover:text-[var(--text-primary)]"
              >
                https://cozelapp.dinurpradipta.com
              </a>
              )
            </p>
          </div>

          {isPrivacy ? (
            <div className="space-y-5 text-sm leading-relaxed text-[var(--text-secondary)]">
              <p>
                This Privacy Policy explains how <strong>Cozel App</strong> collects, uses, stores, and
                protects your information when you access{' '}
                <a
                  href="https://cozelapp.dinurpradipta.com"
                  className="text-[var(--editorial-highlight)] underline"
                >
                  https://cozelapp.dinurpradipta.com
                </a>{' '}
                or sign in with Google.
              </p>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  1. Information We Collect
                </h2>
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>
                    <strong>Google Sign-In Identity Data:</strong> Cozel App requests only basic OpenID scopes (
                    <code>openid</code>, <code>email</code>, <code>profile</code>) to receive your Google User
                    ID, email address, display name, and avatar URL. We never access Gmail, Drive, Calendar, or
                    Contacts.
                  </li>
                  <li>
                    <strong>User-Created Workspace Data:</strong> Carousel decks, brand voices, ideation
                    boards, scripts, analytics CSV summaries, and client review snapshots created while signed
                    in are stored in IndexedDB and synced to your owner-isolated Supabase workspace.
                  </li>
                  <li>
                    <strong>Guest Mode:</strong> Unauthenticated visits on Create Hub remain ephemeral and do
                    not persist personal data to cloud storage.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  2. How We Use Information
                </h2>
                <p>
                  We use your information exclusively to authenticate your session, synchronize your projects
                  across devices, isolate Multi-Brand Workspaces, and fulfill exports you initiate. We do not
                  sell personal data, serve ads, or train general AI models on your Google user data.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  3. Google API Services User Data Policy
                </h2>
                <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--accent-soft)] p-4 text-xs leading-relaxed text-[var(--text-primary)]">
                  Cozel App&apos;s use and transfer to any other app of information received from Google APIs
                  will adhere to the{' '}
                  <a
                    href="https://developers.google.com/terms/api-services-user-data-policy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold underline"
                  >
                    Google API Services User Data Policy
                  </a>
                  , including the Limited Use requirements.
                </div>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  4. Data Retention, Security &amp; Deletion
                </h2>
                <p>
                  All network traffic is encrypted over HTTPS/TLS with Row-Level Security (RLS) in Supabase.
                  You can revoke access anytime via{' '}
                  <a
                    href="https://myaccount.google.com/permissions"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[var(--editorial-highlight)] underline"
                  >
                    Google Account Permissions
                  </a>{' '}
                  or request full deletion of your account and data within 14 days by emailing{' '}
                  <a
                    href="mailto:snailmentoringprogram@gmail.com"
                    className="font-medium text-[var(--editorial-highlight)] underline"
                  >
                    snailmentoringprogram@gmail.com
                  </a>
                  .
                </p>
              </section>
            </div>
          ) : (
            <div className="space-y-5 text-sm leading-relaxed text-[var(--text-secondary)]">
              <p>
                By accessing or using <strong>Cozel App</strong> at{' '}
                <a
                  href="https://cozelapp.dinurpradipta.com"
                  className="text-[var(--editorial-highlight)] underline"
                >
                  https://cozelapp.dinurpradipta.com
                </a>
                , you agree to these Terms of Service and our{' '}
                <Link to="/privacy" className="text-[var(--editorial-highlight)] underline">
                  Privacy Policy
                </Link>
                .
              </p>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  1. Accounts &amp; Guest Mode
                </h2>
                <p>
                  Create Hub exploration is available in ephemeral Guest Mode. Cloud persistence, exports,
                  Multi-Brand Workspaces, Content Pipeline, Reels Studio, Ideation, Analytics, and Settings
                  require signing in with a valid Google Account.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  2. Content Ownership
                </h2>
                <p>
                  You retain 100% ownership of all carousel designs, scripts, brand voice rules, and exported
                  assets created within Cozel App.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  3. Acceptable Use &amp; Support
                </h2>
                <p>
                  You agree not to misuse the platform, attempt unauthorized access, or bypass security
                  controls. For questions or account deletion requests, contact{' '}
                  <a
                    href="mailto:snailmentoringprogram@gmail.com"
                    className="font-medium text-[var(--editorial-highlight)] underline"
                  >
                    snailmentoringprogram@gmail.com
                  </a>
                  .
                </p>
              </section>
            </div>
          )}
        </article>
      </main>
    </div>
  );
}
