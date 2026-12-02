import { For, Show, createMemo, createSignal, onSettled } from 'solid-js';
import { PUBLIC_DOMAIN_BOOKS } from '../domain/books.ts';
import { evaluateTypingProgress } from '../domain/typing.ts';
import {
  createHydrationSafeState,
  loadLocalState,
  saveLocalState,
  type AppPersistedSandbox,
} from '../lib/store.ts';

export default function BooksApp() {
  const [appState, setAppState] = createSignal<AppPersistedSandbox>(createHydrationSafeState());
  const [selectedBookId, setSelectedBookId] = createSignal<string>(PUBLIC_DOMAIN_BOOKS[0].id);
  const [chapterIndex, setChapterIndex] = createSignal<number>(0);
  const [typedText, setTypedText] = createSignal<string>('');
  const [startedAtMs, setStartedAtMs] = createSignal<number | null>(null);
  const [errors, setErrors] = createSignal<number>(0);
  const [savedNotice, setSavedNotice] = createSignal<string | null>(null);

  onSettled(() => {
    const loaded = loadLocalState();
    setAppState(loaded);
    const saved = loaded.bookProgress[selectedBookId()];
    if (saved) setChapterIndex(saved.chapterIndex);
  });

  const currentBook = createMemo(
    () => PUBLIC_DOMAIN_BOOKS.find((b) => b.id === selectedBookId()) ?? PUBLIC_DOMAIN_BOOKS[0]
  );

  const currentChapter = createMemo(
    () => currentBook().chapters[chapterIndex()] ?? currentBook().chapters[0]
  );

  const bookSavedRecord = createMemo(() => appState().bookProgress[currentBook().id]);

  const metrics = createMemo(() => {
    const start = startedAtMs();
    const elapsed = start ? Math.max(800, Date.now() - start) : 0;
    return evaluateTypingProgress(currentChapter().excerpt, typedText(), elapsed, errors());
  });

  function chooseBook(bookId: string) {
    setSelectedBookId(bookId);
    const existing = appState().bookProgress[bookId];
    setChapterIndex(existing?.chapterIndex ?? 0);
    setTypedText('');
    setStartedAtMs(null);
    setErrors(0);
    setSavedNotice(null);
  }

  function chooseChapter(idx: number) {
    setChapterIndex(idx);
    setTypedText('');
    setStartedAtMs(null);
    setErrors(0);
    setSavedNotice(null);
  }

  function persistBookProgress(completedChapterId?: string) {
    const current = appState();
    const book = currentBook();
    const prev = current.bookProgress[book.id];
    const completedSet = new Set(prev?.completedChapters ?? []);
    if (completedChapterId) completedSet.add(completedChapterId);

    const nextRecord = {
      bookId: book.id,
      chapterIndex: chapterIndex(),
      charOffset: typedText().length,
      bestWpm: Math.max(prev?.bestWpm ?? 0, metrics().wpm),
      bestAccuracy: Math.max(prev?.bestAccuracy ?? 0, metrics().accuracy),
      completedChapters: Array.from(completedSet),
      revision: (prev?.revision ?? 0) + 1,
    };

    const next: AppPersistedSandbox = {
      ...current,
      bookProgress: {
        ...current.bookProgress,
        [book.id]: nextRecord,
      },
    };
    saveLocalState(next);
    setAppState(next);
    setSavedNotice(
      `Progresso sincronizado (revisão ${nextRecord.revision}): ${nextRecord.completedChapters.length}/${book.chapters.length} capítulos concluídos.`
    );
  }

  function onInput(val: string) {
    const excerpt = currentChapter().excerpt;
    const prev = typedText();
    if (startedAtMs() === null && val.length > 0) setStartedAtMs(Date.now());
    if (val.length > prev.length) {
      const idx = val.length - 1;
      if (val[idx] !== excerpt[idx]) setErrors((e) => e + 1);
    }
    setTypedText(val);
    if (val === excerpt) {
      persistBookProgress(currentChapter().id);
    }
  }

  return (
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <aside class="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <h2 class="text-lg font-bold text-slate-900">Obras Literárias</h2>
        <p class="text-xs text-slate-600">
          Textos em domínio público. Apenas capítulo, posição e métricas são sincronizados.
        </p>

        <div class="space-y-2">
          <For each={[...PUBLIC_DOMAIN_BOOKS]}>
            {(book) => {
              const prog = createMemo(() => appState().bookProgress[book.id]);
              return (
                <button
                  type="button"
                  onClick={() => chooseBook(book.id)}
                  class={[
                    'w-full text-left p-3.5 rounded-lg border transition-colors',
                    selectedBookId() === book.id
                      ? 'bg-emerald-50 border-emerald-700 text-slate-900'
                      : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800',
                  ]}
                >
                  <div class="font-semibold text-sm">{book.title}</div>
                  <div class="text-xs text-slate-600 mt-0.5">
                    {book.author} · {book.year} · {book.difficulty}
                  </div>
                  <div class="text-xs text-slate-500 mt-1 tabular-nums">
                    {prog()?.completedChapters.length ?? 0}/{book.chapters.length} capítulos
                  </div>
                </button>
              );
            }}
          </For>
        </div>
      </aside>

      <section class="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <div class="text-xs text-slate-500">
              {currentBook().author} · {currentBook().year} · Melhor marca: {bookSavedRecord()?.bestWpm ?? 0} WPM
            </div>
            <h2 class="text-2xl font-bold text-slate-900 mt-1">{currentBook().title}</h2>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <For each={currentBook().chapters}>
              {(cap, idx) => (
                <button
                  type="button"
                  onClick={() => chooseChapter(idx())}
                  class={[
                    'px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors',
                    chapterIndex() === idx()
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50',
                  ]}
                >
                  Cap. {idx() + 1}
                </button>
              )}
            </For>
          </div>
        </div>

        <h3 class="text-base font-semibold text-slate-800">{currentChapter().title}</h3>

        <div class="p-5 rounded-xl bg-slate-900 text-slate-100 font-mono text-base leading-relaxed">
          <For each={currentChapter().excerpt.split('')}>
            {(ch, idx) => {
              const state = createMemo(() => {
                const t = typedText();
                const i = idx();
                if (i >= t.length) return i === t.length ? 'current' : 'pending';
                return t[i] === ch ? 'correct' : 'wrong';
              });
              return (
                <span
                  class={{
                    'text-emerald-400': state() === 'correct',
                    'bg-red-600 text-white rounded px-0.5': state() === 'wrong',
                    'underline decoration-2 decoration-amber-400 text-white': state() === 'current',
                    'text-slate-400': state() === 'pending',
                  }}
                >
                  {ch}
                </span>
              );
            }}
          </For>
        </div>

        <div>
          <label for="book-typing-area" class="block text-sm font-semibold text-slate-800 mb-1.5">
            Digite o trecho literário
          </label>
          <textarea
            id="book-typing-area"
            rows={3}
            spellcheck={false}
            value={typedText()}
            onInput={(e) => onInput(e.currentTarget.value)}
            placeholder="Transcreva o capítulo acima..."
            class="w-full px-4 py-3 rounded-lg border border-slate-300 font-mono text-sm text-slate-900 bg-white focus:border-emerald-700"
          />
        </div>

        <div class="flex flex-wrap items-center justify-between gap-4 pt-2">
          <div class="text-sm text-slate-700 tabular-nums">
            <span>{metrics().wpm} WPM</span>
            <span aria-hidden="true"> · </span>
            <span>{metrics().accuracy}% precisão</span>
            <span aria-hidden="true"> · </span>
            <span>{metrics().errorChars} erros</span>
            <span aria-hidden="true"> · </span>
            <span>
              {typedText().length}/{currentChapter().excerpt.length} caracteres
            </span>
          </div>

          <button
            type="button"
            onClick={() => persistBookProgress()}
            class="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Salvar Marcador
          </button>
        </div>

        <Show when={savedNotice()}>
          {(notice) => (
            <p class="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2" role="status">
              {notice()}
            </p>
          )}
        </Show>
      </section>
    </div>
  );
}
