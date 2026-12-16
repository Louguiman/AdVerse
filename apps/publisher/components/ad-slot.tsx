type AdSlotProps = {
  slot: string;
  format?: string;
  provider?: string;
  consentGranted?: boolean;
};

export function AdSlot({ slot, format = 'banner', provider = 'adsense', consentGranted = false }: AdSlotProps) {
  return (
    <aside className="ad-slot" data-ad-slot={slot} data-ad-provider={provider} data-ad-format={format} data-consent={consentGranted ? 'granted' : 'required'} aria-label="Advertisement">
      <div className="ad-label">Advertisement</div>
      <div className="ad-box">
        {consentGranted ? `Ad slot ready: ${slot}` : 'Ads load only after consent and policy checks.'}
      </div>
    </aside>
  );
}
