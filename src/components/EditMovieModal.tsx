"use client";

import { useImperativeHandle, useState, type Ref } from "react";
import { supabase } from "@/lib/supabase";
import { Movie, ScoreCategory } from "@/lib/types";
import { todayISO } from "@/lib/constants";
import Modal from "@/components/Modal";
import ScoreSelect from "@/components/ScoreSelect";
import CoverSearchModal from "@/components/CoverSearchModal";
import ProxyImageWarning from "@/components/ProxyImageWarning";
import { ImageIcon, SearchIcon } from "@/components/Icons";

export interface MovieEditor {
  open: (movie: Movie | null, initialScoreId?: number | null) => void;
}

interface EditMovieModalProps {
  ref: Ref<MovieEditor>;
  categories: ScoreCategory[];
  /** Receives the inserted row when a new movie was added. */
  onSaved: (created?: Movie) => void;
}

export default function EditMovieModal({
  ref,
  categories,
  onSaved,
}: EditMovieModalProps) {
  const [open, setOpen] = useState(false);
  const [movie, setMovie] = useState<Movie | null>(null);
  const [formName, setFormName] = useState("");
  const [formPicture, setFormPicture] = useState("");
  const [formScore, setFormScore] = useState<number | null>(null);
  const [formWatchDate, setFormWatchDate] = useState("");
  const [coverModalOpen, setCoverModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useImperativeHandle(ref, () => ({
    open(movie, initialScoreId) {
      setMovie(movie);
      const today = todayISO();
      setFormName(movie?.name ?? "");
      setFormPicture(movie?.picture ?? "");
      setFormScore(movie ? movie.score_id : (initialScoreId ?? null));
      setFormWatchDate(movie?.watch_date ?? today);
      setOpen(true);
    },
  }), []);

  function onClose() {
    setCoverModalOpen(false);
    setOpen(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const payload = {
        name: formName,
        picture: formPicture,
        watch_date: /^\d{4}-\d{2}-\d{2}$/.test(formWatchDate) ? formWatchDate : null,
        score_id: formScore,
      };
      let created: Movie | undefined;
      if (movie) {
        await supabase.from("movies").update(payload).eq("id", movie.id);
      } else {
        const { data } = await supabase.from("movies").insert(payload).select().single();
        created = data ?? undefined;
      }
      onClose();
      onSaved(created);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={movie ? "Edit Movie" : "Add Movie"}
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label className="label-glass">Name *</label>
            <input
              type="text"
              required
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              className="input-glass"
            />
          </div>
          <div>
            <label className="label-glass">Picture URL</label>
            <div className="flex gap-2 mb-2">
              <input
                type="url"
                value={formPicture}
                onChange={(e) => setFormPicture(e.target.value)}
                placeholder="https://..."
                className="input-glass flex-1 min-w-0"
              />
              <button
                type="button"
                onClick={() => setCoverModalOpen(true)}
                className="btn btn-glass px-4 py-2 text-sm"
              >
                <SearchIcon size={15} /> Search
              </button>
            </div>
            <div
              onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add("border-blue-400!", "bg-blue-50/60"); }}
              onDragLeave={(e) => { e.currentTarget.classList.remove("border-blue-400!", "bg-blue-50/60"); }}
              onDrop={(e) => {
                e.preventDefault();
                e.currentTarget.classList.remove("border-blue-400!", "bg-blue-50/60");
                const html = e.dataTransfer.getData("text/html");
                if (html) {
                  const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
                  if (match?.[1] && match[1].startsWith("http")) { setFormPicture(match[1].trim()); return; }
                }
                const url = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
                if (url && url.startsWith("http")) setFormPicture(url.trim());
              }}
              className="rounded-2xl border-2 border-dashed border-blue-200 bg-white/35 p-2 text-center transition-colors"
            >
              {formPicture ? (
                <img src={formPicture} alt="Preview" className="max-h-40 mx-auto rounded-xl object-contain shadow-[0_8px_24px_-8px_rgba(15,27,61,0.4)]" />
              ) : (
                <div className="flex flex-col items-center gap-2 py-4 text-slate-400">
                  <ImageIcon size={26} className="text-blue-300" />
                  <p className="text-xs">Drag & drop an image here</p>
                </div>
              )}
            </div>
            <ProxyImageWarning url={formPicture} />
          </div>
          <div>
            <label className="label-glass">Watch Date</label>
            <input
              type="date"
              value={formWatchDate}
              onChange={(e) => setFormWatchDate(e.target.value)}
              className="input-glass"
            />
          </div>
          <div>
            <label className="label-glass">Score</label>
            <ScoreSelect categories={categories} value={formScore} onChange={setFormScore} />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="btn btn-primary w-full py-2.5 text-sm"
          >
            {saving ? "Saving…" : movie ? "Update Movie" : "Add Movie"}
          </button>
        </form>
      </Modal>

      <CoverSearchModal
        open={coverModalOpen}
        onClose={() => setCoverModalOpen(false)}
        onSelect={(url) => setFormPicture(url)}
        initialQuery={formName}
        type="movies"
      />
    </>
  );
}
