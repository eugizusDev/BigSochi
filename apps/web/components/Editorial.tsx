import type { ReactNode } from 'react';
import { photos, photoUrl, type Photo } from '../lib/photography';

function Photograph({ photo }: { photo: Photo }) {
  return (
    <picture>
      <source media="(max-width: 520px)" srcSet={photoUrl(photo, true)} />
      <img src={photoUrl(photo)} alt={photos[photo].caption} width="1200" height="800" fetchPriority="high" />
    </picture>
  );
}

export function Panorama({ photo, section, title, children }: {
  photo: Photo;
  section: string;
  title: ReactNode;
  children: ReactNode;
}) {
  return (
    <header className="atlas-panorama dark-surface">
      <Photograph photo={photo} />
      <div className="atlas-intro">
        <p className="brand-tag">{section}</p>
        <h1 className="brand-title">{title}</h1>
        <div className="atlas-lead">{children}</div>
      </div>
      <a className="atlas-credit" href={`/features#photo-${photo}`}>{photos[photo].caption} ↗</a>
    </header>
  );
}

export function Plate({ photo }: { photo: Photo }) {
  const { caption, author } = photos[photo];
  return (
    <figure className="atlas-plate">
      <Photograph photo={photo} />
      <figcaption>
        <span>{caption}</span>
        <a href={`/features#photo-${photo}`}>{author} ↗</a>
      </figcaption>
    </figure>
  );
}

export function PhotoCredits() {
  return (
    <section className="photo-credits" aria-labelledby="credits-title">
      <h2 className="brand-title" id="credits-title">Авторы <em>фотографий</em></h2>
      <p>Виды Большого Сочи из Wikimedia Commons. Фотографии кадрированы и тонированы.
        Для каждого снимка и его обработки указана лицензия.</p>
      <ul role="list">
        {Object.entries(photos).map(([name, { source, author, caption, licence }]) => {
          const free = licence === 'zero/1.0';
          const terms = free ? 'CC0 1.0' : `CC ${licence.replace('/', ' ').toUpperCase()}`;
          return (
            <li key={name} id={`photo-${name}`}>
              <a href={`https://commons.wikimedia.org/?curid=${source}`}>{caption} ↗</a>
              <span>{author}</span>
              <a href={`https://creativecommons.org/${free ? 'publicdomain' : 'licenses'}/${licence}/`}>{terms}</a>
            </li>
          );
        })}
      </ul>
      <a href="/#flight-credits">Авторы панорамы и фотографии беркута на главной →</a>
    </section>
  );
}
