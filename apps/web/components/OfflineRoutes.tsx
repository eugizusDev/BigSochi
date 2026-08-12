'use client';

import { useCallback, useEffect, useState, type KeyboardEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { ComputedRoute, TravelMode, Waypoint } from '@bigsochi/domain';
import { MOTION } from '@bigsochi/ui';
import { useOfflineRoutes } from '../lib/useOfflineRoutes';
import type { SavedRoutePack } from '../lib/offlineRoutes';

export type OfflineRoutesProps = {
  readonly currentMode: TravelMode;
  readonly currentWaypoints: readonly Waypoint[];
  readonly currentRoute: ComputedRoute | null;
  // Loading a saved pack replaces the plan in the parent - the parent decides
  // what to clear (scrub, isochrone) around it.
  readonly onLoad: (pack: { readonly waypoints: readonly Waypoint[]; readonly mode: TravelMode }) => void;
};

const MODE_LABEL: Readonly<Record<TravelMode, string>> = {
  foot: 'Пешком',
  bike: 'Вело',
  car: 'Авто',
};

// Default pack name: "A → B" from the first and last waypoint labels, falling
// back to badge letters (A, B, C ...) when a stop has no label. Two locals so
// TS narrows past noUncheckedIndexedAccess without runtime overhead.
function defaultPackName(waypoints: readonly Waypoint[]): string {
  const first = waypoints[0];
  if (!first) return 'Маршрут';
  const badge = (i: number) => String.fromCharCode(65 + Math.min(i, 25));
  const firstLabel = first.label ?? badge(0);
  if (waypoints.length === 1) return firstLabel;
  const last = waypoints[waypoints.length - 1];
  const lastLabel = last?.label ?? badge(waypoints.length - 1);
  return `${firstLabel} → ${lastLabel}`;
}

function formatKm(m: number): string {
  return `${(m / 1000).toFixed(1)} км`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

// Controlled inline editor. `defaultValue` on an uncontrolled input is
// captured once at mount - after a rename commit, the DOM keeps the
// user-typed text and diverges from state. Controlled + sync-from-prop on
// change is the only way the input reliably reflects the canonical name.
type EditableNameProps = {
  readonly value: string;
  readonly onCommit: (next: string) => void;
  readonly label: string;
};

function EditableName({ value, onCommit, label }: EditableNameProps) {
  const [draft, setDraft] = useState(value);

  // Sync external updates (e.g. after rename resolves) into the draft, but
  // only when the input is not currently focused — otherwise a slow rename
  // would clobber the user's next keystroke.
  useEffect(() => {
    if (document.activeElement && (document.activeElement as HTMLElement).dataset.offlineName === label) return;
    setDraft(value);
  }, [value, label]);

  const commit = useCallback(() => {
    const trimmed = draft.trim();
    if (trimmed.length === 0 || trimmed === value) {
      // Empty or unchanged: snap back to canonical value so the input never
      // shows something the store does not know about.
      setDraft(value);
      return;
    }
    onCommit(trimmed);
  }, [draft, value, onCommit]);

  const onKey = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.currentTarget.blur();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setDraft(value);
        e.currentTarget.blur();
      }
    },
    [value],
  );

  return (
    <input
      className="offline-routes__name"
      value={draft}
      data-offline-name={label}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={onKey}
      aria-label={`Название: ${value}`}
      spellCheck={false}
    />
  );
}

export function OfflineRoutes({
  currentMode,
  currentWaypoints,
  currentRoute,
  onLoad,
}: OfflineRoutesProps) {
  const { items, isReady, error, save, remove, rename, downloadJson, clearError } = useOfflineRoutes();
  const [saveError, setSaveError] = useState<string | null>(null);
  const canSave = currentRoute !== null && currentWaypoints.length >= 2;

  const handleSave = useCallback(async () => {
    if (!canSave || !currentRoute) return;
    const pack: SavedRoutePack = {
      id: crypto.randomUUID(),
      name: defaultPackName(currentWaypoints),
      createdAt: new Date().toISOString(),
      mode: currentMode,
      waypoints: currentWaypoints,
      computed: currentRoute,
    };
    setSaveError(null);
    try {
      await save(pack);
    } catch (e: unknown) {
      // Surface to the user - a "save your route for the field" affordance
      // that fails silently is worse than one that crashes. Common causes:
      // full disk (QuotaExceededError), private-mode with no storage, or
      // browser-blocked IndexedDB.
      setSaveError(e instanceof Error ? e.message : 'unknown');
    }
  }, [canSave, currentMode, currentRoute, currentWaypoints, save]);

  const displayError = saveError ?? error;

  return (
    <section className="offline-routes" aria-label="Сохранённые маршруты">
      <div className="offline-routes__head">
        <span className="offline-routes__title">Офлайн-маршруты</span>
        <button
          type="button"
          className="offline-routes__save"
          onClick={handleSave}
          disabled={!canSave}
          aria-label="Сохранить текущий маршрут офлайн"
          title={canSave ? 'Сохранить в браузере для офлайн-доступа' : 'Постройте маршрут, чтобы сохранить'}
        >
          {'↓ Сохранить'}
        </button>
      </div>

      {!isReady && !displayError && (
        <p className="offline-routes__empty">Загружаем…</p>
      )}

      {displayError && (
        <p className="offline-routes__empty" role="alert">
          Не удалось сохранить: {displayError}. Проверьте свободное место или отключите приватный режим.
          <button
            type="button"
            className="offline-routes__action"
            style={{ marginLeft: '0.4rem', minHeight: 24 }}
            onClick={() => {
              setSaveError(null);
              clearError();
            }}
          >
            Скрыть
          </button>
        </p>
      )}

      {isReady && items.length === 0 && !displayError && (
        <p className="offline-routes__empty">
          Сохранённые маршруты появятся здесь. Работают без интернета — открывайте прямо в поле.
        </p>
      )}

      <ul className="offline-routes__list">
        <AnimatePresence initial={false}>
          {items.map((pack) => (
            <motion.li
              key={pack.id}
              className="offline-routes__item"
              layout
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: 12 }}
              transition={MOTION.spring.micro}
            >
              <EditableName
                value={pack.name}
                label={pack.id}
                onCommit={(next) => void rename(pack.id, next)}
              />
              <div className="offline-routes__actions">
                <button
                  type="button"
                  className="offline-routes__action"
                  onClick={() => onLoad({ waypoints: pack.waypoints, mode: pack.mode })}
                  aria-label={`Открыть маршрут ${pack.name}`}
                  title="Открыть маршрут"
                >
                  {'↷'}
                </button>
                <button
                  type="button"
                  className="offline-routes__action"
                  onClick={() => downloadJson(pack.id)}
                  aria-label={`Скачать ${pack.name} как JSON`}
                  title="Скачать JSON"
                >
                  {'⤓'}
                </button>
                <button
                  type="button"
                  className="offline-routes__action offline-routes__action--danger"
                  onClick={() => void remove(pack.id)}
                  aria-label={`Удалить ${pack.name}`}
                  title="Удалить"
                >
                  {'×'}
                </button>
              </div>
              <div className="offline-routes__meta">
                {MODE_LABEL[pack.mode]} · {formatKm(pack.computed.distanceM)} · {formatDate(pack.createdAt)}
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </section>
  );
}
