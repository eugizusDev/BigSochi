'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

type Entry = {
  cover: string;
  slug: string;
  title: string;
  excerpt: string;
  date: string;
  displayDate: string;
  minutes: number;
  section: string;
  terms: string;
  stops: number;
};

const topics = [
  ['Побережье', 'Пляжи', 'Побережье'],
  ['Горы и лес', 'Курорты', 'Природа', 'Треккинг', 'Зимний отдых'],
  ['Город', 'Город', 'Достопримечательности', 'Гастрономия'],
  ['Маршруты', 'Маршруты', 'Экскурсии'],
  ['С воздуха', 'С воздуха'],
  ['Советы', 'Семейный отдых', 'Бюджетный отдых'],
] as const;
const key = 'bigsochi:reading-list:1';
const normalize = (text: string) => text.toLowerCase().replaceAll('ё', 'е');

export function FieldJournal({ entries }: { entries: Entry[] }) {
  const [bookmarks, setBookmarks] = useState<string[]>([]);
  const [topic, setTopic] = useState('Все');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
      if (Array.isArray(saved)) setBookmarks(entries.filter(e => saved.includes(e.slug)).map(e => e.slug));
    } catch { setNotice('Закладки доступны до закрытия страницы.'); }
    const query = new URLSearchParams(location.search);
    setSearch(query.get('q')?.slice(0, 100) ?? '');
    const category = query.get('topic');
    if (category && (category === 'Закладки' || topics.some(t => t[0] === category))) setTopic(category);
  }, [entries]);

  function filter(value: string, category: string) {
    setTopic(category);
    setSearch(value);
    const url = new URL(location.href);
    if (value) url.searchParams.set('q', value); else url.searchParams.delete('q');
    if (category !== 'Все') url.searchParams.set('topic', category); else url.searchParams.delete('topic');
    history.replaceState(history.state, '', url);
  }
  function save(slug: string) {
    const next = bookmarks.includes(slug) ? bookmarks.filter(s => s !== slug) : [...bookmarks, slug];
    setBookmarks(next);
    try { localStorage.setItem(key, JSON.stringify(next)); }
    catch { setNotice('Сохранить закладки в этом браузере не удалось.'); }
  }
  const group: readonly string[] | undefined = topics.find(t => t[0] === topic);
  const words = normalize(search).trim().split(/\s+/);
  const results = entries.filter(e => {
    if (topic === 'Закладки' && !bookmarks.includes(e.slug)) return false;
    if (group && !group.includes(e.section)) return false;
    const haystack = normalize([e.title, e.excerpt, e.section, e.terms].join(' '));
    return words.every(w => haystack.includes(w));
  });
  return (
    <>
      <div className="journal-tools" id="journal-contents" tabIndex={-1}>
        <label className="journal-search">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
          </svg>
          <input type="search" aria-label="Поиск по статьям" maxLength={100} value={search}
            placeholder="Найти место или тему" onChange={e => filter(e.target.value, topic)} />
        </label>
        <div role="group" aria-label="Темы журнала">
          {['Все', ...topics.map(t => t[0]), 'Закладки'].map(name =>
            <button type="button" key={name} onClick={() => filter(search, name)} aria-pressed={topic === name}>
              {name}{name === 'Закладки' ? ` · ${bookmarks.length}` : ''}
            </button>)}
        </div>
      </div>
      <p className="journal-count" role="status">Найдено: {results.length} из {entries.length} {notice}</p>
      {results.length === 0 && (
        <div className="journal-clear">
          <p>{topic === 'Закладки' && !bookmarks.length
            ? 'Нажмите на значок закладки на обложке, чтобы сохранить статью в этом браузере.'
            : 'По этому запросу ничего не нашлось. Попробуйте название района или достопримечательности.'}</p>
          <button type="button" onClick={() => filter('', 'Все')}>Показать все статьи</button>
        </div>
      )}
      <ul className="blog-index__list" role="list">
        {results.map(entry => (
          <li key={entry.slug} className="blog-card">
            <Link href={`/blog/${entry.slug}`} prefetch={false} className="blog-card__link">
              <div className="journal-art">
                <img src={entry.cover} alt="" width="540" height="360" loading="lazy" decoding="async" />
                <span>{entry.section}</span>
              </div>
              <article>
                <header className="blog-card__meta">
                  <time dateTime={entry.date} className="blog-card__date">{entry.displayDate}</time>
                  <span className="blog-card__reading">{entry.minutes} мин</span>
                </header>
                <h2 className="blog-card__title">{entry.title}</h2>
                <p className="blog-card__excerpt">{entry.excerpt}</p>
                <span className="blog-card__cta">{entry.stops >= 2 ? `Читать · на карте: ${entry.stops}` : 'Читать'} &rarr;</span>
              </article>
            </Link>
            <button className="journal-save" type="button" onClick={() => save(entry.slug)}
              aria-pressed={bookmarks.includes(entry.slug)} aria-label={`В закладки: ${entry.title}`}>
              <svg width="20" height="22" viewBox="0 0 20 24" fill={bookmarks.includes(entry.slug) ? 'currentColor' : 'none'} aria-hidden="true">
                <path d="M3 3H17V21L10 16L3 21Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="2" />
              </svg>
            </button>
          </li>
        ))}
      </ul>
      <p className="journal-count"><a href="/features#credits-title">Авторы обложек и лицензии</a></p>
    </>
  );
}
