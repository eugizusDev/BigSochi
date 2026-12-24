import { NextResponse } from 'next/server';
import { absoluteUrl } from '../../lib/siteUrl';

export const dynamic = 'force-dynamic';

// Common RSS probe path used by feed readers and AI crawlers; permanently
// points to the canonical RSS 2.0 endpoint at /feed.xml.
export function GET(): Response {
  return NextResponse.redirect(absoluteUrl('/feed.xml'), 308);
}
