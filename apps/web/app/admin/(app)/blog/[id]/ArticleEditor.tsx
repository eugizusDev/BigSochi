'use client';

import { useActionState, useState } from 'react';
import Link from 'next/link';
import type { ArticleRow } from '@bigsochi/db';
import type { Section, ItineraryStop } from '../../../../../content/articles';
import { ArticleSections } from '../../../../../components/blog/ArticleSections';
import { saveArticleAction, deleteArticleAction, type ArticleFormState } from '../actions';

const INITIAL: ArticleFormState = {};

// Seed section list from DB row. The DB stores sections as unknown (jsonb),
// cast here after the boundary. Malformed JSON is treated as empty rather than
// crashing the editor.
function seedSections(article: ArticleRow | null): Section[] {
  if (!article) return [];
  try {
    const raw = article.sections;
    if (Array.isArray(raw)) return raw as Section[];
  } catch {
    // fall through to empty
  }
  return [];
}

// --- Block editors -----------------------------------------------------------

type SectionEditorProps = {
  section: Section;
  index: number;
  total: number;
  onChange: (index: number, updated: Section) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onDelete: (index: number) => void;
};

function ParagraphEditor({
  section,
  index,
  total,
  onChange,
  onMove,
  onDelete,
}: SectionEditorProps) {
  if (section.kind !== 'paragraph' && section.kind !== 'heading' && section.kind !== 'note') {
    return null;
  }
  const label =
    section.kind === 'paragraph'
      ? 'Абзац'
      : section.kind === 'heading'
        ? 'Подзаголовок'
        : 'Заметка';

  return (
    <div className="admin-block">
      <div className="admin-block__head">
        <span className="admin-block__kind">{label}</span>
        <div className="admin-block__controls">
          <button
            type="button"
            className="admin-btn admin-btn--ghost"
            disabled={index === 0}
            onClick={() => onMove(index, -1)}
            aria-label="Переместить вверх"
          >
            ↑
          </button>
          <button
            type="button"
            className="admin-btn admin-btn--ghost"
            disabled={index === total - 1}
            onClick={() => onMove(index, 1)}
            aria-label="Переместить вниз"
          >
            ↓
          </button>
          <button
            type="button"
            className="admin-btn admin-btn--danger"
            onClick={() => onDelete(index)}
            aria-label="Удалить блок"
          >
            ✕
          </button>
        </div>
      </div>
      <div className="admin-field">
        <label htmlFor={`block-${index}-text`}>Текст</label>
        <textarea
          id={`block-${index}-text`}
          value={section.text}
          onChange={(e) => onChange(index, { ...section, text: e.target.value })}
        />
      </div>
    </div>
  );
}

function ListEditor({ section, index, total, onChange, onMove, onDelete }: SectionEditorProps) {
  if (section.kind !== 'list') return null;
  return (
    <div className="admin-block">
      <div className="admin-block__head">
        <span className="admin-block__kind">Список</span>
        <div className="admin-block__controls">
          <button
            type="button"
            className="admin-btn admin-btn--ghost"
            disabled={index === 0}
            onClick={() => onMove(index, -1)}
            aria-label="Переместить вверх"
          >
            ↑
          </button>
          <button
            type="button"
            className="admin-btn admin-btn--ghost"
            disabled={index === total - 1}
            onClick={() => onMove(index, 1)}
            aria-label="Переместить вниз"
          >
            ↓
          </button>
          <button
            type="button"
            className="admin-btn admin-btn--danger"
            onClick={() => onDelete(index)}
            aria-label="Удалить блок"
          >
            ✕
          </button>
        </div>
      </div>
      <div className="admin-field">
        <label htmlFor={`block-${index}-title`}>Заголовок списка</label>
        <input
          id={`block-${index}-title`}
          type="text"
          value={section.title}
          onChange={(e) => onChange(index, { ...section, title: e.target.value })}
        />
      </div>
      <div className="admin-field">
        <label htmlFor={`block-${index}-items`}>Пункты (по одному на строку)</label>
        <textarea
          id={`block-${index}-items`}
          value={section.items.join('\n')}
          onChange={(e) =>
            onChange(index, {
              ...section,
              items: e.target.value.split('\n'),
            })
          }
        />
      </div>
    </div>
  );
}

// Sub-editor for a single itinerary stop.
type StopEditorProps = {
  stop: ItineraryStop;
  stopIndex: number;
  blockIndex: number;
  totalStops: number;
  onChange: (updated: ItineraryStop) => void;
  onMoveStop: (direction: -1 | 1) => void;
  onDeleteStop: () => void;
};

function StopEditor({
  stop,
  stopIndex,
  blockIndex,
  totalStops,
  onChange,
  onMoveStop,
  onDeleteStop,
}: StopEditorProps) {
  return (
    <div className="admin-block admin-block--nested">
      <div className="admin-block__head">
        <span className="admin-block__kind">Остановка {stopIndex + 1}</span>
        <div className="admin-block__controls">
          <button
            type="button"
            className="admin-btn admin-btn--ghost"
            disabled={stopIndex === 0}
            onClick={() => onMoveStop(-1)}
            aria-label="Остановка вверх"
          >
            ↑
          </button>
          <button
            type="button"
            className="admin-btn admin-btn--ghost"
            disabled={stopIndex === totalStops - 1}
            onClick={() => onMoveStop(1)}
            aria-label="Остановка вниз"
          >
            ↓
          </button>
          <button
            type="button"
            className="admin-btn admin-btn--danger"
            onClick={onDeleteStop}
            aria-label="Удалить остановку"
          >
            ✕
          </button>
        </div>
      </div>
      <div className="admin-row">
        <div className="admin-field">
          <label htmlFor={`block-${blockIndex}-stop-${stopIndex}-time`}>Время</label>
          <input
            id={`block-${blockIndex}-stop-${stopIndex}-time`}
            type="text"
            placeholder="09:00"
            value={stop.time}
            onChange={(e) => onChange({ ...stop, time: e.target.value })}
          />
        </div>
        <div className="admin-field">
          <label htmlFor={`block-${blockIndex}-stop-${stopIndex}-poislug`}>
            POI slug (необязательно)
          </label>
          <input
            id={`block-${blockIndex}-stop-${stopIndex}-poislug`}
            type="text"
            placeholder="krasnaya-polyana"
            value={stop.poiSlug ?? ''}
            onChange={(e) =>
              onChange({
                ...stop,
                poiSlug: e.target.value.trim() || undefined,
              })
            }
          />
        </div>
      </div>
      <div className="admin-field">
        <label htmlFor={`block-${blockIndex}-stop-${stopIndex}-title`}>Название остановки</label>
        <input
          id={`block-${blockIndex}-stop-${stopIndex}-title`}
          type="text"
          value={stop.title}
          onChange={(e) => onChange({ ...stop, title: e.target.value })}
        />
      </div>
      <div className="admin-field">
        <label htmlFor={`block-${blockIndex}-stop-${stopIndex}-text`}>Описание</label>
        <textarea
          id={`block-${blockIndex}-stop-${stopIndex}-text`}
          value={stop.text}
          onChange={(e) => onChange({ ...stop, text: e.target.value })}
        />
      </div>
    </div>
  );
}

function ItineraryEditor({
  section,
  index,
  total,
  onChange,
  onMove,
  onDelete,
}: SectionEditorProps) {
  if (section.kind !== 'itinerary') return null;

  // Capture the narrowed type so inner functions do not re-check the discriminant.
  const itinerary = section;

  function updateStop(stopIndex: number, updated: ItineraryStop) {
    const newStops = itinerary.stops.map((s, i) => (i === stopIndex ? updated : s));
    onChange(index, { ...itinerary, stops: newStops });
  }

  function moveStop(stopIndex: number, direction: -1 | 1) {
    const newStops = [...itinerary.stops];
    const target = stopIndex + direction;
    if (target < 0 || target >= newStops.length) return;
    [newStops[stopIndex], newStops[target]] = [newStops[target]!, newStops[stopIndex]!];
    onChange(index, { ...itinerary, stops: newStops });
  }

  function deleteStop(stopIndex: number) {
    onChange(index, {
      ...itinerary,
      stops: itinerary.stops.filter((_, i) => i !== stopIndex),
    });
  }

  function addStop() {
    const newStop: ItineraryStop = { time: '', title: '', text: '' };
    onChange(index, { ...itinerary, stops: [...itinerary.stops, newStop] });
  }

  return (
    <div className="admin-block">
      <div className="admin-block__head">
        <span className="admin-block__kind">Маршрут по часам</span>
        <div className="admin-block__controls">
          <button
            type="button"
            className="admin-btn admin-btn--ghost"
            disabled={index === 0}
            onClick={() => onMove(index, -1)}
            aria-label="Переместить вверх"
          >
            ↑
          </button>
          <button
            type="button"
            className="admin-btn admin-btn--ghost"
            disabled={index === total - 1}
            onClick={() => onMove(index, 1)}
            aria-label="Переместить вниз"
          >
            ↓
          </button>
          <button
            type="button"
            className="admin-btn admin-btn--danger"
            onClick={() => onDelete(index)}
            aria-label="Удалить блок"
          >
            ✕
          </button>
        </div>
      </div>
      <div className="admin-field">
        <label htmlFor={`block-${index}-itinerary-title`}>Заголовок маршрута</label>
        <input
          id={`block-${index}-itinerary-title`}
          type="text"
          value={itinerary.title}
          onChange={(e) => onChange(index, { ...itinerary, title: e.target.value })}
        />
      </div>
      {itinerary.stops.map((stop, si) => (
        <StopEditor
          key={si}
          stop={stop}
          stopIndex={si}
          blockIndex={index}
          totalStops={itinerary.stops.length}
          onChange={(updated) => updateStop(si, updated)}
          onMoveStop={(dir) => moveStop(si, dir)}
          onDeleteStop={() => deleteStop(si)}
        />
      ))}
      <button type="button" className="admin-btn admin-btn--ghost" onClick={addStop}>
        + Добавить остановку
      </button>
    </div>
  );
}

function SectionEditor(props: SectionEditorProps) {
  const { section } = props;
  if (section.kind === 'paragraph' || section.kind === 'heading' || section.kind === 'note') {
    return <ParagraphEditor {...props} />;
  }
  if (section.kind === 'list') {
    return <ListEditor {...props} />;
  }
  if (section.kind === 'itinerary') {
    return <ItineraryEditor {...props} />;
  }
  return null;
}

// --- Main editor component ---------------------------------------------------

type Props = { article: ArticleRow | null };

export function ArticleEditor({ article }: Props) {
  const [state, formAction, pending] = useActionState(saveArticleAction, INITIAL);
  const isNew = article === null;

  const [sections, setSections] = useState<Section[]>(() => seedSections(article));

  // Keep status controlled so we can show/hide the publishedAt field reactively.
  const [status, setStatus] = useState<'draft' | 'published'>(article?.status ?? 'draft');

  function updateSection(index: number, updated: Section) {
    setSections((prev) => prev.map((s, i) => (i === index ? updated : s)));
  }

  function moveSection(index: number, direction: -1 | 1) {
    setSections((prev) => {
      const next = [...prev];
      const target = index + direction;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next;
    });
  }

  function deleteSection(index: number) {
    setSections((prev) => prev.filter((_, i) => i !== index));
  }

  function addSection(kind: Section['kind']) {
    const blank: Section =
      kind === 'paragraph'
        ? { kind: 'paragraph', text: '' }
        : kind === 'heading'
          ? { kind: 'heading', text: '' }
          : kind === 'note'
            ? { kind: 'note', text: '' }
            : kind === 'list'
              ? { kind: 'list', title: '', items: [] }
              : { kind: 'itinerary', title: 'Маршрут по часам', stops: [] };
    setSections((prev) => [...prev, blank]);
  }

  return (
    <>
      <div className="admin-main__head">
        <h1>{isNew ? 'Новая статья' : article.title}</h1>
        <Link href="/admin/blog" className="admin-btn admin-btn--ghost">
          ← К списку
        </Link>
      </div>

      <div className="admin-blog-layout">
        {/* --- Metadata + blocks form --- */}
        <form action={formAction} className="admin-form admin-blog-form">
          <input type="hidden" name="id" value={article?.id ?? 'new'} />
          {/* Sections serialised on every state change so the server action
              always receives the current editor content. */}
          <input type="hidden" name="sections" value={JSON.stringify(sections)} />

          <div className="admin-row">
            <div className="admin-field">
              <label htmlFor="blog-title">Заголовок</label>
              <input
                id="blog-title"
                name="title"
                type="text"
                defaultValue={article?.title ?? ''}
                required
              />
            </div>
            <div className="admin-field">
              <label htmlFor="blog-slug">Slug (в URL)</label>
              <input
                id="blog-slug"
                name="slug"
                type="text"
                defaultValue={article?.slug ?? ''}
                required
              />
              <p className="admin-hint">Только строчные латиница, цифры и дефис.</p>
            </div>
          </div>

          <div className="admin-field">
            <label htmlFor="blog-excerpt">Аннотация</label>
            <textarea
              id="blog-excerpt"
              name="excerpt"
              defaultValue={article?.excerpt ?? ''}
              placeholder="Краткое описание статьи, видно в карточке блога и в мета-тегах…"
            />
          </div>

          <div className="admin-row">
            <div className="admin-field">
              <label htmlFor="blog-status">Статус</label>
              <select
                id="blog-status"
                name="status"
                value={status}
                onChange={(e) => setStatus(e.target.value as 'draft' | 'published')}
              >
                <option value="draft">Черновик</option>
                <option value="published">Опубликовано</option>
              </select>
            </div>
            <div className="admin-field">
              <label htmlFor="blog-published-at">
                Дата публикации{status === 'published' ? ' *' : ''}
              </label>
              <input
                id="blog-published-at"
                name="publishedAt"
                type="date"
                defaultValue={article?.publishedAt ?? ''}
                required={status === 'published'}
                disabled={status === 'draft'}
              />
              {status === 'published' && (
                <p className="admin-hint">Обязательна для опубликованной статьи.</p>
              )}
            </div>
          </div>

          <div className="admin-field">
            <label htmlFor="blog-reading">Время чтения, мин</label>
            <input
              id="blog-reading"
              name="readingMinutes"
              type="number"
              min={1}
              defaultValue={article?.readingMinutes ?? 5}
              required
            />
          </div>

          {/* --- Block toolbar --- */}
          <div className="admin-block-toolbar">
            <span className="admin-hint">Добавить блок:</span>
            <button
              type="button"
              className="admin-btn admin-btn--ghost"
              onClick={() => addSection('paragraph')}
            >
              Абзац
            </button>
            <button
              type="button"
              className="admin-btn admin-btn--ghost"
              onClick={() => addSection('heading')}
            >
              Подзаголовок
            </button>
            <button
              type="button"
              className="admin-btn admin-btn--ghost"
              onClick={() => addSection('list')}
            >
              Список
            </button>
            <button
              type="button"
              className="admin-btn admin-btn--ghost"
              onClick={() => addSection('itinerary')}
            >
              Маршрут по часам
            </button>
            <button
              type="button"
              className="admin-btn admin-btn--ghost"
              onClick={() => addSection('note')}
            >
              Заметка
            </button>
          </div>

          {/* --- Block list --- */}
          {sections.length === 0 && (
            <p className="admin-hint">Блоки ещё не добавлены. Нажмите кнопку выше.</p>
          )}
          {sections.map((section, i) => (
            <SectionEditor
              key={i}
              section={section}
              index={i}
              total={sections.length}
              onChange={updateSection}
              onMove={moveSection}
              onDelete={deleteSection}
            />
          ))}

          {state.error && <p className="admin-error">{state.error}</p>}

          <div className="admin-actions">
            <button type="submit" className="admin-btn admin-btn--primary" disabled={pending}>
              {pending ? 'Сохраняем…' : 'Сохранить'}
            </button>
          </div>
        </form>

        {/* --- Live preview panel --- */}
        <div className="admin-preview">
          <p className="admin-hint admin-preview__label">Предпросмотр</p>
          <div className="article__body">
            {/* poiResolver is undefined: stops render without map links.
                This is intentional - the preview shows structure, not live data. */}
            <ArticleSections sections={sections} poiResolver={undefined} />
          </div>
        </div>
      </div>

      {!isNew && (
        <form action={deleteArticleAction} style={{ marginTop: '1rem' }}>
          <input type="hidden" name="id" value={article.id} />
          <button type="submit" className="admin-btn admin-btn--danger">
            Удалить статью
          </button>
        </form>
      )}
    </>
  );
}
