// Static server-renderable visual slot for the offline-maps FeatureRow.
// No images, no external resources. Typography + geometry carry the message.
//
// The terrain and hidden-gems visuals that used to live here moved to a real
// 3D scene (TerrainFeatureSection) - a decorative SVG mountain silhouette next
// to a planner that computes real elevation profiles was always a slight lie
// of confidence, and once a real terrain render existed there was no reason
// to keep the illustration.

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
