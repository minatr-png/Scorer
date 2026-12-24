"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { toPng } from "html-to-image";
import { supabase } from "@/lib/supabase";
import { Game, Movie, ScoreCategory } from "@/lib/types";
import { SCORE_HEX, todayISO } from "@/lib/constants";
import EditGameModal from "@/components/EditGameModal";
import EditMovieModal from "@/components/EditMovieModal";
import { DownloadIcon, FilmIcon, GamepadIcon, PlusIcon, TrophyIcon } from "@/components/Icons";
import { useSlidingPill } from "@/components/useSlidingPill";
import { useTierDrag } from "@/components/useTierDrag";
import { proxyUrl } from "@/lib/imageProxy";

type TierMode = "games" | "movies";

interface TierItem {
  id: string;
  name: string;
  picture: string;
  score_id: number | null;
  date: string;
}

const UNRATED = "unrated";
const THUMB = "w-14 h-14 sm:w-16 sm:h-16 rounded-xl ring-2 ring-white";

// Falls back to a name tile when the image host blocks the proxy, instead of a broken image (on screen and in the PNG).
function TierThumb({ item }: { item: TierItem }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (!item.picture || failedUrl === item.picture) {
    return (
      <div className={`${THUMB} bg-blue-50 flex items-center justify-center overflow-hidden px-1 text-[10px] leading-tight text-slate-600 text-center shadow-[0_6px_16px_-6px_rgba(15,27,61,0.4)]`}>
        <span className="line-clamp-4">{item.name}</span>
      </div>
    );
  }

  return (
    <img
      src={proxyUrl(item.picture)}
      alt={item.name}
      draggable={false}
      className={`${THUMB} object-cover shadow-[0_6px_16px_-6px_rgba(15,27,61,0.5)]`}
      crossOrigin="anonymous"
      onError={() => setFailedUrl(item.picture)}
    />
  );
}

function tierTextColor(order: number) {
  return order <= 2 ? "#fff" : "#000";
}

function yearOf(date: string) {
  return new Date(date).getFullYear();
}

export default function TierListPage() {
  const [mode, setMode] = useState<TierMode>("games");
  const [games, setGames] = useState<Game[]>([]);
  const [movies, setMovies] = useState<Movie[]>([]);
  const [categories, setCategories] = useState<ScoreCategory[]>([]);
  const [years, setYears] = useState<number[]>([]);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const tierRef = useRef<HTMLDivElement>(null);
  const { containerRef: modeRef, pillRef: modePillRef } = useSlidingPill(mode);

  // Edit modal state
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingGame, setEditingGame] = useState<Game | null>(null);
  const [editingMovie, setEditingMovie] = useState<Movie | null>(null);

  // Create modal state (Add button, or double-click on a tier label)
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createCategoryId, setCreateCategoryId] = useState<number | null>(null);

  const fetchData = useCallback(async () => {
    const [catRes, gameRes, movieRes] = await Promise.all([
      supabase.from("score_categories").select("*").order("order", { ascending: false }),
      supabase.from("games").select("*, score_categories(*)"),
      supabase.from("movies").select("*, score_categories(*)"),
    ]);
    if (catRes.data) setCategories(catRes.data);
    if (gameRes.data) setGames(gameRes.data as Game[]);
    if (movieRes.data) setMovies(movieRes.data as Movie[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Derive items and years from the current mode
  const items: TierItem[] =
    mode === "games"
      ? games.map((g) => ({ id: g.id, name: g.name, picture: g.picture, score_id: g.score_id, date: g.start_date }))
      : movies.map((m) => ({ id: m.id, name: m.name, picture: m.picture, score_id: m.score_id, date: m.watch_date }));

  // Recompute available years when mode or data changes
  useEffect(() => {
    const uniqueYears = [...new Set(items.map((item) => yearOf(item.date)))].sort((a, b) => b - a);
    setYears(uniqueYears);
    if (uniqueYears.length > 0) {
      setSelectedYear((prev) => (prev && uniqueYears.includes(prev) ? prev : uniqueYears[0]));
    } else {
      setSelectedYear(null);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, games, movies]);

  const filteredItems = selectedYear
    ? items.filter((item) => yearOf(item.date) === selectedYear)
    : items;

  // Group items by score category
  const tiers = categories.map((cat) => ({
    category: cat,
    items: filteredItems.filter((item) => item.score_id === cat.id),
  }));

  // Unrated items
  const unrated = filteredItems.filter((item) => !item.score_id);

  const modeLabel = mode === "games" ? "Games" : "Movies";
  const itemLabel = mode === "games" ? "game" : "movie";
  const ModeIcon = mode === "games" ? GamepadIcon : FilmIcon;

  const { drag, startDrag, wasDragged } = useTierDrag<TierItem>((item, zone) => {
    moveItem(item, zone === UNRATED ? null : Number(zone));
  });

  function openEditItem(itemId: string) {
    if (mode === "games") {
      const found = games.find((g) => g.id === itemId);
      if (found) { setEditingGame(found); setEditModalOpen(true); }
    } else {
      const found = movies.find((m) => m.id === itemId);
      if (found) { setEditingMovie(found); setEditModalOpen(true); }
    }
  }

  function openCreateModal(categoryId: number | null) {
    setCreateCategoryId(categoryId);
    setCreateModalOpen(true);
  }

  // A new item dated outside the selected year would vanish from view, so jump to its year.
  function handleCreated(date: string | undefined) {
    if (date && selectedYear !== null && yearOf(date) !== selectedYear) setSelectedYear(yearOf(date));
    fetchData();
  }

  async function moveItem(item: TierItem, scoreId: number | null) {
    if (item.score_id === scoreId) return;

    if (mode === "games") {
      const game = games.find((g) => g.id === item.id);
      if (!game) return;
      // Placing a game in a tier means it was finished, unless it was left unfinished (those keep no end date).
      const update: Partial<Game> = { score_id: scoreId };
      if (scoreId !== null && !game.finish_date && !game.left) update.finish_date = todayISO();
      setGames((prev) => prev.map((g) => (g.id === item.id ? { ...g, ...update } : g)));
      const { error } = await supabase.from("games").update(update).eq("id", item.id);
      if (error) fetchData();
    } else {
      setMovies((prev) => prev.map((m) => (m.id === item.id ? { ...m, score_id: scoreId } : m)));
      const { error } = await supabase.from("movies").update({ score_id: scoreId }).eq("id", item.id);
      if (error) fetchData();
    }
  }

  async function downloadPng() {
    if (!tierRef.current) return;
    try {
      const dataUrl = await toPng(tierRef.current, {
        backgroundColor: "#eef4ff",
        pixelRatio: 2,
      });
      const link = document.createElement("a");
      link.download = `tierlist-${mode}-${selectedYear ?? "all"}.png`;
      link.href = dataUrl;
      link.click();
    } catch (err) {
      console.error("Failed to export tier list", err);
    }
  }

  function renderItems(tierItems: TierItem[]) {
    return tierItems.map((item) => {
      const isDragging = drag?.item.id === item.id;
      return (
        <div
          key={item.id}
          title={item.name}
          className={`relative rounded-xl select-none [-webkit-touch-callout:none] transition-[transform,opacity] duration-150 hover:scale-105 ${drag ? "cursor-grabbing" : "cursor-pointer"} ${isDragging ? "opacity-30 scale-95" : ""}`}
          onPointerDown={(e) => startDrag(e, item)}
          onDoubleClick={() => { if (!wasDragged()) openEditItem(item.id); }}
          onContextMenu={(e) => e.preventDefault()}
          draggable={false}
        >
          <TierThumb item={item} />
        </div>
      );
    });
  }

  const zoneClass = (zone: string) =>
    `flex flex-wrap gap-1.5 sm:gap-2 p-1.5 sm:p-2 items-center flex-1 min-w-0 min-h-[64px] sm:min-h-[72px] transition-colors ${drag?.over === zone ? "bg-blue-100/80 shadow-[inset_0_0_0_2px_rgba(96,165,250,0.7)]" : ""}`;

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 py-6 sm:py-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
        <h1 className="flex items-center text-2xl sm:text-3xl font-bold tracking-tight">
          <span className="inline-grid shrink-0 place-items-center w-10 h-10 mr-3 align-middle rounded-2xl bg-gradient-to-b from-blue-400 to-blue-600 text-white shadow-[0_6px_18px_-4px_rgba(37,99,235,0.6),inset_0_1px_0_rgba(255,255,255,0.6)]">
            <TrophyIcon size={20} />
          </span>
          <span className="text-gradient">Tier List</span>
        </h1>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div ref={modeRef} className="glass relative flex rounded-full p-1 gap-1">
            <span ref={modePillRef} className="pill-indicator" aria-hidden="true" />
            <button
              data-pill-key="games"
              aria-current={mode === "games"}
              onClick={() => setMode("games")}
              className="pill-item px-4 py-1.5 text-sm"
            >
              <GamepadIcon size={16} /> Games
            </button>
            <button
              data-pill-key="movies"
              aria-current={mode === "movies"}
              onClick={() => setMode("movies")}
              className="pill-item px-4 py-1.5 text-sm"
            >
              <FilmIcon size={16} /> Movies
            </button>
          </div>
          <select
            value={selectedYear ?? ""}
            onChange={(e) =>
              setSelectedYear(e.target.value ? Number(e.target.value) : null)
            }
            aria-label="Year"
            className="input-glass w-auto! flex-1 sm:flex-none min-w-[7.5rem] rounded-full!"
          >
            <option value="">All Years</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <div className="flex gap-2 w-full min-[480px]:w-auto">
            <button
              onClick={downloadPng}
              disabled={loading || filteredItems.length === 0}
              className="btn btn-primary flex-1 min-[480px]:flex-none px-4 sm:px-5 py-2.5 text-sm"
            >
              <DownloadIcon size={16} /> Download PNG
            </button>
            <button
              onClick={() => openCreateModal(null)}
              className="btn btn-primary flex-1 min-[480px]:flex-none px-4 sm:px-5 py-2.5 text-sm"
            >
              <PlusIcon size={16} /> Add {mode === "games" ? "Game" : "Movie"}
            </button>
          </div>
        </div>
      </div>

      <p className="mb-4 text-xs text-slate-500 [@media(hover:hover)]:hidden">
        Press and hold a {itemLabel} to drag it to another tier.
      </p>

      {loading ? (
        <p className="glass rounded-3xl p-8 text-center text-slate-500">Loading…</p>
      ) : (
        <>
          {filteredItems.length === 0 && (
            <p className="glass rounded-3xl p-8 text-center text-slate-500">
              No {modeLabel.toLowerCase()} found{selectedYear ? ` for ${selectedYear}` : ""}. Use Add {mode === "games" ? "Game" : "Movie"} to add one!
            </p>
          )}
          {filteredItems.length > 0 && (
          <div
            ref={tierRef}
            className="rounded-3xl overflow-hidden border border-white p-1.5 sm:p-3 space-y-1.5 sm:space-y-2 shadow-[inset_0_1px_0_#fff,0_20px_60px_-20px_rgba(37,99,235,0.35)]"
            style={{ background: "linear-gradient(160deg, #ffffff 0%, #eef4ff 55%, #dbeafe 100%)" }}
          >
            {/* Title inside the PNG */}
            <div className="px-2 sm:px-4 pt-2 pb-1 text-center">
              <h2 className="inline-flex items-center gap-2 text-lg sm:text-xl font-bold tracking-tight text-blue-950">
                <ModeIcon size={22} className="shrink-0 text-blue-600" /> {modeLabel} Tier List{selectedYear ? ` — ${selectedYear}` : ""}
              </h2>
            </div>

            {tiers.map(({ category, items: tierItems }) => {
              const zone = String(category.id);
              return (
                <div
                  key={category.id}
                  data-drop-zone={zone}
                  className="flex rounded-2xl overflow-hidden bg-white/70 border border-white shadow-[0_4px_14px_-6px_rgba(30,64,175,0.25)]"
                >
                  <div
                    className="gloss w-20 sm:w-32 shrink-0 flex items-center justify-center text-center font-bold text-xs sm:text-sm leading-tight break-words px-1.5 sm:px-2 py-3 cursor-pointer hover:brightness-110 transition"
                    style={{ backgroundColor: SCORE_HEX[category.name] ?? "#6b7280", color: tierTextColor(category.order) }}
                    onDoubleClick={() => openCreateModal(category.id)}
                    title="Double-click to add new item to this tier"
                  >
                    {category.name}
                  </div>
                  <div className={zoneClass(zone)}>
                    {renderItems(tierItems)}
                  </div>
                </div>
              );
            })}

            {/* Unrated only shows while something is unrated, or as a drop target during a drag */}
            {(unrated.length > 0 || drag) && (
              <div
                data-drop-zone={UNRATED}
                className="flex rounded-2xl overflow-hidden bg-white/70 border border-white shadow-[0_4px_14px_-6px_rgba(30,64,175,0.25)]"
              >
                <div className="gloss w-20 sm:w-32 shrink-0 flex items-center justify-center font-bold text-xs sm:text-sm px-1.5 sm:px-2 py-3 bg-slate-300 text-slate-700">
                  Unrated
                </div>
                <div className={zoneClass(UNRATED)}>
                  {renderItems(unrated)}
                </div>
              </div>
            )}
          </div>
          )}
        </>
      )}

      {/* The item following the pointer/finger while dragging */}
      {drag && (
        <div
          className="pointer-events-none fixed left-0 top-0 z-[70]"
          style={{ transform: `translate(${drag.x}px, ${drag.y}px)` }}
          aria-hidden="true"
        >
          <div className="-translate-x-1/2 -translate-y-1/2 scale-110 rotate-3 drop-shadow-[0_14px_24px_rgba(15,27,61,0.45)]">
            <TierThumb item={drag.item} />
          </div>
        </div>
      )}

      <EditGameModal
        open={editModalOpen && mode === "games"}
        onClose={() => { setEditModalOpen(false); setEditingGame(null); }}
        game={editingGame}
        categories={categories}
        onSaved={fetchData}
      />
      <EditMovieModal
        open={editModalOpen && mode === "movies"}
        onClose={() => { setEditModalOpen(false); setEditingMovie(null); }}
        movie={editingMovie}
        categories={categories}
        onSaved={fetchData}
      />

      {/* Create modals (Add button: unrated; double-click on a tier label: that tier) */}
      <EditGameModal
        open={createModalOpen && mode === "games"}
        onClose={() => { setCreateModalOpen(false); setCreateCategoryId(null); }}
        game={null}
        categories={categories}
        onSaved={(created) => handleCreated(created?.start_date)}
        initialScoreId={createCategoryId}
      />
      <EditMovieModal
        open={createModalOpen && mode === "movies"}
        onClose={() => { setCreateModalOpen(false); setCreateCategoryId(null); }}
        movie={null}
        categories={categories}
        onSaved={(created) => handleCreated(created?.watch_date)}
        initialScoreId={createCategoryId}
      />
    </div>
  );
}
