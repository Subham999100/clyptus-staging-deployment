import React, { useMemo, useState, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import {
  Folder as FolderIcon,
  Plus,
  Trash2,
  Search,
  LayoutGrid,
  List,
  MoreVertical,
  ExternalLink,
  ArrowUpDown,
  X,
  Loader2,
  FolderOpen,
} from "lucide-react";
import { api, errorMessage } from "../lib/api";
import { fmtRelative } from "../lib/format";
import { toast } from "../ui/toast";
import { ConfirmDialog } from "../ui/ui";
import { Folder, root, talentKeys } from "./types";
import { QueryError } from "./display";
import { searchUrl } from "./search-tools";
import "./recruiter.css";

type SortOption = "recent" | "name" | "count";

export function FoldersPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortOption>("recent");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  // Create folder modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");

  // Overflow menu state (active folder id for dropdown)
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Deletion confirm state
  const [removing, setRemoving] = useState<Folder | null>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setActiveMenuId(null);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const query = useQuery({
    queryKey: [...talentKeys, "folders"],
    queryFn: () => api.get<Folder[]>(`${root}/folders`),
  });

  const refresh = () => void qc.invalidateQueries({ queryKey: talentKeys });

  const create = useMutation({
    mutationFn: () => {
      const trimmed = newFolderName.trim();
      if (!trimmed) throw new Error("Folder name is required");
      return api.post(`${root}/folders`, { name: trimmed });
    },
    onSuccess: () => {
      toast.success("Folder created successfully");
      setNewFolderName("");
      setIsCreateOpen(false);
      refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const remove = useMutation({
    mutationFn: () => api.del(`${root}/folders/${removing!.id}`),
    onSuccess: () => {
      toast.success("Folder deleted");
      setRemoving(null);
      setActiveMenuId(null);
      refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  // Filter and sort folders
  const filteredAndSortedFolders = useMemo(() => {
    if (!query.data) return [];
    let list = query.data.filter((f) =>
      f.name.toLowerCase().includes(searchQuery.toLowerCase().trim()),
    );

    if (sortBy === "name") {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === "count") {
      list = [...list].sort(
        (a, b) => (b._count?.candidates || 0) - (a._count?.candidates || 0),
      );
    } else {
      // recent (by updatedAt or createdAt)
      list = [...list].sort((a, b) => {
        const timeA = new Date(a.updatedAt || a.createdAt).getTime();
        const timeB = new Date(b.updatedAt || b.createdAt).getTime();
        return timeB - timeA;
      });
    }

    return list;
  }, [query.data, searchQuery, sortBy]);

  const handleOpenFolder = (folderId: string) => {
    navigate(searchUrl({ folderId }));
  };

  return (
    <div className="w-full">
      {/* Header Area */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <span className="text-[11px] font-bold tracking-wider text-[#E8630A] uppercase block">
            YOUR SHORTLISTS
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] mt-0.5">
            Folders
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            Organise candidate profiles into private folders.
          </p>
        </div>

        <button
          onClick={() => setIsCreateOpen(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#E8630A] hover:bg-[#CF5400] text-white px-4 py-2.5 text-sm font-semibold shadow-sm transition-colors shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Create folder</span>
        </button>
      </div>

      {/* Control Bar: Search, Sort, View Toggle */}
      <div className="bg-white rounded-2xl border border-[#E5DFD7] p-4 mb-6 shadow-sm flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        {/* Search */}
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94A3B8]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search folders…"
            className="w-full pl-9 pr-8 py-2 rounded-xl border border-[#CBD5E1] bg-white text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#E8630A] focus:outline-none focus:ring-1 focus:ring-[#E8630A] transition"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Right controls: Sort and Grid/List toggle */}
        <div className="flex items-center gap-3 self-end sm:self-auto">
          {/* Sort Control */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-[#64748B] hidden md:inline">Sort by:</span>
            <select
              aria-label="Sort folders"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#334155] focus:border-[#E8630A] focus:outline-none focus:ring-1 focus:ring-[#E8630A]"
            >
              <option value="recent">Recently updated</option>
              <option value="name">Folder name (A-Z)</option>
              <option value="count">Candidate count</option>
            </select>
          </div>

          {/* Grid / List View Toggle */}
          <div className="flex items-center rounded-xl border border-[#CBD5E1] p-0.5 bg-slate-50" role="group" aria-label="View mode">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              className={`p-1.5 rounded-lg text-xs transition-colors ${
                viewMode === "grid"
                  ? "bg-white text-[#E8630A] shadow-xs font-semibold"
                  : "text-slate-500 hover:text-slate-700"
              }`}
              aria-pressed={viewMode === "grid"}
              title="Grid view"
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`p-1.5 rounded-lg text-xs transition-colors ${
                viewMode === "list"
                  ? "bg-white text-[#E8630A] shadow-xs font-semibold"
                  : "text-slate-500 hover:text-slate-700"
              }`}
              aria-pressed={viewMode === "list"}
              title="List view"
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {query.isError ? (
        <QueryError error={query.error} retry={() => void query.refetch()} />
      ) : query.isPending ? (
        /* Loading skeleton */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="bg-white rounded-2xl border border-[#E5DFD7] p-5 shadow-sm animate-pulse space-y-4"
            >
              <div className="h-7 w-7 rounded bg-slate-100" />
              <div className="h-5 w-3/4 rounded bg-slate-100" />
              <div className="flex justify-between pt-2">
                <div className="h-4 w-20 rounded bg-slate-100" />
                <div className="h-4 w-24 rounded bg-slate-100" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredAndSortedFolders.length === 0 ? (
        /* Empty / No-results State */
        <div className="bg-white rounded-2xl border border-[#E5DFD7] p-12 text-center shadow-sm">
          <div className="mx-auto w-12 h-12 rounded-full bg-[#FFF7ED] text-[#E8630A] flex items-center justify-center mb-4">
            <FolderOpen className="h-6 w-6 stroke-[1.75]" />
          </div>
          {searchQuery ? (
            <>
              <h3 className="text-base font-semibold text-[#0F172A]">No folders found</h3>
              <p className="text-sm text-[#64748B] mt-1">
                No folders match "{searchQuery}". Try a different keyword.
              </p>
              <button
                onClick={() => setSearchQuery("")}
                className="mt-4 text-xs font-semibold text-[#E8630A] hover:underline"
              >
                Clear search filter
              </button>
            </>
          ) : (
            <>
              <h3 className="text-base font-semibold text-[#0F172A]">No folders yet</h3>
              <p className="text-sm text-[#64748B] mt-1 max-w-sm mx-auto">
                Create a folder to start organizing candidate profiles into curated shortlists.
              </p>
              <button
                onClick={() => setIsCreateOpen(true)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#E8630A] hover:bg-[#CF5400] text-white px-4 py-2 text-xs font-semibold shadow-sm transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Create your first folder
              </button>
            </>
          )}
        </div>
      ) : viewMode === "grid" ? (
        /* Three-Column Desktop Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredAndSortedFolders.map((f) => {
            const dateStr = f.updatedAt || f.createdAt;
            return (
              <article
                key={f.id}
                className="bg-white rounded-2xl border border-[#E5DFD7] p-5 shadow-sm hover:shadow-md hover:border-[#D1C7BD] transition-all flex flex-col justify-between group relative"
              >
                {/* Top: Unfilled Orange Outline Folder Icon & Overflow Menu */}
                <div className="flex items-start justify-between">
                  <div className="text-[#E8630A]">
                    {/* Folder icon interior remains unfilled */}
                    <FolderIcon className="h-7 w-7 text-[#E8630A] stroke-[1.75] fill-none" />
                  </div>

                  <div className="relative">
                    <button
                      type="button"
                      aria-label={`Actions for ${f.name}`}
                      onClick={() => setActiveMenuId(activeMenuId === f.id ? null : f.id)}
                      className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </button>

                    {activeMenuId === f.id && (
                      <div
                        ref={menuRef}
                        className="absolute right-0 top-full mt-1 w-40 rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg z-20 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveMenuId(null);
                            handleOpenFolder(f.id);
                          }}
                          className="flex w-full items-center gap-2 px-3.5 py-2 text-slate-700 hover:bg-slate-50 transition-colors"
                        >
                          <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                          <span>Open folder</span>
                        </button>
                        <div className="my-1 border-t border-slate-100" />
                        <button
                          type="button"
                          onClick={() => {
                            setActiveMenuId(null);
                            setRemoving(f);
                          }}
                          className="flex w-full items-center gap-2 px-3.5 py-2 text-rose-600 hover:bg-rose-50 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                          <span>Delete folder</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Folder Name */}
                <div className="my-4">
                  <h2 className="text-base font-bold text-[#0F172A] group-hover:text-[#E8630A] transition-colors leading-snug line-clamp-2">
                    <Link to={searchUrl({ folderId: f.id })} className="focus:outline-none">
                      {f.name}
                    </Link>
                  </h2>
                </div>

                {/* Bottom: Candidate Count and Updated Date */}
                <div className="pt-3 border-t border-[#F1ECE6] flex items-center justify-between text-xs text-[#64748B]">
                  <span className="font-medium text-[#475569]">
                    {f._count?.candidates || 0}{" "}
                    {(f._count?.candidates || 0) === 1 ? "candidate" : "candidates"}
                  </span>
                  <span className="text-[#94A3B8]">
                    Updated {fmtRelative(dateStr)}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        /* List View */
        <div className="bg-white rounded-2xl border border-[#E5DFD7] divide-y divide-[#F1ECE6] shadow-sm overflow-hidden">
          {filteredAndSortedFolders.map((f) => {
            const dateStr = f.updatedAt || f.createdAt;
            return (
              <div
                key={f.id}
                className="p-4 sm:px-6 flex items-center justify-between hover:bg-[#FAF8F5] transition-colors group"
              >
                <div className="flex items-center gap-3.5 min-w-0 pr-4">
                  <FolderIcon className="h-5 w-5 text-[#E8630A] stroke-[1.75] fill-none shrink-0" />
                  <Link
                    to={searchUrl({ folderId: f.id })}
                    className="text-sm font-bold text-[#0F172A] hover:text-[#E8630A] transition-colors truncate"
                  >
                    {f.name}
                  </Link>
                </div>

                <div className="flex items-center gap-6 shrink-0 text-xs text-[#64748B]">
                  <span className="font-medium text-[#475569]">
                    {f._count?.candidates || 0}{" "}
                    {(f._count?.candidates || 0) === 1 ? "candidate" : "candidates"}
                  </span>
                  <span className="text-[#94A3B8] hidden sm:inline">
                    Updated {fmtRelative(dateStr)}
                  </span>

                  <div className="relative">
                    <button
                      type="button"
                      aria-label={`Actions for ${f.name}`}
                      onClick={() => setActiveMenuId(activeMenuId === f.id ? null : f.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </button>

                    {activeMenuId === f.id && (
                      <div
                        ref={menuRef}
                        className="absolute right-0 top-full mt-1 w-40 rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg z-20 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveMenuId(null);
                            handleOpenFolder(f.id);
                          }}
                          className="flex w-full items-center gap-2 px-3.5 py-2 text-slate-700 hover:bg-slate-50 transition-colors"
                        >
                          <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                          <span>Open folder</span>
                        </button>
                        <div className="my-1 border-t border-slate-100" />
                        <button
                          type="button"
                          onClick={() => {
                            setActiveMenuId(null);
                            setRemoving(f);
                          }}
                          className="flex w-full items-center gap-2 px-3.5 py-2 text-rose-600 hover:bg-rose-50 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                          <span>Delete folder</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Folder Modal */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-folder-title"
        >
          <div className="bg-white w-full max-w-md rounded-2xl border border-[#E5DFD7] shadow-xl p-6 relative animate-in fade-in zoom-in-95 duration-150">
            <button
              onClick={() => setIsCreateOpen(false)}
              className="absolute right-4 top-4 p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              aria-label="Close dialog"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="h-10 w-10 rounded-xl bg-[#FFF7ED] text-[#E8630A] flex items-center justify-center">
                <FolderIcon className="h-5 w-5 stroke-[1.75] fill-none" />
              </div>
              <div>
                <h2 id="create-folder-title" className="text-base font-bold text-[#0F172A]">
                  Create new folder
                </h2>
                <p className="text-xs text-[#64748B]">
                  Organize profiles for easy access and collaboration.
                </p>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (newFolderName.trim() && !create.isPending) {
                  create.mutate();
                }
              }}
            >
              <div className="mb-5">
                <label
                  htmlFor="new-folder-name"
                  className="block text-xs font-semibold text-[#334155] mb-1.5"
                >
                  Folder name <span className="text-red-500">*</span>
                </label>
                <input
                  id="new-folder-name"
                  type="text"
                  required
                  autoFocus
                  maxLength={80}
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="e.g. Senior Frontend Engineers"
                  className="w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#E8630A] focus:outline-none focus:ring-1 focus:ring-[#E8630A]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#CBD5E1] text-xs font-semibold text-[#475569] hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={create.isPending || !newFolderName.trim()}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#E8630A] hover:bg-[#CF5400] text-white px-5 py-2 text-xs font-semibold shadow-sm transition disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {create.isPending ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Creating…</span>
                    </>
                  ) : (
                    <span>Create folder</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={!!removing}
        title={`Delete "${removing?.name}"?`}
        message="This removes the folder only. Candidate profiles in your database remain completely untouched."
        tone="danger"
        confirmLabel="Delete folder"
        loading={remove.isPending}
        onConfirm={() => {
          if (!remove.isPending) remove.mutate();
        }}
        onClose={() => {
          if (!remove.isPending) setRemoving(null);
        }}
      />
    </div>
  );
}
