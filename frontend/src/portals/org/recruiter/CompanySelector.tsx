import React, { useState, useRef, useEffect } from "react";
import { Search, X } from "lucide-react";
import { POPULAR_COMPANIES } from "./companies-data";

interface CompanySelectorProps {
  value?: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export function CompanySelector({
  value = "",
  onChange,
  placeholder = "Enter company name",
}: CompanySelectorProps) {
  const [selected, setSelected] = useState<string[]>(() => {
    return value ? value.split(",").map((s) => s.trim()).filter(Boolean) : [];
  });

  const [inputText, setInputText] = useState("");
  const [isOpen, setIsOpen] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popupInputRef = useRef<HTMLInputElement>(null);

  // Sync external resets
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

  // Focus popup input when popup opens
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

  const toggleCompany = (companyName: string) => {
    const trimmed = companyName.trim();
    if (!trimmed) return;
    let next: string[];
    const exists = selected.some((s) => s.toLowerCase() === trimmed.toLowerCase());
    if (exists) {
      next = selected.filter((s) => s.toLowerCase() !== trimmed.toLowerCase());
    } else {
      next = [...selected, trimmed];
    }
    setSelected(next);
    syncUpstream(next);
  };

  const removeCompany = (companyName: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const next = selected.filter((s) => s.toLowerCase() !== companyName.toLowerCase());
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

  const clean = inputText.trim().toLowerCase();
  const filteredCompanies = clean
    ? POPULAR_COMPANIES.filter((c) => c.toLowerCase().includes(clean))
    : POPULAR_COMPANIES.slice(0, 30);

  const exactMatchExists = clean
    ? POPULAR_COMPANIES.some((c) => c.toLowerCase() === clean)
    : false;

  return (
    <div ref={containerRef} className="r-company-selector-wrap">
      {/* Main Input Bar */}
      <div
        className="r-company-input-bar"
        onClick={() => {
          setIsOpen(true);
        }}
      >
        <Search size={16} className="r-company-icon" />

        {selected.map((company) => (
          <span key={company} className="r-company-chip">
            <span>{company}</span>
            <button
              type="button"
              onClick={(e) => removeCompany(company, e)}
              aria-label={`Remove ${company}`}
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
          placeholder={selected.length === 0 ? placeholder : "Add company"}
          className="r-company-input"
        />

        {(selected.length > 0 || inputText) && (
          <button
            type="button"
            onClick={clearAll}
            aria-label="Clear all companies"
            className="r-find-keywords-clear"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {/* Floating Modal Popup matching Reference Image 1 */}
      {isOpen && (
        <div className="r-company-modal-popup">
          <div className="r-company-modal-header">
            <span className="r-company-modal-title">Company</span>
            <button
              type="button"
              className="r-company-modal-close"
              onClick={() => setIsOpen(false)}
              aria-label="Close company dropdown"
            >
              <X size={16} />
            </button>
          </div>

          <div className="r-company-modal-search">
            <Search size={15} color="#64748b" style={{ marginRight: 6, flexShrink: 0 }} />
            <input
              ref={popupInputRef}
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Enter company name"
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

          <div className="r-company-modal-list">
            {filteredCompanies.map((comp) => {
              const isChecked = selected.some(
                (s) => s.toLowerCase() === comp.toLowerCase(),
              );
              return (
                <label key={comp} className="r-company-check-row">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => toggleCompany(comp)}
                  />
                  <span>{comp}</span>
                </label>
              );
            })}

            {/* Custom add company option */}
            {clean && !exactMatchExists && (
              <label
                className="r-company-check-row"
                style={{ color: "#7c3aed", fontWeight: 500 }}
              >
                <input
                  type="checkbox"
                  checked={selected.some(
                    (s) => s.toLowerCase() === inputText.trim().toLowerCase(),
                  )}
                  onChange={() => toggleCompany(inputText.trim())}
                />
                <span>+ Add "{inputText.trim()}"</span>
              </label>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
