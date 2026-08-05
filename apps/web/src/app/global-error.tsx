'use client';

import { useEffect } from 'react';

/**
 * Global error boundary (Next.js App Router).
 * Catches errors in the root layout itself and must render its own <html>/<body>.
 * Kept dependency-free (no @alumnicommons/ui) since the root layout may have failed.
 * Closes audit gap C14/C15 — no global error boundary existed.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // eslint-disable-next-line no-console
    console.error('AlumniCommons global error:', error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          fontFamily: 'system-ui, sans-serif',
          background: '#f8fafc',
          color: '#0f172a',
        }}
      >
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem',
            textAlign: 'center',
          }}
        >
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>
            AlumniCommons Platform encountered an error
          </h1>
          <p style={{ marginTop: '0.5rem', color: '#475569', maxWidth: '28rem' }}>
            An unexpected error occurred while loading the application. Please try
            again.
          </p>
          <button
            onClick={reset}
            style={{
              marginTop: '1.5rem',
              padding: '0.5rem 1rem',
              borderRadius: '0.375rem',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
