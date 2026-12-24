import type { BasemapId } from '@bigsochi/domain';

/** Compact 14px layer glyph shared by the planner and route-browser switches. */
export function BasemapIcon({ id }: { readonly id: BasemapId }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {id === 'schematic' && (
        <path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20zM9 4v13.5M15 6.5V20" />
      )}
      {id === 'hud' && (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3" />
          <circle cx="12" cy="12" r="2.2" fill="currentColor" />
        </>
      )}
      {id === 'satellite' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M3.6 9h16.8M3.6 15h16.8M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18" />
        </>
      )}
      {id === 'terrain' && <path d="M3 19 9.5 7l4 6.5L16.5 9 21 19z" />}
    </svg>
  );
}
