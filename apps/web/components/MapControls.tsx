'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BASEMAPS, isBasemapOfflineCapable, type BasemapId } from '@bigsochi/domain';
import { MOTION } from '@bigsochi/ui';
import { BasemapIcon } from './BasemapIcon';

type TileStatus =
  | { kind: 'unknown' }
  | { kind: 'absent' }
  | { kind: 'downloading'; received: number; total: number }
  | { kind: 'ready'; bytes: number }
  | { kind: 'error'; message: string };

const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(1).replace('.', ',');

export type MapControlsProps = {
  readonly basemap: BasemapId;
  readonly onBasemapChange: (id: BasemapId) => void;
  readonly tilesUrl: string;
  readonly online: boolean;
  readonly children?: ReactNode;
};

export function MapControls({
  basemap,
  onBasemapChange,
  tilesUrl,
  online,
  children,
}: MapControlsProps) {
  const [status, setStatus] = useState<TileStatus>({ kind: 'unknown' });

  useEffect(() => {
    if (!online && !isBasemapOfflineCapable(basemap)) onBasemapChange('schematic');
  }, [online, basemap, onBasemapChange]);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) {
      setStatus({ kind: 'absent' });
      return;
    }
    const onMessage = (e: MessageEvent) => {
      const data = e.data as { type?: string; [k: string]: unknown };
      if (data?.type === 'tiles:status') {
        setStatus(data.cached ? { kind: 'ready', bytes: Number(data.bytes) } : { kind: 'absent' });
      } else if (data?.type === 'tiles:progress') {
        setStatus({
          kind: 'downloading',
          received: Number(data.received),
          total: Number(data.total),
        });
      } else if (data?.type === 'tiles:ready') {
        setStatus({ kind: 'ready', bytes: Number(data.bytes) });
      } else if (data?.type === 'tiles:error') {
        setStatus({ kind: 'error', message: String(data.message) });
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    const check = () =>
      navigator.serviceWorker.controller?.postMessage({ type: 'tiles:status', url: tilesUrl });
    navigator.serviceWorker.addEventListener('controllerchange', check);
    check();
    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', check);
      navigator.serviceWorker.removeEventListener('message', onMessage);
    };
  }, [tilesUrl]);

  const download = useCallback(async () => {
    if (!('serviceWorker' in navigator)) {
      return;
    }
    setStatus({ kind: 'downloading', received: 0, total: 0 });
    const reg = await navigator.serviceWorker.ready;
    // Include lazy chunks mounted after SSR, especially the WebGL renderer.
    const assets = performance
      .getEntriesByType('resource')
      .map((entry) => new URL(entry.name))
      .filter(
        (url) =>
          url.origin === location.origin &&
          url.pathname.startsWith('/_next/static/') &&
          url.pathname.endsWith('.js'),
      )
      .map((url) => url.pathname);
    reg.active?.postMessage({ type: 'tiles:download', url: tilesUrl, assets });
  }, [tilesUrl]);

  const clear = useCallback(async () => {
    const reg = await navigator.serviceWorker.ready;
    reg.active?.postMessage({ type: 'tiles:clear' });
  }, []);

  const pct =
    status.kind === 'downloading' && status.total > 0
      ? Math.round((status.received / status.total) * 100)
      : 0;

  return (
    <div className="mapctl">
      <div className="mapctl__layers" role="radiogroup" aria-label="Слой карты">
        {BASEMAPS.map((b) => {
          const disabled = !online && !b.offlineCapable;
          return (
            <button
              key={b.id}
              type="button"
              role="radio"
              aria-checked={basemap === b.id}
              disabled={disabled}
              title={disabled ? 'Недоступно офлайн' : b.hint}
              className={`layerbtn${basemap === b.id ? ' layerbtn--active' : ''}`}
              onClick={() => onBasemapChange(b.id)}
            >
              {basemap === b.id && (
                <motion.span
                  layoutId="layer-pill"
                  className="layerbtn__pill"
                  transition={MOTION.spring.micro}
                />
              )}
              <span className="layerbtn__label">
                <BasemapIcon id={b.id} />
                <span>{b.label}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="mapctl__offline">
        <AnimatePresence mode="wait" initial={false}>
          {status.kind === 'downloading' ? (
            <motion.div
              key="dl"
              className="offline offline--busy"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <span className="offline__bar" aria-hidden="true">
                <motion.span
                  className="offline__fill"
                  style={{ width: '100%', transformOrigin: 'left' }}
                  animate={{ scaleX: pct / 100 }}
                  transition={{ duration: 0.2 }}
                />
              </span>
              <span className="offline__text">Скачиваем {pct}%</span>
            </motion.div>
          ) : status.kind === 'ready' ? (
            <motion.div
              key="ready"
              className="offline offline--ready"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              <span className="offline__dot" aria-hidden="true" />
              <span className="offline__text" role="status">
                {online ? 'Офлайн-карта' : 'Без сети ·'} {mb(status.bytes)}&nbsp;МБ
              </span>
              <button type="button" className="offline__clear" onClick={clear}>
                Удалить
              </button>
            </motion.div>
          ) : status.kind === 'error' ? (
            <motion.button
              key="err"
              type="button"
              className="offline offline--error"
              onClick={download}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              Не скачалось - повторить
            </motion.button>
          ) : (
            <motion.button
              key="idle"
              type="button"
              className="offline offline--idle"
              aria-label="Скачать карту офлайн"
              title="Скачать схему Сочи и обзор 400 км для работы без сети"
              onClick={download}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              whileHover={{ y: -1 }}
              transition={MOTION.spring.micro}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />
              </svg>
              <span>Скачать карту офлайн</span>
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {!online && status.kind !== 'ready' && (
          <motion.p
            className="mapctl__offline-note"
            role="status"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            Нет сети. Доступна только схема.
          </motion.p>
        )}
      </AnimatePresence>
      {children}
    </div>
  );
}
