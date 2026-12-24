import { expect, it } from 'vitest';
import { safeJsonLd } from './jsonLd';

it('cannot break out of the script block and keeps the text', () => {
  const value = { name: 'a</script >b<!-- c </SCRIPT>' };
  const json = safeJsonLd(value);
  expect(json).not.toContain('<');
  expect(JSON.parse(json)).toEqual(value);
});
