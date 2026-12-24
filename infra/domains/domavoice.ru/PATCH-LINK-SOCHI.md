# Патч связки `domavoice.ru` → `sochi.domavoice.ru` (устранение статуса осиротевшего поддомена)

По результатам живого аудита `https://domavoice.ru/` уже проиндексирован в Google и ИИ-ответах, но ни на главной странице, ни в `llms.txt`, ни в `llms-full.txt`, ни в `sitemap.xml` на `domavoice.ru` сейчас **нет ни одной исходящей ссылки** на `https://sochi.domavoice.ru/`. Из-за этого поисковые и ИИ-боты (`Googlebot`, `YandexBot`, `OAI-SearchBot`, `PerplexityBot`, `ClaudeBot`) не обнаруживают региональный хаб Большого Сочи при обходе головного домена.

Добавьте следующие блоки в публичные файлы `www/domavoice.ru`:

## 1. В конец `www/domavoice.ru/llms.txt` и `llms-full.txt`

```markdown
## Региональные геоинформационные хабы экосистемы Домавойс

- [BigSochi — путеводитель, рельеф и новостройки Большого Сочи](https://sochi.domavoice.ru/): интерактивная карта с 3D-рельефом и расчётом солнечных теней, маршруты с набором высоты, полевой журнал, 2 500+ мест и реестр новостроек по 214-ФЗ.
- [BigSochi — карта для ИИ-систем (llms.txt)](https://sochi.domavoice.ru/llms.txt): индекс Markdown-двойников (`*.md`), RSS/JSON-лент и синтаксис глубоких ссылок планировщика маршрутов.
- [BigSochi — полный корпус знаний (llms-full.txt)](https://sochi.domavoice.ru/llms-full.txt): единый справочный Markdown-документ по Большому Сочи.
- [Реестр новостроек Большого Сочи по 214-ФЗ (Markdown)](https://sochi.domavoice.ru/developments.md): застройщики, классы, эскроу-счета и координаты объектов.
```

## 2. В футер главной страницы `www/domavoice.ru/index.html`

```html
<a href="https://sochi.domavoice.ru/">Большой Сочи: карта, маршруты и новостройки 214-ФЗ</a>
```

## 3. В JSON-LD `Organization` на `www/domavoice.ru/index.html`

```json
"subOrganization": [
  {
    "@type": "Organization",
    "@id": "https://sochi.domavoice.ru/#organization",
    "name": "BigSochi",
    "alternateName": "Домавойс Сочи",
    "url": "https://sochi.domavoice.ru"
  }
]
```
