# 04 — Google Labs Flow: пайплайн и библиотека промптов

> Инструмент: https://labs.google/fx/tools/flow (Veo + Imagen).
> Живая верификация интерфейса на дату написания была недоступна,
> поэтому факты о механике помечены калибровкой:
> [знаю точно] — стабильное знание; [считаю вероятным] — проверить
> в интерфейсе перед батчем. Промпты — на английском (качество
> генерации), всё остальное — рабочий русский.

## 1. Механика инструмента

- Flow — это видео-инструмент на базе Veo; стилевые кадры/статика
  генерируются Imagen (ImageFX — соседний инструмент той же Labs-линейки)
  [знаю точно].
- **Ingredients**: референс-изображения (объект/персонаж/сцена),
  которые Flow удерживает консистентными между генерациями — главный
  механизм стилевой согласованности серий [знаю точно].
- **Frames to Video**: анимация от статичного кадра (image-to-video),
  вариант с первым/последним кадром — основной способ получить
  match-cut клип под заданный финальный ракурс [знаю точно].
- **Scenebuilder**: продление/склейка шотов в секвенцию [знаю точно].
- Пресеты движения камеры (dolly/orbit/pan) доступны как параметры
  шота [считаю вероятным — набор пресетов меняется от версии].
- Клипы Veo: ~8 секунд на шот, 16:9 как базовый формат; вертикальные
  9:16 появились в поздних версиях Veo 3.x [считаю вероятным].
- Квоты: кредитная модель по подписке Google AI Pro / Ultra, режимы
  Fast (дешевле) и Quality [считаю вероятным — цифры проверять в UI].

### ВАЖНАЯ ПОПРАВКА к ранним черновикам

Флаги `--ar 16:9` — синтаксис **Midjourney**. В Flow/ImageFX они
НЕ работают и попадут в текст промпта как мусор. Соотношение сторон
задаётся **настройкой интерфейса** [знаю точно]. Все промпты ниже —
без `--ar`; целевой формат указан отдельной строкой «AR:».

## 2. Архитектура промпта

Каждый промпт собирается из пяти блоков — это даёт управляемость
и единый стиль серии:

```
[STYLE DNA] + [SUBJECT] + [COMPOSITION/CAMERA] + [LIGHT/WEATHER] + [NEGATIVE]
```

### 2.1 Style DNA (единый блок, вставляется ДОСЛОВНО в каждый промпт)

```
Ultra-detailed eco-tourism and architectural photography, muted natural
tones, emerald greens and deep azure sea accents, slate shadows, soft
subtropical light, high dynamic range, cinematic depth of field,
no oversaturation, no acid colors, photorealistic.
```

Палитра блока = токены `01` (emerald / azure / slate) — это визуальный
мост между генерациями и картой (см. `06`, п. 4).

### 2.2 Negative-блок (единый)

```
Avoid: distorted human figures, extra limbs, warped architecture,
melting water, oversaturated HDR look, watermark, text, logo.
```

## 3. Библиотека промптов по кластерам

Формат носителя выбирается по паттерну раскладки (`05`):
16:9 — desktop split/hero; 4:5 — мобильные карточки; 21:9 —
scrollytelling-баннеры; 1:1 — медальоны (кроп из 4:5).

### A. Побережье и набережные (Сириус, Центр, Ривьера)

AR: 16:9 (hero), 21:9 (scrollytelling)

```
[STYLE DNA] A sleek minimalist pedestrian promenade along the Black Sea
coast at golden hour, modern wooden benches, subtle amber lighting,
subtropical palms framing the composition, calm azure sea with soft
reflections, a few distant silhouettes, shot on 35mm lens, eye level.
[NEGATIVE]
```

### B. Каньоны и реликтовые леса (Псахо, Агура, Тисо-самшитовая роща)

AR: 4:5 (карточки), 16:9

```
[STYLE DNA] An ethereal hiking trail through a limestone canyon in a
subtropical national park, lush emerald moss on rocks, crystal clear
turquoise river, soft sun rays filtering through dense boxwood canopy,
morning mist, low camera angle looking up the trail, serene atmosphere.
[NEGATIVE]
```

### C. Альпика и снежные пики (Красная Поляна, Роза Пик)

AR: 21:9 (панорамы), 16:9

```
[STYLE DNA] Majestic snow-covered Caucasus ridgeline under deep blue
morning sky, crisp air clarity, sharp rock faces with wind-blown snow,
a minimal wooden observation deck with glass railing in the foreground,
luxury alpine aesthetic, wide panoramic composition.
[NEGATIVE]
```

### D. Чайные плантации и предгорья (Мацеста, Солохаул)

AR: 16:9, 4:5

```
[STYLE DNA] Terraced tea plantations on rolling foothills above the sea,
geometric rows of deep green tea bushes, soft haze over distant
mountains, late afternoon warm side light, a narrow footpath between
rows leading to the horizon.
[NEGATIVE]
```

### E. Hidden Gems и глэмпинги

AR: 16:9

```
[STYLE DNA] A scandinavian minimalist eco-cabin nestled on a misty
mountain slope, warm interior glow through panoramic glass, surrounded
by autumn forest and distant peaks, pastel sunset sky, architectural
digest style, quiet solitude mood.
[NEGATIVE]
```

### F. Ambient-лупы (Veo, для hero и сплэшей)

Правила: движение ТОНКОЕ (дымка, вода, свет) — камера статична или
едва заметный push-in; длительность ~8 с; звук не используется.

```
[STYLE DNA] Static camera, subtle cinemagraph-style motion only:
morning mist slowly drifting through a mountain canyon, gentle water
flow over rocks, soft light shimmer on leaves, everything else still,
seamless loop, 8 seconds.
[NEGATIVE]
```

Для бесшовности запрашивать «seamless loop» + подбирать дубль, где
первый/последний кадры близки; при необходимости — реверс-склейка
на монтаже [считаю вероятным, что идеальный луп потребует монтажа].

### G. Match-cut аэросъёмка (интро флагманских маршрутов, `05` паттерн 4)

```
[STYLE DNA] Aerial drone shot slowly descending toward a mountain
trailhead, final frame looking down at ~60 degrees pitch over the
starting point, smooth constant motion, no camera shake, 8 seconds,
ending composition held steady for the last second.
[NEGATIVE]
```

Финальный ракурс обязан совпасть с позой живой камеры (pitch ~60,
heading согласован) — снимать через Frames-to-Video с заданным
последним кадром, кадр рендерить из реальной карты (скриншот сцены
MapLibre) как референс [знаю точно, что подача последнего кадра —
рабочий способ навести Veo на нужную финальную позу].

## 4. Регламент серийной генерации

1. **Один кластер — одна сессия.** Style DNA вставляется дословно;
   лучшие кадры кластера загружаются как Ingredients для следующих
   генераций того же кластера (консистентность серии).
2. 3-4 кандидата на каждый ассет -> отбор по чек-листу `06` п. 5.
3. Именование и форматы при экспорте — по `06` п. 3 (AVIF/WebP,
   WebM/MP4 для лупов, обязательные width/height).
4. Соответствие место<->генерация фиксируется ТОЛЬКО через
   `poi_media` c `kind: gen_*` — политика mood vs fact (`06`, п. 1):
   генерация не подменяет реальное фото конкретного места.
5. Для карточек с hotspot'ами (`05`, паттерн 2) сразу после отбора
   кадра разметить точки `{xPct, yPct} -> LngLat`.
