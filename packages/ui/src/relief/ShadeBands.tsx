'use client';

import { useId } from 'react';
import type { LightStretch } from './pathLight';

type Props = {
  readonly stretches: readonly LightStretch[];
  /** Outline of the ground: the shade fills the hill, not the sky above it. */
  readonly ground: string;
  readonly width: number;
  readonly height: number;
};

/** Shaded stretches of an elevation chart. */
export function ShadeBands({ stretches, ground, width, height }: Props) {
  const clip = useId();
  return (
    <g className="shade-bands" aria-hidden="true">
      <clipPath id={clip}>
        <path d={ground} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        {stretches
          .filter(({ light }) => light !== 'sun')
          .map(({ light, from, to }) => (
            <rect
              key={from}
              data-light={light}
              x={from * width}
              y={0}
              width={(to - from) * width}
              height={height}
            />
          ))}
      </g>
    </g>
  );
}
