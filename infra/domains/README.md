# Многодоменная архитектура DomaVoice (SEO · GEO · AEO · Agentic Web)

Этот каталог содержит эталонные конфигурационные пакеты и манифесты для четырёх доменов экосистемы **DomaVoice**, связанных единым графом сущностей Schema.org (`@id`) и машиночитаемыми картами `llms.txt`.

## Матрица ролей доменов

| Домен | Роль в экосистеме | Политика индексации | Машиночитаемые поверхности | Schema.org `@id` |
|---|---|---|---|---|
| `https://domavoice.ru` | Головной портал бренда DomaVoice | `index, follow` | `/llms.txt`, `/sitemap.xml`, JSON-LD `Organization` | `https://domavoice.ru/#organization` |
| `https://sochi.domavoice.ru` | **BigSochi** — региональный хаб Большого Сочи (этот репозиторий) | `index, follow` (HTML), `noindex, follow` (`*.md`, ленты) | `Accept: text/markdown`, `/*.md` двойники, `/llms.txt`, `/llms-full.txt`, `/feed.xml` (RSS 2.0), `/feed.json` (JSON Feed 1.1) | `https://sochi.domavoice.ru/#organization` |
| `https://pro.domavoice.ru` | **DomaVoice Pro** — B2B-портал для застройщиков, отелей и гидов | Публичная витрина: `index, follow`; `/cabinet/*`, `/auth/*`: `noindex, nofollow` | `/llms.txt`, JSON-LD `Organization`, кросс-ссылка на `/developments.md` | `https://pro.domavoice.ru/#portal` |
| `https://app.domavoice.ru` | **DomaVoice App** — клиентское приложение и персональный ИИ-ассистент | `Disallow: /` + `X-Robots-Tag: noindex, nofollow, noarchive` (152-ФЗ) | Открыт только `/llms.txt`, перенаправляющий агентов на публичные базы знаний `domavoice.ru` и `sochi.domavoice.ru` | `https://app.domavoice.ru/#application` |

## Развёртывание

- **На REG.RU (Apache/nginx + PHP 8.4)**:
  - Для `sochi.domavoice.ru` сборка `python infra/shared/build.py` автоматически экспортирует HTML, RSC, все `pages/*.md` двойники, `llms.txt`, `.well-known/llms.txt`, `llms-full.txt`, `feed.xml`, `feed.json`, `robots.txt` и `sitemap.xml`, а `infra/shared/public/index.php` выполняет контент-негоциацию `Accept: text/markdown` и отдаёт RFC 8288 заголовки `Link`.
  - Для `domavoice.ru`, `pro.domavoice.ru` и `app.domavoice.ru` готовые файлы `robots.txt`, `llms.txt`, `.htaccess` и эталонные JSON-LD блоки находятся в соответствующих подпапках `infra/domains/<domain>/`.
- **На VPS (Docker + Caddy v2)**:
  - См. `infra/domains/Caddyfile.multidomain.example` для маршрутизации всех четырёх доменов с единым wildcard-сертификатом `*.domavoice.ru`, изоляцией `X-Robots-Tag` на закрытых контурах и сохранением заголовка `Accept` для агентского чтения.
