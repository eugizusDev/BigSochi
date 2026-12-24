// Declarations, permits and expert reports behind each model, with their numbers
// and dates. Generated from data/development-plans/*.json.

import documentsJson from './developmentDocuments.generated.json';
import type { FactSource } from './developmentFacts';

const DOCUMENTS = documentsJson as Readonly<Record<string, readonly FactSource[]>>;

export function documentsFor(slug: string): readonly FactSource[] {
  return Object.hasOwn(DOCUMENTS, slug) ? DOCUMENTS[slug]! : [];
}
