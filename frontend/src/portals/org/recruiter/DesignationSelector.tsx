import React, { useState, useRef, useEffect } from "react";
import { Search, X } from "lucide-react";
import { DESIGNATION_CATEGORIES, DesignationCategory } from "./designations-data";

interface DesignationSelectorProps {
  value?: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export function DesignationSelector({
  value = "",
  onChange,
  placeholder = "Search designation",
}: DesignationSelectorProps) {
  const [selected, setSelected] = useState<string[]>(() => {
    return value ? value.split(",").map((s) => s.trim()).filter(Boolean) : [];
  });

  // Default to first category (Chef De Partie) matching Reference Image 1
  const [activeCategory, setActiveCategory] = useState<DesignationCategory>(
    DESIGNATION_CATEGORIES[0],
  );

  const [inputText, setInputText] = useState("");
  const [isOpen, setIsOpen] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popupInputRef = useRef<HTMLInputElement>(null);

  // Synchronize when external reset occurs
  useEffect(() => {
    if (!value && selected.length > 0) {
      setSelected([]);
      setInputText("");
    }
  }, [value]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Focus popup input when opened
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        popupInputRef.current?.focus();
      }, 50);
    }
  }, [isOpen]);

  const syncUpstream = (next: string[]) => {
    onChange(next.join(", "));
  };

  const toggleItem = (name: string) => {
    let next: string[];
    const exists = selected.some((s) => s.toLowerCase() === name.toLowerCase());
    if (exists) {
      next = selected.filter((s) => s.toLowerCase() !== name.toLowerCase());
    } else {
      next = [...selected, name];
    }
    setSelected(next);
    syncUpstream(next);
  };

  const toggleSelectAll = (cat: DesignationCategory) => {
    const isAllSelected =
      cat.subcategories.length > 0 &&
      cat.subcategories.every((sub) =>
        selected.some((s) => s.toLowerCase() === sub.toLowerCase()),
      );

    let next: string[];
    if (isAllSelected) {
      next = selected.filter(
        (s) =>
          !cat.subcategories.some((sub) => sub.toLowerCase() === s.toLowerCase()),
      );
    } else {
      const toAdd = cat.subcategories.filter(
        (sub) => !selected.some((s) => s.toLowerCase() === sub.toLowerCase()),
      );
      next = [...selected, ...toAdd];
    }
    setSelected(next);
    syncUpstream(next);
  };

  const removeChip = (label: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const next = selected.filter((s) => s.toLowerCase() !== label.toLowerCase());
    setSelected(next);
    syncUpstream(next);
    inputRef.current?.focus();
  };

  const clearAll = (e: React.MouseEvent) => {
    e.stopPropagation();
    setSelected([]);
    setInputText("");
    syncUpstream([]);
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      const trimmed = inputText.trim();
      if (trimmed) {
        if (!selected.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
          const next = [...selected, trimmed];
          setSelected(next);
          syncUpstream(next);
        }
        setInputText("");
      }
    } else if (e.key === "Backspace" && !inputText && selected.length > 0) {
      const next = selected.slice(0, selected.length - 1);
      setSelected(next);
      syncUpstream(next);
    } else if (e.key === "Escape") {
      setIsOpen(false);
    }
  };

  // Filter categories and subcategories by search input
  const clean = inputText.trim().toLowerCase();
  const filteredCategories = clean
    ? DESIGNATION_CATEGORIES.filter(
        (cat) =>
          cat.name.toLowerCase().includes(clean) ||
          cat.subcategories.some((sub) => sub.toLowerCase().includes(clean)),
      )
    : DESIGNATION_CATEGORIES;

  const currentCategory =
    filteredCategories.find((c) => c.id === activeCategory.id) ||
    filteredCategories[0] ||
    activeCategory;

  const isAllSelected =
    Boolean(currentCategory) &&
    currentCategory.subcategories.length > 0 &&
    currentCategory.subcategories.every((sub) =>
      selected.some((s) => s.toLowerCase() === sub.toLowerCase()),
    );

  return (
    <div ref={containerRef} className="r-designation-selector-wrap">
      {/* Main Input Bar */}
      <div
        className="r-designation-input-bar"
        onClick={() => {
          setIsOpen(true);
        }}
      >
        <Search size={16} className="r-designation-icon" />

        {selected.map((item) => (
          <span key={item} className="r-designation-chip">
            <span>{item}</span>
            <button
              type="button"
              onClick={(e) => removeChip(item, e)}
              aria-label={`Remove ${item}`}
            >
              <X size={12} />
            </button>
          </span>
        ))}

        <input
          ref={inputRef}
          type="text"
          value={inputText}
          onChange={(e) => {
            setInputText(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={selected.length === 0 ? placeholder : "Add designation"}
          className="r-designation-input"
        />

        {(selected.length > 0 || inputText) && (
          <button
            type="button"
            onClick={clearAll}
            aria-label="Clear all designations"
            className="r-find-keywords-clear"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {/* Floating Modal Popup matching Reference Image 1 */}
      {isOpen && (
        <div className="r-designation-modal-popup">
          <div className="r-designation-modal-header">
            <span className="r-designation-modal-title">Designation</span>
            <button
              type="button"
              className="r-designation-modal-close"
              onClick={() => setIsOpen(false)}
              aria-label="Close designation dropdown"
            >
              <X size={16} />
            </button>
          </div>

          <div className="r-designation-modal-search">
            <Search size={15} color="#64748b" style={{ marginRight: 6, flexShrink: 0 }} />
            <input
              ref={popupInputRef}
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Search designation"
            />
            {inputText && (
              <button
                type="button"
                onClick={() => setInputText("")}
                className="r-find-keywords-clear"
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="r-designation-modal-grid">
            {/* Left Column: Categories */}
            <div className="r-designation-modal-col">
              {filteredCategories.map((cat) => {
                const isActive = currentCategory.id === cat.id;
                return (
                  <div
                    key={cat.id}
                    onClick={() => setActiveCategory(cat)}
                    className={`r-designation-modal-cat-item ${isActive ? "active" : ""}`}
                  >
                    <span>
                      {cat.name} ({cat.count || cat.subcategories.length})
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Right Column: Subcategories with checkboxes */}
            <div className="r-designation-modal-col">
              {currentCategory && currentCategory.subcategories.length > 0 && (
                <label className="r-designation-check-row" style={{ fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={isAllSelected}
                    onChange={() => toggleSelectAll(currentCategory)}
                  />
                  <span>Select All</span>
                </label>
              )}

              {currentCategory &&
                currentCategory.subcategories.map((sub) => {
                  const isChecked = selected.some(
                    (s) => s.toLowerCase() === sub.toLowerCase(),
                  );
                  return (
                    <label key={sub} className="r-designation-check-row">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleItem(sub)}
                      />
                      <span>{sub}</span>
                    </label>
                  );
                })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
