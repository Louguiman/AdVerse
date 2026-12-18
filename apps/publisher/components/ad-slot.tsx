'use client';

import { useAdConsent } from './consent-provider';

type AdSlotProps = {
  slot: string;
  format?: string;
  provider?: string;
  requiresConsent?: boolean;
  policyStatus?: string;
  reportingUnit?: string;
};

export function AdSlot({ slot, format = 'banner', provider = 'adsense', requiresConsent = true, policyStatus = 'unknown', reportingUnit }: AdSlotProps) {
  const { consentGranted, grantConsent } = useAdConsent();
  const policyOk = policyStatus === 'eligible';
  const consentOk = !requiresConsent || consentGranted;
  const ready = policyOk && consentOk;
  let message = 'Ad slot pending eligibility check.';
  if (policyStatus === 'blocked') message = 'Ad slot blocked by policy.';
  else if (policyStatus === 'review') message = 'Ad slot pending policy review.';
  else if (policyOk && !consentOk) message = 'Ads load only after your consent.';
  else if (ready) message = `Ad slot ready: ${slot}`;

  return (
    <aside
      className="ad-slot"
      data-ad-slot={slot}
      data-ad-provider={provider}
      data-ad-format={format}
      data-reporting-unit={reportingUnit ?? ''}
      data-policy-status={policyStatus}
      data-ad-loader="consent-managed"
      data-consent={consentGranted ? 'granted' : 'required'}
      aria-label="Advertisement"
    >
      <div className="ad-label">Advertisement</div>
      <div className="ad-box">
        <span>{message}</span>
        {policyOk && requiresConsent && !consentGranted ? <button type="button" onClick={grantConsent}>Enable ads</button> : null}
      </div>
    </aside>
  );
}
