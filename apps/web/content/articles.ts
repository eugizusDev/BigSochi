// In-repo typed article store. Editorial articles are versioned content here,
// not in the DB. Programmatic pSEO pages (per-POI) will come from the DB later.
// The discriminated union keeps the renderer exhaustive: every new Section kind
// forces a compile-time reminder to handle it in the switch.

export type ParagraphSection = {
  readonly kind: 'paragraph';
  readonly text: string;
};

export type HeadingSection = {
  readonly kind: 'heading';
  readonly text: string;
};

export type ItineraryStop = {
  readonly time: string;
  readonly title: string;
  readonly text: string;
  // Catalogue slug, when the stop is a place we actually hold coordinates for.
  // Editorial prose must never carry a hardcoded lat/lng or elevation: the
  // renderer resolves this slug against the DB, so the numbers on the page are
  // the same ones the planner routes with. Omit it for stops that have no
  // single unambiguous catalogue entry - the stop still renders, it just does
  // not contribute a waypoint, and the reader is told why.
  readonly poiSlug?: string;
};

export type ItinerarySection = {
  readonly kind: 'itinerary';
  // Rendered as a real <h2>. An aria-label on the <section> is not a
  // substitute: the stop titles are <h3>, so without a heading above them the
  // document outline jumps h1 -> h3.
  readonly title: string;
  readonly stops: readonly ItineraryStop[];
};

export type ListSection = {
  readonly kind: 'list';
  readonly title: string;
  readonly items: readonly string[];
};

export type NoteSection = {
  readonly kind: 'note';
  readonly text: string;
};

export type Section =
  | ParagraphSection
  | HeadingSection
  | ItinerarySection
  | ListSection
  | NoteSection;

export type Article = {
  readonly slug: string;
  readonly title: string;
  readonly excerpt: string;
  // ISO 8601 date string - kept as string so the module stays pure (no Date
  // construction at import time, no timezone drift on the server).
  readonly publishedAt: string;
  readonly readingMinutes: number;
  readonly sections: readonly Section[];
};

export const articles: readonly Article[] = [
  {
    slug: 'odnodnevnyy-marshrut-po-sochi-na-mashine',
    title: 'Большой Сочи за один день: маршрут на машине',
    excerpt:
      'Шесть остановок от горной Красной Поляны до ночной набережной — интенсивный однодневный маршрут на автомобиле по самым контрастным точкам региона.',
    publishedAt: '2026-08-02',
    readingMinutes: 6,
    sections: [
      {
        kind: 'paragraph',
        text: 'Большой Сочи — это не один город, а целый регион протяжённостью более 100 километров: от субтропического побережья до альпийских лугов выше 2 000 метров. Этот маршрут собирает самые контрастные точки за один длинный день. Будьте готовы к раннему старту и позднему финишу — именно так удаётся поймать и горный рассвет, и ночное море.',
      },
      {
        kind: 'itinerary',
        title: 'Маршрут по часам',
        stops: [
          {
            time: '06:00',
            title: 'Красная Поляна',
            poiSlug: 'krasnaya-polyana',
            text:
              'Горный курорт в долине реки Мзымта. Ранний старт сюда оправдан: в первой половине дня горы открыты, облачность минимальна. Подъёмники начинают работу позже — в июне-августе, как правило, с 09:00 — поэтому само ущелье и набережная посёлка доступны уже с рассвета.',
          },
          {
            time: '12:00',
            title: 'Воронцовская пещера',
            poiSlug: 'vorontsovskie-peshchery',
            text:
              'Одна из крупнейших пещерных систем Западного Кавказа с оборудованным туристическим маршрутом. Внутри постоянная температура около +8 °C — после горного утра приятная прохлада. Время в пути от Красной Поляны около часа; точное расписание экскурсий стоит уточнить заранее, так как вход в пещеру только с гидом.',
          },
          {
            time: '15:00',
            title: 'Белые Скалы (обеденный шашлык)',
            text:
              'Светлый скальный массив — точка для длинного привала и обеда на природе, шашлык на углях под обрывами. Уточните подъезд заранее: под названием «Белые скалы» в регионе известно несколько мест, и время в пути между ними различается на часы.',
          },
          {
            time: '17:00',
            title: 'Гора Ахун',
            poiSlug: 'gora-akhun',
            text:
              'На вершине стоит смотровая башня 1936 года постройки. Отсюда открывается, пожалуй, лучший обзорный вид на весь черноморский берег Сочи — от Адлера до Туапсе. Дорога на вершину асфальтирована, подъём на машине занимает около 20 минут от трассы.',
          },
          {
            time: '19:00',
            title: 'Олимпийский парк',
            poiSlug: 'olimpiyskiy-park',
            text:
              'Комплекс, построенный к зимней Олимпиаде 2014 года, сейчас работает как общественное пространство. Вечернее время — оптимальное: жара спадает, парк подсвечен, фонтанное шоу у стадиона «Фишт» идёт по расписанию (уточняйте актуальный график). Удобная точка для перехода от дня к ночи.',
          },
          {
            time: '23:00',
            title: 'Ночное Сочи (морпорт и набережная)',
            text:
              'Морской вокзал Сочи — здание 1955 года постройки, один из архитектурных символов города. Ночная набережная живёт своей жизнью даже в будни: кафе, подсветка, шум прибоя. Это финальная точка маршрута — спокойный финал после насыщенного дня.',
          },
        ],
      },
      {
        kind: 'list',
        title: 'Дополнительные услуги',
        items: [
          'Мамаевские бани и массаж',
          'Вино в машине, красное или белое',
          'Рыбалка',
          'Походы в горы с палатками (палатки предоставляем в аренду)',
          'Катание на байках',
          'Шашлык с вискарём на берегу моря',
          'Экскурсия по черноморскому побережью',
        ],
      },
      {
        kind: 'note',
        text:
          'Это интенсивный однодневный план, а не жёсткое расписание. Пробки, погода и собственный темп скорректируют тайминг — закладывайте запас и не пытайтесь успеть всё любой ценой. Маршрут рассчитан на личный автомобиль; без машины отдельные точки практически недоступны за один день.',
      },
    ],
  },
];

// Lookup by slug - O(n) over a tiny array, no need for a Map.
export function getArticleBySlug(slug: string): Article | null {
  return articles.find((a) => a.slug === slug) ?? null;
}
