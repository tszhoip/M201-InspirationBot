"use client";

import { useState, useEffect, useCallback } from "react";
import { Geist } from "next/font/google";

const geist = Geist({ subsets: ["latin"], weight: "500" });

interface Post {
  id: string;
  image_url: string;
  local_archive_path: string | null;
  source_link: string;
  tags: string[];
  created_at: string;
}

const TEXT = "text-[13px] font-medium tracking-tight leading-none";

function cleanSourceLink(url: string): string {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function formatDateMMYY(dateString: string): string {
  const d = new Date(dateString);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yy = String(d.getFullYear()).slice(-2);
  return `${mm}.${yy}`;
}

export default function CosmosFeed() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [posts, setPosts] = useState<Post[]>([]);
  const [editMode, setEditMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [lightboxVisible, setLightboxVisible] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/posts")
      .then((res) => res.json())
      .then((data: Post[]) => {
        if (!cancelled) setPosts(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const openLightbox = useCallback((index: number) => {
    setLightboxIndex(index);
    requestAnimationFrame(() => setLightboxVisible(true));
  }, []);

  const closeLightbox = useCallback(() => {
    setLightboxVisible(false);
    setTimeout(() => setLightboxIndex(null), 200);
  }, []);

  useEffect(() => {
    if (lightboxIndex === null) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "ArrowRight") {
        setLightboxIndex((i) => (i === null ? i : (i + 1) % posts.length));
      } else if (e.key === "ArrowLeft") {
        setLightboxIndex((i) => (i === null ? i : (i - 1 + posts.length) % posts.length));
      } else if (e.key === "Escape") {
        closeLightbox();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxIndex, posts.length, closeLightbox]);

  function handleCardClick(index: number, id: string) {
    if (editMode) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    } else {
      openLightbox(index);
    }
  }

  async function handleBatchDelete() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const res = await fetch("/api/posts", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    if (res.ok) {
      setPosts((prev) => prev.filter((p) => !selectedIds.has(p.id)));
      setSelectedIds(new Set());
    }
  }

  async function handleBatchDownload() {
    const items = posts.filter((p) => selectedIds.has(p.id));
    if (items.length === 0) return;
    setIsDownloading(true);
    for (const item of items) {
      try {
        const res = await fetch(item.image_url);
        const blob = await res.blob();
        const objectUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = objectUrl;
        a.download = item.image_url.split("/").pop()?.split("?")[0] || `${item.id}.jpg`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(objectUrl);
      } catch {
        // continue to next item
      }
    }
    setIsDownloading(false);
  }

  const activePost = lightboxIndex !== null ? posts[lightboxIndex] : null;
  const bg = theme === "dark" ? "#000000" : "#FFFFFF";
  const fg = theme === "dark" ? "#FFFFFF" : "#000000";
  const border = theme === "dark" ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.12)";

  const selectedCount = selectedIds.size;
  const showBottomBar = editMode && selectedCount > 0;

  return (
    <div
      className={`${geist.className} ${TEXT} min-h-screen w-full transition-colors duration-300`}
      style={{ backgroundColor: bg, color: fg }}
    >
      <header
        className="fixed top-0 left-0 right-0 z-40 flex items-center justify-between px-4 py-3 backdrop-blur-md"
        style={{ backgroundColor: theme === "dark" ? "rgba(0,0,0,0.6)" : "rgba(255,255,255,0.6)" }}
      >
        <span className={TEXT}>cosmos</span>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setEditMode((v) => !v)}
            className={`${TEXT} px-3 py-1.5 rounded-full border transition-colors`}
            style={{
              borderColor: border,
              backgroundColor: editMode ? fg : "transparent",
              color: editMode ? bg : fg,
            }}
          >
            Edit Feed
          </button>
          <button
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            className={`${TEXT} px-3 py-1.5 rounded-full border`}
            style={{ borderColor: border }}
          >
            {theme === "dark" ? "Light" : "Dark"}
          </button>
        </div>
      </header>

      <main className="pt-16 pb-24 px-0 md:px-4">
        <div className="columns-4 gap-0 md:gap-4">
          {posts.map((post, index) => {
            const isSelected = selectedIds.has(post.id);
            return (
              <div
                key={post.id}
                onClick={() => handleCardClick(index, post.id)}
                className="relative group break-inside-avoid mb-0 md:mb-4 overflow-hidden cursor-pointer"
              >
                <img
                  src={post.image_url}
                  alt=""
                  className="w-full h-auto block"
                  loading="lazy"
                />

                <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-end p-3 bg-gradient-to-t from-black/70 via-black/10 to-transparent">
                  <div className={`${TEXT} text-white flex flex-wrap gap-2`}>
                    <span>{post.tags.join(", ")}</span>
                    <span>{formatDateMMYY(post.created_at)}</span>
                    <span>{cleanSourceLink(post.source_link)}</span>
                  </div>
                </div>

                {editMode && (
                  <div
                    className="absolute top-2 right-2 w-6 h-6 rounded-full border flex items-center justify-center transition-colors"
                    style={{
                      borderColor: "rgba(255,255,255,0.8)",
                      backgroundColor: isSelected ? "#FFFFFF" : "rgba(0,0,0,0.3)",
                      color: isSelected ? "#000000" : "transparent",
                    }}
                  >
                    <span className={TEXT}>✓</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </main>

      {showBottomBar && (
        <div
          className="fixed bottom-0 left-0 right-0 z-40 flex items-center justify-between px-4 py-3 backdrop-blur-md border-t"
          style={{
            backgroundColor: theme === "dark" ? "rgba(0,0,0,0.85)" : "rgba(255,255,255,0.85)",
            borderColor: border,
          }}
        >
          <span className={TEXT}>{selectedCount} selected</span>
          <div className="flex items-center gap-3">
            <button
              onClick={handleBatchDownload}
              disabled={isDownloading}
              className={`${TEXT} px-3 py-1.5 rounded-full border disabled:opacity-50`}
              style={{ borderColor: border }}
            >
              {isDownloading ? "Downloading…" : "Download Selected Images"}
            </button>
            <button
              onClick={handleBatchDelete}
              className={`${TEXT} px-3 py-1.5 rounded-full`}
              style={{ backgroundColor: "#E5484D", color: "#FFFFFF" }}
            >
              Delete Selected ({selectedCount})
            </button>
          </div>
        </div>
      )}

      {activePost && (
        <div
          className="fixed inset-0 z-50 flex transition-opacity duration-200"
          style={{
            backgroundColor: theme === "dark" ? "rgba(0,0,0,0.95)" : "rgba(255,255,255,0.95)",
            opacity: lightboxVisible ? 1 : 0,
          }}
          onClick={closeLightbox}
        >
          <div
            className="w-full h-full flex flex-col md:flex-row transition-transform duration-200"
            style={{ transform: lightboxVisible ? "scale(1)" : "scale(0.97)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex-1 md:flex-[2] flex items-center justify-center overflow-hidden p-4 md:p-10">
              <img
                src={activePost.image_url}
                alt=""
                className="max-w-full max-h-full object-contain"
              />
            </div>

            <div
              className="w-full md:w-80 shrink-0 border-t md:border-t-0 md:border-l overflow-y-auto p-6 flex flex-col gap-4"
              style={{ borderColor: border }}
            >
              <button onClick={closeLightbox} className={`${TEXT} self-start`}>
                Close
              </button>

              <div className="flex flex-col gap-1">
                <span className={TEXT} style={{ opacity: 0.5 }}>
                  Tags
                </span>
                <span className={TEXT}>{activePost.tags.join(", ")}</span>
              </div>

              <div className="flex flex-col gap-1">
                <span className={TEXT} style={{ opacity: 0.5 }}>
                  Date
                </span>
                <span className={TEXT}>{formatDateMMYY(activePost.created_at)}</span>
              </div>

              <div className="flex flex-col gap-1">
                <span className={TEXT} style={{ opacity: 0.5 }}>
                  Source
                </span>
                <a
                  href={activePost.source_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${TEXT} underline underline-offset-4`}
                >
                  {cleanSourceLink(activePost.source_link)}
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
