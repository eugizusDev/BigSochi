import type { CSSProperties } from 'react';

// Static server-renderable visual slots for the three FeatureRow sections.
// No images, no external resources. Typography + geometry carry the message.

export function TerrainVisual() {
  return (
    <div className="lp-visual lp-visual--terrain" aria-hidden="true">
      {/* Elevation profile silhouette - three overlapping mountain shapes */}
      <svg
        className="lp-visual__svg"
        viewBox="0 0 320 160"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Back ridge: slate-deep */}
        <path
          d="M0 160 L40 90 L80 60 L120 40 L160 20 L200 45 L240 70 L280 50 L320 80 L320 160Z"
          fill="oklch(21% 0.04 265 / 0.18)"
        />
        {/* Mid ridge: emerald */}
        <path
          d="M0 160 L60 110 L100 80 L150 55 L190 75 L230 95 L270 75 L320 100 L320 160Z"
          fill="oklch(60% 0.11 183 / 0.22)"
        />
        {/* Front ridge: azure */}
        <path
          d="M0 160 L80 130 L130 105 L180 120 L220 108 L260 118 L320 130 L320 160Z"
          fill="oklch(59% 0.13 240 / 0.25)"
        />
        {/* Route line */}
        <polyline
          points="30,145 80,128 130,104 180,119 220,107 270,117 300,128"
          stroke="oklch(59% 0.13 240)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        {/* Start and end dots */}
        <circle cx="30" cy="145" r="5" fill="oklch(21% 0.04 265)" />
        <circle cx="300" cy="128" r="5" fill="oklch(59% 0.13 240)" />
      </svg>

      {/* Deliberately no figure badge here. A decorative silhouette carrying a
          concrete "+1 240 м" reads as data about a real route, and there is no
          real route behind it. The elevation numbers live in the planner, next
          to a profile that was actually computed. */}
    </div>
  );
}

export function GemsVisual() {
  // Category archetypes, NOT named places. Naming real landmarks here with
  // invented elevations would be exactly the fabricated-authority problem this
  // product positions itself against - and the reader cannot tell decoration
  // from data. Real places with real numbers live in the catalogue.
  const KINDS = [
    { label: 'Водопад', color: 'var(--color-azure)' },
    { label: 'Смотровая', color: 'var(--color-emerald)' },
    { label: 'Пещера', color: 'var(--color-slate-raised)' },
  ] as const;

  return (
    <div className="lp-visual lp-visual--gems" aria-hidden="true">
      {KINDS.map((kind, i) => (
        <div
          key={kind.label}
          className="lp-visual__card"
          style={
            { '--card-offset': `${i * 12}px`, '--card-color': kind.color } as CSSProperties
          }
        >
          <span className="lp-visual__card-accent" />
          <span className="lp-visual__card-name">{kind.label}</span>
        </div>
      ))}
    </div>
  );
}

export function OfflineVisual() {
  return (
    <div className="lp-visual lp-visual--offline" aria-hidden="true">
      {/* Phone silhouette with progress bar */}
      <svg
        className="lp-visual__svg"
        viewBox="0 0 120 200"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Phone body */}
        <rect
          x="10"
          y="8"
          width="100"
          height="184"
          rx="16"
          fill="oklch(28% 0.04 262)"
        />
        {/* Screen */}
        <rect
          x="18"
          y="24"
          width="84"
          height="148"
          rx="8"
          fill="oklch(21% 0.04 265)"
        />
        {/* Map tiles - simple grid of coloured blocks */}
        <rect x="22" y="28" width="37" height="37" rx="3" fill="oklch(60% 0.11 183 / 0.35)" />
        <rect x="63" y="28" width="35" height="37" rx="3" fill="oklch(59% 0.13 240 / 0.35)" />
        <rect x="22" y="69" width="37" height="37" rx="3" fill="oklch(59% 0.13 240 / 0.25)" />
        <rect x="63" y="69" width="35" height="37" rx="3" fill="oklch(60% 0.11 183 / 0.20)" />
        <rect x="22" y="110" width="76" height="20" rx="3" fill="oklch(65% 0.09 140 / 0.15)" />
        {/* Download bar */}
        <rect x="22" y="138" width="76" height="6" rx="3" fill="oklch(90% 0.01 240)" />
        <rect x="22" y="138" width="58" height="6" rx="3" fill="oklch(59% 0.13 240)" />
        {/* Home indicator */}
        <rect x="46" y="178" width="28" height="4" rx="2" fill="oklch(60% 0.04 262)" />
      </svg>

      <p className="lp-visual__caption">
        Скачай и езди без&nbsp;связи
      </p>
    </div>
  );
}
