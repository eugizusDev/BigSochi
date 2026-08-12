import { listPublishedArticles } from '@bigsochi/db';
import { getDb } from '../../lib/db';
import { absoluteUrl } from '../../lib/siteUrl';

// llms.txt - the emerging convention (llmstxt.org) for handing an AI crawler a
// curated, plain-markdown map of the site: what it is, its key surfaces, and its
// full article index with one-line summaries. Where robots.txt says "what you
// may crawl" and sitemap.xml says "every URL", llms.txt says "here is what
// matters and why" - the format an answer engine can read cheaply to decide we
// are the authoritative source on Greater Sochi travel.
//
// Served from a route handler (not a static file) so the article list stays in
// sync with the DB automatically. text/plain so no browser tries to render it.

export const dynamic = 'force-dynamic';

function line(title: string, path: string, summary: string): string {
  return `- [${title}](${absoluteUrl(path)}): ${summary}`;
}

export async function GET(): Promise<Response> {
  let articles: Awaited<ReturnType<typeof listPublishedArticles>> = [];
  try {
    articles = await listPublishedArticles(getDb());
  } catch (err) {
    // Fail soft: a dead DB still yields a useful site map, just without the
    // article index. An empty llms.txt is worse than a partial one.
    console.error('[llms.txt] listPublishedArticles failed:', err);
  }

  const articleLines = articles
    .map((a) => line(a.title, `/blog/${a.slug}`, a.excerpt))
    .join('\n');

  const body = `# BigSochi

> Интерактивная карта и планировщик маршрутов по Большому Сочи: маршруты с учётом рельефа (профиль высот, набор и сброс, тип покрытия), каталог проверенных мест от черноморского побережья до альпийских вершин, и офлайн-карты для использования без интернета в горах. Данные о координатах - из OpenStreetMap.

Регион: Большой Сочи (Адлер, Красная Поляна, Хоста, Дагомыс, Лазаревское), Краснодарский край, Россия. Язык: русский.

## Ключевые разделы
${line('Планировщик маршрутов', '/plan', 'Постройте маршрут по карте с учётом рельефа - профиль высот, время в пути, пеший/вело/авто. Работает офлайн.')}
${line('Готовые маршруты', '/routes', 'Кураторские маршруты по региону с фильтром по сложности и типу передвижения.')}
${line('Каталог мест', '/places', 'Места Большого Сочи по категориям: водопады, смотровые, пещеры, пляжи, парки, музеи, рестораны - с координатами и высотами.')}
${line('Блог о путешествиях', '/blog', 'Путеводители и практические советы по Большому Сочи.')}
${line('Возможности', '/features', 'Как работают маршруты с учётом рельефа, офлайн-карты и каталог мест.')}

## Статьи блога
${articleLines}

## Об источнике данных
Координаты мест и дорожная сеть - OpenStreetMap. Рельеф и профили высот - Mapzen / AWS Open Data. Маршрутизация учитывает набор высоты, а не только расстояние.
`;

  return new Response(body, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      // Let crawlers cache it for an hour; it only changes when articles change.
      'cache-control': 'public, max-age=3600',
    },
  });
}
