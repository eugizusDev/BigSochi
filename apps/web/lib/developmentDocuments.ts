// Declarations, permits and expert reports behind each model, with their numbers
// and dates. Generated from data/development-plans/*.json.

import documentsJson from './developmentDocuments.generated.json';
import { factsFor, type FactSource } from './developmentFacts';

const DOCUMENTS = documentsJson as Readonly<Record<string, readonly FactSource[]>>;

export function documentsFor(slug: string): readonly FactSource[] {
  return Object.hasOwn(DOCUMENTS, slug) ? DOCUMENTS[slug]! : [];
}

/** Documents first, then publications; a page cited by both is listed once. */
export function sourcesFor(slug: string): readonly FactSource[] {
  const all = [...documentsFor(slug), ...(factsFor(slug)?.sources ?? [])];
  return all.filter(({ url }, i) => all.findIndex((other) => other.url === url) === i);
}
