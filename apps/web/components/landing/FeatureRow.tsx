import type { ReactNode } from 'react';
import { Reveal } from '../motion/Reveal';
import { MagneticLink } from '../motion/MagneticLink';

// Reusable alternating section, modelled on komoot's feature rows.
// The visual slot (children) can be any server-safe ReactNode: an SVG
// illustration, a static map embed, or a styled aside. No photos assumed.
//
// Motion: the text column reveals as a short stagger (eyebrow, title, body,
// CTA), and the visual arrives LAST and travels further. Leading with the copy
// and letting the illustration catch up is what makes the row read as a
// composition rather than as four elements that happened to fade in.

type Props = {
  readonly eyebrow: string;
  readonly title: string;
  readonly body: string;
  readonly ctaHref: string;
  readonly ctaLabel: string;
  readonly reversed?: boolean;
  readonly children: ReactNode;
};

export function FeatureRow({
  eyebrow,
  title,
  body,
  ctaHref,
  ctaLabel,
  reversed = false,
  children,
}: Props) {
  return (
    <section
      className={`lp-feature${reversed ? ' lp-feature--reversed' : ''}`}
      aria-labelledby={`lp-feature-title-${ctaHref.replace(/\//g, '-')}`}
    >
      <div className="lp-feature__text">
        <Reveal as="p" className="lp-feature__eyebrow" index={0} y={12}>
          {eyebrow}
        </Reveal>
        <Reveal as="div" index={1}>
          <h2
            className="lp-feature__title"
            id={`lp-feature-title-${ctaHref.replace(/\//g, '-')}`}
          >
            {title}
          </h2>
        </Reveal>
        <Reveal as="p" className="lp-feature__body" index={2}>
          {body}
        </Reveal>
        <Reveal as="div" index={3}>
          <MagneticLink href={ctaHref} className="lp-btn lp-btn--outline" strength={0.2}>
            {ctaLabel}
          </MagneticLink>
        </Reveal>
      </div>
      {/* Travels further (y=40) and lands after the copy, so the eye reads
          text first and the illustration resolves the sentence. */}
      <Reveal as="div" className="lp-feature__visual" index={4} y={40}>
        <div aria-hidden="true">{children}</div>
      </Reveal>
    </section>
  );
}
