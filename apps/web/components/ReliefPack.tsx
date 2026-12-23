'use client';

import { DEM_URL, loadContours } from '@bigsochi/ui';
import { useOfflineArchive } from '../lib/useOfflineArchive';

const LABEL = 'Рельеф и горизонтали';
const SIZE_MB = 25;

/** The heights are twice the size of the base map, so they are a second choice. */
export function ReliefPack({ online }: { readonly online: boolean }) {
  const { status, download, clear } = useOfflineArchive('relief', DEM_URL, loadContours);
  if (status.kind === 'unknown' || (!online && status.kind !== 'ready')) return null;
  if (status.kind === 'downloading') {
    const share = status.total > 0 ? status.received / status.total : 0;
    return (
      <div className="offline offline--busy offline--relief">
        <span className="offline__bar" aria-hidden="true">
          <span className="offline__fill" style={{ width: `${share * 100}%` }} />
        </span>
        <span className="offline__text">Рельеф {Math.round(share * 100)}%</span>
      </div>
    );
  }
  if (status.kind === 'ready') {
    return (
      <div className="offline offline--ready offline--relief">
        <span className="offline__dot" aria-hidden="true" />
        <span className="offline__text" role="status">
          {LABEL}
        </span>
        <button
          type="button"
          className="offline__clear"
          aria-label="Удалить рельеф и горизонтали"
          onClick={clear}
        >
          Удалить
        </button>
      </div>
    );
  }
  const failed = status.kind === 'error';
  return (
    <button
      type="button"
      className={`offline offline--relief${failed ? ' offline--error' : ''}`}
      onClick={download}
    >
      {failed ? 'Рельеф не скачался - повторить' : `+ ${LABEL}, ${SIZE_MB} МБ`}
    </button>
  );
}
