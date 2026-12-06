/**
 * The Watch List: a movie watchlist and review logger built on React state and the
 * free OMDb API (https://www.omdbapi.com), styled with Tailwind CSS v4.
 *
 * Data flow in one paragraph:
 *   The person searches OMDb -> results land in `search` state -> user adds a
 *   result to the watchlist -> the movie is stored in `library` state -> later
 *   they log a rating and review, which flips the movie's `status` to "watched".
 *   `library` is mirrored to localStorage so it survives a page refresh.
 *
 * 
 */

import { useEffect, useId, useState } from "react";

/* ------------------------------------------------------------------ */
/* Constants and helpers                                              */
/* ------------------------------------------------------------------ */

// Vite exposes variables prefixed with VITE_ on `import.meta.env`.
const API_KEY = import.meta.env.VITE_OMDB_API_KEY;
const API_URL = "https://www.omdbapi.com/";

// The localStorage key under which the library is saved.
const STORAGE_KEY = "reel-log:library";

// Filter tabs for the library. `id` matches a movie's `status`, except "all".
const FILTERS = [
  { id: "all", label: "All" },
  { id: "watchlist", label: "To Watch" },
  { id: "watched", label: "Watched" },
];

/* ------------------------------------------------------------------ */
/* Shared class strings                                                */
/* Tailwind needs to see complete class names in the source, so these   */
/* are written out in full. Reusing them keeps the markup readable and  */
/* means a style change happens in exactly one place.                   */
/* ------------------------------------------------------------------ */

// Keyboard focus ring: a 3px accent outline, shown only for keyboard focus.
const focusRing =
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent";

// Every button: shape, spacing, cursor, and the dimmed look when disabled.
const buttonBase = `cursor-pointer rounded-md border px-4 py-2 font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`;

// Primary action: filled with the accent colour.
const buttonSolid = `${buttonBase} border-accent bg-accent text-accent-ink`;

// Secondary action: outlined, no fill.
const buttonQuiet = `${buttonBase} border-line bg-transparent text-ink`;

// Text inputs and textareas.
const fieldStyle = `w-full rounded-md border border-line bg-paper px-3 py-2 text-ink ${focusRing}`;

// Form labels and fieldset legends.
const labelStyle = "mb-1 block text-sm font-semibold";

// Card that wraps each of the two main sections.
const panelStyle = "grid gap-4 rounded-md border border-line bg-surface p-5";

/**
 * Ask OMDb for movies whose title matches `title`.
 *
 * OMDb always answers with HTTP 200, even for "not found". The real outcome
 * is in the `Response` field ("True" or "False"), so app checks that and turn
 * failures into thrown Errors the component can catch and display.
 */
async function searchMovies(title) {
  if (!API_KEY) {
    throw new Error(
      "Missing API key. Add VITE_OMDB_API_KEY to your .env file and restart the dev server."
    );
  }

  // encodeURIComponent makes titles like "Amélie & Co" safe inside a URL.
  const url = `${API_URL}?apikey=${API_KEY}&type=movie&s=${encodeURIComponent(title)}`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`The search failed (HTTP ${response.status}). Try again.`);
  }

  const data = await response.json();
  if (data.Response === "False") {
    throw new Error(data.Error ?? "No movies found.");
  }
  return data.Search; // [{ Title, Year, imdbID, Type, Poster }, ...]
}

/**
 * Read the saved library from localStorage.
 * Passed to useState as a *lazy initializer*, so it runs once on first render
 * instead of on every render. The try/catch guards against corrupted JSON
 * or browsers where storage is unavailable.
 */
function loadLibrary() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? [];
  } catch {
    return [];
  }
}

// OMDb sends the literal string "N/A" when a movie has no poster.
const hasPoster = (poster) => poster && poster !== "N/A";

/* ------------------------------------------------------------------ */
/* App: owns all shared state                                          */
/* ------------------------------------------------------------------ */

export default function App() {
  // `query` is the text currently typed in the search box (a controlled input).
  const [query, setQuery] = useState("");

  // One object describes the whole search lifecycle. Keeping status, results
  // and error together prevents impossible combos such as "loading" + "error".
  //   status: "idle" | "loading" | "success" | "error"
  const [search, setSearch] = useState({ status: "idle", results: [], error: "" });

  // The saved movies. Each entry looks like:
  //   { imdbID, Title, Year, Poster, status: "watchlist" | "watched",
  //     rating: 0-5, review: "", loggedAt: ISO date string | null }
  const [library, setLibrary] = useState(loadLibrary);

  // Which tab of the library is showing.
  const [filter, setFilter] = useState("all");

  // Side effect: whenever `library` changes, save a copy to localStorage.
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(library));
  }, [library]);

  /* ---------- event handlers ---------- */

  async function handleSearch(event) {
    event.preventDefault(); // stop the browser's full-page form submit
    const title = query.trim();
    if (!title) return;

    setSearch({ status: "loading", results: [], error: "" });
    try {
      const results = await searchMovies(title);
      setSearch({ status: "success", results, error: "" });
    } catch (error) {
      setSearch({ status: "error", results: [], error: error.message });
    }
  }

  function addToWatchlist(movie) {
    // The functional form `setLibrary(current => ...)` always receives the
    // latest state, which matters when several updates happen quickly.
    setLibrary((current) => {
      const alreadySaved = current.some((item) => item.imdbID === movie.imdbID);
      if (alreadySaved) return current; // returning the same array = no change

      const entry = {
        imdbID: movie.imdbID,
        Title: movie.Title,
        Year: movie.Year,
        Poster: movie.Poster,
        status: "watchlist",
        rating: 0,
        review: "",
        loggedAt: null,
      };
      return [entry, ...current]; // newest first, never mutating `current`
    });
  }

  function saveReview(imdbID, { rating, review }) {
    // State must be updated immutably: build a NEW array and NEW objects.
    setLibrary((current) =>
      current.map((item) =>
        item.imdbID === imdbID
          ? {
              ...item,
              status: "watched",
              rating,
              review,
              // Keep the original watch date when editing an existing review.
              loggedAt: item.loggedAt ?? new Date().toISOString(),
            }
          : item
      )
    );
  }

  function removeFromLibrary(imdbID) {
    setLibrary((current) => current.filter((item) => item.imdbID !== imdbID));
  }

  /* ---------- derived values (computed on render, never stored) ---------- */

  // A Set gives fast "is this movie saved?" lookups for the result cards.
  const savedIds = new Set(library.map((item) => item.imdbID));

  const visibleMovies =
    filter === "all" ? library : library.filter((item) => item.status === filter);

  // How many movies each tab holds, shown as a count on the tab.
  const counts = {
    all: library.length,
    watchlist: library.filter((item) => item.status === "watchlist").length,
    watched: library.filter((item) => item.status === "watched").length,
  };

  /* ---------- markup ---------- */

  return (
    // App shell. `min-h-screen` fills the viewport; `bg-paper`, `text-ink` and
    // `font-ui` apply the page colours and typeface from our theme tokens.
    <div className="min-h-screen bg-paper font-ui leading-normal text-ink">
      {/* Lets keyboard users jump past the header straight to the content.
          `sr-only` hides it until it receives focus, then `focus:not-sr-only`
          reveals it in the top-left corner. */}
      <a
        href="#main"
        className="sr-only rounded-md bg-ink px-3 py-2 text-paper focus:not-sr-only focus:absolute focus:left-4 focus:top-4"
      >
        Skip to content
      </a>

      {/* <header>: site-level introduction, centred with a max width. */}
      <header className="mx-auto max-w-6xl px-4 pb-4 pt-10">
        {/* The one <h1> on the page; the size scales fluidly with the viewport. */}
        <h1 className="text-[clamp(2.5rem,7vw,4.5rem)] font-extrabold leading-none tracking-tighter">
          The Watch List
        </h1>
        <p className="mt-2 text-muted">Find a movie, save it, then log what you thought.</p>
      </header>

      {/* <main>: the page's primary content; there is exactly one per page.
          One column on phones, two equal columns from 56rem up. */}
      <main
        id="main"
        className="mx-auto grid max-w-6xl gap-4 p-4 min-[56rem]:grid-cols-2 min-[56rem]:items-start"
      >
        {/* Section 1: search. aria-labelledby names the region by its heading. */}
        <section aria-labelledby="search-heading" className={panelStyle}>
          <h2 id="search-heading" className="text-xl font-semibold">
            Find a movie
          </h2>

          {/* <form> + onSubmit means Enter and the button both trigger a search. */}
          <form onSubmit={handleSearch} role="search">
            <label htmlFor="search-input" className={labelStyle}>
              Movie title
            </label>
            <div className="flex gap-2">
              {/* Controlled input: React state is the single source of truth. */}
              <input
                id="search-input"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="e.g. Arrival"
                autoComplete="off"
                className={fieldStyle}
              />
              <button type="submit" disabled={search.status === "loading"} className={buttonSolid}>
                {search.status === "loading" ? "Searching…" : "Search"}
              </button>
            </div>
          </form>

          <SearchResults search={search} savedIds={savedIds} onAdd={addToWatchlist} />
        </section>

        {/* Section 2: the saved library. */}
        <section aria-labelledby="library-heading" className={panelStyle}>
          <h2 id="library-heading" className="text-xl font-semibold">
            Your library
          </h2>

          {/* Tabs are plain buttons; aria-pressed announces which is active.
              The `aria-pressed:` variants restyle a button when that attribute
              is "true", so the visual state always matches what's announced. */}
          <div role="group" aria-label="Filter your library" className="flex gap-2">
            {FILTERS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-pressed={filter === id}
                onClick={() => setFilter(id)}
                className={`${buttonQuiet} aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper`}
              >
                {label}{" "}
                {/* tabular-nums keeps digits the same width so counts don't jiggle. */}
                <span className="ml-1 tabular-nums opacity-70">{counts[id]}</span>
              </button>
            ))}
          </div>

          {visibleMovies.length === 0 ? (
            <p className="text-muted">
              {library.length === 0
                ? "Nothing saved yet. Search for a movie and add it to your watchlist."
                : "No movies in this tab yet."}
            </p>
          ) : (
            <ul className="grid gap-4">
              {visibleMovies.map((movie) => (
                // `key` lets React track each row across re-renders.
                <LibraryItem
                  key={movie.imdbID}
                  movie={movie}
                  onSaveReview={saveReview}
                  onRemove={removeFromLibrary}
                />
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* MovieRow: shared ticket-stub layout for results and library items   */
/* ------------------------------------------------------------------ */

/**
 * Both the search results and the library show a movie as a "ticket":
 * poster on the left, a dashed tear line, details on the right.
 * Extracting it means the layout is written once. `children` is whatever
 * the parent wants shown under the title (buttons, a review, and so on).
 */
function MovieRow({ title, year, poster, children }) {
  return (
    // <li> holds one row; <article> marks it as self-contained content.
    // The grid gives the poster a fixed 5.5rem column and the rest to details.
    <li>
      <article className="grid grid-cols-[5.5rem_1fr] overflow-hidden rounded-md border border-line">
        <Poster src={poster} title={title} />
        {/* `border-l-2 border-dashed` draws the perforated tear line. */}
        <div className="border-l-2 border-dashed border-line px-4 py-3">
          <h3 className="text-lg font-semibold leading-tight">{title}</h3>
          <p className="text-sm text-muted">{year}</p>
          {children}
        </div>
      </article>
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Poster: image with a graceful fallback                              */
/* ------------------------------------------------------------------ */

function Poster({ src, title }) {
  if (!hasPoster(src)) {
    // Placeholder tile showing the title's first letter, centred with grid.
    // aria-hidden because the title is already printed in text beside it.
    return (
      <div
        aria-hidden="true"
        className="grid min-h-[8.25rem] place-items-center bg-paper text-4xl font-extrabold text-muted"
      >
        {title.charAt(0)}
      </div>
    );
  }
  // Empty alt text tells screen readers to skip a purely decorative image.
  // `object-cover` crops the poster to fill its column without stretching.
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      className="h-full min-h-[8.25rem] w-full bg-paper object-cover"
    />
  );
}

/* ------------------------------------------------------------------ */
/* SearchResults: renders whichever search state we're in              */
/* ------------------------------------------------------------------ */

function SearchResults({ search, savedIds, onAdd }) {
  if (search.status === "idle") {
    return <p className="text-muted">Search results will appear here.</p>;
  }
  // role="status" makes screen readers announce changes politely.
  if (search.status === "loading") {
    return <p role="status">Looking through OMDb…</p>;
  }
  if (search.status === "error") {
    // role="alert" interrupts to announce the problem immediately.
    // `bg-accent/15` is the accent colour at 15% opacity.
    return (
      <p
        role="alert"
        className="rounded-md border-l-4 border-accent bg-accent/15 p-3"
      >
        {search.error}
      </p>
    );
  }

  return (
    <ul className="grid gap-4">
      {search.results.map((movie) => {
        const isSaved = savedIds.has(movie.imdbID);
        return (
          <MovieRow
            key={movie.imdbID}
            title={movie.Title}
            year={movie.Year}
            poster={movie.Poster}
          >
            {/* Disabled once saved so the same movie can't be added twice. */}
            <button
              type="button"
              onClick={() => onAdd(movie)}
              disabled={isSaved}
              aria-label={
                isSaved
                  ? `${movie.Title} is in your library`
                  : `Add ${movie.Title} to your watchlist`
              }
              className={`${buttonSolid} mt-2`}
            >
              {isSaved ? "In your library" : "Add to watchlist"}
            </button>
          </MovieRow>
        );
      })}
    </ul>
  );
}

/* ------------------------------------------------------------------ */
/* LibraryItem: one saved movie, with its own "editing" UI state       */
/* ------------------------------------------------------------------ */

function LibraryItem({ movie, onSaveReview, onRemove }) {
  // Local state: only this row cares whether its form is open, so it doesn't
  // belong in App. Keep state as low in the tree as it can live.
  const [isReviewing, setIsReviewing] = useState(false);

  const isWatched = movie.status === "watched";

  function handleSave(draft) {
    onSaveReview(movie.imdbID, draft); // update shared state in App
    setIsReviewing(false); // then close the form
  }

  return (
    <MovieRow
      title={movie.Title}
      year={
        <>
          {movie.Year}
          {/* <time> gives machines a parseable date next to the readable one. */}
          {isWatched && (
            <>
              {" · Watched "}
              <time dateTime={movie.loggedAt}>
                {new Date(movie.loggedAt).toLocaleDateString()}
              </time>
            </>
          )}
        </>
      }
      poster={movie.Poster}
    >
      {/* Show the saved rating and review when the form is closed. */}
      {isWatched && !isReviewing && (
        <>
          <StaticStars rating={movie.rating} />
          {movie.review && (
            // Serif italic with a gold left rule sets reviews apart from UI text.
            <blockquote className="mt-2 border-l-[3px] border-star pl-3 font-text text-[1.05rem] italic leading-normal">
              {movie.review}
            </blockquote>
          )}
        </>
      )}

      {isReviewing ? (
        <ReviewForm
          initialRating={movie.rating}
          initialReview={movie.review}
          onSave={handleSave}
          onCancel={() => setIsReviewing(false)}
        />
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={() => setIsReviewing(true)} className={buttonSolid}>
            {isWatched ? "Edit review" : "Log review"}
          </button>
          <button
            type="button"
            onClick={() => onRemove(movie.imdbID)}
            aria-label={`Remove ${movie.Title} from your library`}
            className={buttonQuiet}
          >
            Remove
          </button>
        </div>
      )}
    </MovieRow>
  );
}

/* ------------------------------------------------------------------ */
/* ReviewForm: draft state lives here until the person hits Save       */
/* ------------------------------------------------------------------ */

function ReviewForm({ initialRating, initialReview, onSave, onCancel }) {
  // Draft values. Typing updates these, not the library, so cancelling
  // throws the draft away without touching saved data.
  const [rating, setRating] = useState(initialRating);
  const [review, setReview] = useState(initialReview);

  // useId makes ids unique per form instance, so labels connect to the
  // right textarea even when several forms exist on the page.
  const reviewId = useId();
  const ratingName = useId();

  function handleSubmit(event) {
    event.preventDefault();
    onSave({ rating, review: review.trim() });
  }

  return (
    // `grid gap-3` stacks the fields with even spacing.
    <form onSubmit={handleSubmit} className="mt-2 grid gap-3">
      <StarPicker name={ratingName} value={rating} onChange={setRating} />

      <div>
        <label htmlFor={reviewId} className={labelStyle}>
          Review (optional)
        </label>
        <textarea
          id={reviewId}
          rows={4}
          value={review}
          onChange={(event) => setReview(event.target.value)}
          placeholder="Put your thoughts here."
          className={`${fieldStyle} resize-y`}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        {/* A rating is required, so Save stays disabled until one is chosen. */}
        <button type="submit" disabled={rating === 0} className={buttonSolid}>
          Save review
        </button>
        <button type="button" onClick={onCancel} className={buttonQuiet}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Star components                                                     */
/* ------------------------------------------------------------------ */

/**
 * StarPicker: five radio buttons styled as stars.
 * Real radios give arrow-key navigation and screen-reader support for free.
 * <fieldset> + <legend> group them under one accessible name.
 */
function StarPicker({ name, value, onChange }) {
  // The star the pointer is currently over, or 0 when it isn't over any.
  const [hovered, setHovered] = useState(0);

  // Preview the hovered star if there is one; otherwise show the saved choice.
  const shown = hovered || value;

  return (
    <fieldset>
      {/* A plain block legend: no float, so it can't fight the browser's
          special legend layout. The stars sit on their own row below it. */}
      <legend className={labelStyle}>Your rating</legend>

      {/* Leaving the whole row clears the hover preview. */}
      <div className="flex" onMouseLeave={() => setHovered(0)}>
        {[1, 2, 3, 4, 5].map((star) => (
          // `relative` anchors the hidden radio inside this label. Without it,
          // `sr-only` (position: absolute) places the input relative to the
          // page, and focusing it can make the page jump.
          <label
            key={star}
            className="relative cursor-pointer"
            onMouseEnter={() => setHovered(star)}
          >
            {/* The radio is visually hidden (`sr-only`) but still focusable.
                `peer` lets the glyph below react to this input's state. */}
            <input
              type="radio"
              name={name}
              value={star}
              checked={value === star}
              onChange={() => onChange(star)}
              className="peer sr-only"
            />
            {/* The glyph is decoration; the hidden text is what gets read aloud.
                `peer-focus-visible:` draws the focus ring on the glyph when the
                hidden radio has keyboard focus. */}
          <span
  aria-hidden="true"
  className={`block text-3xl leading-none peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent ${
    star <= shown ? "text-star" : "text-star-off"
  }`}
>
  {star <= shown ? "★" : "☆"}
</span>
            <span className="sr-only">
              {star} {star === 1 ? "star" : "stars"}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * StaticStars: read-only display of a saved rating.
 * role="img" + aria-label gives screen readers one clear sentence instead of
 * five separate star characters.
 */
function StaticStars({ rating }) {
  return (
    <p role="img" aria-label={`Rated ${rating} out of 5`} className="mt-1 text-lg leading-none text-star">
      {"★".repeat(rating)}
      <span className="text-star-off">{"☆".repeat(5 - rating)}</span>
    </p>
  );
}
