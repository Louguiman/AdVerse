'use client';

import { createContext, useContext, useMemo, useState } from 'react';

type AdConsentContextValue = {
  consentGranted: boolean;
  grantConsent: () => void;
  revokeConsent: () => void;
};

const AdConsentContext = createContext<AdConsentContextValue | null>(null);

export function ConsentProvider({ children }: { children: React.ReactNode }) {
  const [consentGranted, setConsentGranted] = useState(false);
  const value = useMemo(() => ({
    consentGranted,
    grantConsent: () => setConsentGranted(true),
    revokeConsent: () => setConsentGranted(false),
  }), [consentGranted]);

  return (
    <AdConsentContext.Provider value={value}>
      {children}
      <div className="consent-banner" data-consent-banner="ads" aria-label="Advertising consent">
        <span>{consentGranted ? 'Ads enabled by your consent.' : 'Ads stay off until you opt in.'}</span>
        {consentGranted ? (
          <button type="button" onClick={value.revokeConsent}>Disable ads</button>
        ) : (
          <button type="button" onClick={value.grantConsent}>Enable ads</button>
        )}
      </div>
    </AdConsentContext.Provider>
  );
}

export function useAdConsent(): AdConsentContextValue {
  const value = useContext(AdConsentContext);
  if (!value) throw new Error('useAdConsent requires ConsentProvider');
  return value;
}
