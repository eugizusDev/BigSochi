'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { LngLat } from '@bigsochi/domain';

// Shape returned by GET /api/search
type SearchResult = {
  readonly id: string;
  readonly name: string;
  readonly kind: string | null;
  readonly lng: number;
  readonly lat: number;
  readonly source: 'poi' | 'place';
};

export type PlaceSearchProps = {
  // Called when the user commits to a result (click or Enter).
  readonly onSelect: (result: { id: string; name: string; point: LngLat }) => void;
  readonly placeholder?: string;
  // URL of the Next.js API route. Defaults to /api/search so the component
  // works without config in the apps/web host.
  readonly searchUrl?: string;
};

const DEBOUNCE_MS = 280;
// Minimum length before we fetch: mirrors the server-side guard so the first
// keystroke never produces a 400.
const MIN_LEN = 2;

// Returns true when the user agent prefers reduced motion. Evaluated lazily so
// it does not error during SSR (matchMedia is browser-only).
function getPrefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function PlaceSearch({
  onSelect,
  placeholder = 'Поиск места...',
  searchUrl = '/api/search',
}: PlaceSearchProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  // -1 = no item focused; >= 0 = index in results.
  const [activeIndex, setActiveIndex] = useState(-1);
  const [hasError, setHasError] = useState(false);

  // Abort the in-flight request when a new one starts so stale responses do
  // not overwrite a more recent result set.
  const abortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  const listboxId = useId();
  const inputId = useId();

  const fetch_ = useCallback(
    async (q: string) => {
      if (q.trim().length < MIN_LEN) {
        setResults([]);
        setIsOpen(false);
        setHasError(false);
        return;
      }

      // Cancel the previous request before starting a new one.
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsLoading(true);
      setHasError(false);

      try {
        const url = `${searchUrl}?q=${encodeURIComponent(q)}`;
        const res = await globalThis.fetch(url, { signal: controller.signal });
        if (!res.ok) {
          setHasError(true);
          setResults([]);
          setIsOpen(true);
          setIsLoading(false);
          return;
        }
        const json = (await res.json()) as { results: SearchResult[] };
        setResults(json.results ?? []);
        setIsOpen(true);
        setActiveIndex(-1);
        setIsLoading(false);
      } catch (e) {
        // AbortError means a NEWER request superseded this one and is still in
        // flight. Clearing the loading flag here would hide the spinner while
        // that request is running, so the aborted branch must touch nothing.
        if (e instanceof Error && e.name === 'AbortError') {
          return;
        }
        setHasError(true);
        setResults([]);
        setIsOpen(true);
        setIsLoading(false);
      }
    },
    [searchUrl],
  );

  // Debounce: clear the timer on every keystroke, fire after DEBOUNCE_MS of
  // silence. Reduced-motion users get an instant fetch (no animation lag to
  // mask, fewer visual state changes).
  useEffect(() => {
    const delay = getPrefersReducedMotion() ? 0 : DEBOUNCE_MS;

    if (debounceRef.current !== null) {
      clearTimeout(debounceRef.current);
    }
    debounceRef.current = setTimeout(() => {
      void fetch_(query);
    }, delay);

    return () => {
      if (debounceRef.current !== null) {
        clearTimeout(debounceRef.current);
      }
    };
  }, [query, fetch_]);

  // Abort any in-flight request on unmount.
  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    [],
  );

  const commit = useCallback(
    (result: SearchResult) => {
      onSelect({
        id: result.id,
        name: result.name,
        point: { lng: result.lng, lat: result.lat },
      });
      setQuery(result.name);
      setIsOpen(false);
      setResults([]);
      setActiveIndex(-1);
    },
    [onSelect],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (!isOpen || results.length === 0) {
        if (e.key === 'Escape') {
          setIsOpen(false);
        }
        return;
      }

      switch (e.key) {
        case 'ArrowDown': {
          e.preventDefault();
          setActiveIndex((i) => Math.min(i + 1, results.length - 1));
          break;
        }
        case 'ArrowUp': {
          e.preventDefault();
          setActiveIndex((i) => Math.max(i - 1, -1));
          break;
        }
        case 'Enter': {
          e.preventDefault();
          if (activeIndex >= 0) {
            const r = results[activeIndex];
            if (r) commit(r);
          } else if (results.length === 1 && results[0]) {
            // Single result - treat Enter as selection without explicit focus.
            commit(results[0]);
          }
          break;
        }
        case 'Escape': {
          e.preventDefault();
          setIsOpen(false);
          setActiveIndex(-1);
          inputRef.current?.focus();
          break;
        }
        default:
          break;
      }
    },
    [isOpen, results, activeIndex, commit],
  );

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setQuery(e.target.value);
    // If the user clears the field, close the list immediately.
    if (e.target.value.trim().length < MIN_LEN) {
      setIsOpen(false);
      setResults([]);
      setHasError(false);
    }
  };

  // Close the dropdown when focus leaves the entire widget.
  const handleBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    // relatedTarget is the element receiving focus. If it is inside our
    // container, do not close.
    if (e.currentTarget.contains(e.relatedTarget)) {
      return;
    }
    setIsOpen(false);
    setActiveIndex(-1);
  };

  const activeResultId = activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined;

  return (
    // No ARIA role on the container: per WAI-ARIA 1.2 the combobox role and its
    // state belong on the focusable input, otherwise screen readers treat the
    // input as an unrelated text field and never announce expansion or the
    // active option.
    <div className="search-root" onBlur={handleBlur}>
      <div className="search-input-wrap">
        <label htmlFor={inputId} className="search-label search-label--sr-only">
          {placeholder}
        </label>
        <input
          ref={inputRef}
          id={inputId}
          type="search"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          className="search-input"
          placeholder={placeholder}
          value={query}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-autocomplete="list"
          // aria-controls is the ARIA 1.2 mechanism; aria-owns was the 1.1
          // pattern and would conflict here.
          aria-controls={listboxId}
          aria-activedescendant={activeResultId}
          aria-busy={isLoading}
        />
        {isLoading && <span className="search-spinner" aria-hidden="true" />}
      </div>

      {isOpen && (
        <ul
          ref={listRef}
          id={listboxId}
          role="listbox"
          className="search-listbox"
          aria-label={placeholder}
        >
          {hasError && (
            <li
              className="search-message search-message--error"
              role="option"
              aria-selected="false"
            >
              Ошибка поиска. Попробуйте ещё раз.
            </li>
          )}

          {!hasError && results.length === 0 && (
            <li className="search-message" role="option" aria-selected="false">
              Ничего не найдено
            </li>
          )}

          {!hasError &&
            results.map((result, i) => (
              <li
                key={result.id}
                id={`${listboxId}-opt-${i}`}
                role="option"
                aria-selected={i === activeIndex}
                className={['search-option', i === activeIndex ? 'search-option--active' : '']
                  .filter(Boolean)
                  .join(' ')}
                // onMouseDown instead of onClick: the input's onBlur fires before
                // onClick, closing the list and swallowing the click. mouseDown fires
                // before blur so the item is committed while the list is still visible.
                onMouseDown={(e) => {
                  e.preventDefault(); // prevent input blur
                  commit(result);
                }}
              >
                <span className="search-option__name">{result.name}</span>
                {result.kind && <span className="search-option__kind">{result.kind}</span>}
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
