import React, { useState, useRef, useEffect } from "react";
import { Search, X } from "lucide-react";
import {
  TOP_CITIES,
  ALL_LOCATIONS,
  STATES_AND_REGIONS,
  SUGGESTED_LOCATIONS,
} from "./locations-data";

interface LocationSelectorProps {
  value?: string;
  locationsValue?: string;
  includePreferred?: boolean;
  onToggleIncludePreferred?: (checked: boolean) => void;
  onChange: (location: string, locations: string) => void;
  placeholder?: string;
  hideToggle?: boolean;
}

export function LocationSelector({
  value = "",
  locationsValue = "",
  includePreferred = false,
  onToggleIncludePreferred,
  onChange,
  placeholder = "Enter location",
  hideToggle = false,
}: LocationSelectorProps) {
  // Initialize selected from locationsValue or value
  const [selected, setSelected] = useState<string[]>(() => {
    const fromMultiple = locationsValue
      ? locationsValue.split(",").map((s) => s.trim()).filter(Boolean)
      : [];
    if (fromMultiple.length > 0) return fromMultiple;
    return value ? value.split(",").map((s) => s.trim()).filter(Boolean) : [];
  });

  const [inputText, setInputText] = useState("");
  const [isOpen, setIsOpen] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popupInputRef = useRef<HTMLInputElement>(null);

  // Sync external changes (e.g., Clear All)
  useEffect(() => {
    if (!value && !locationsValue && selected.length > 0) {
      setSelected([]);
      setInputText("");
    }
  }, [value, locationsValue]);

  // Close dropdown when clicking outside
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
    const locationsStr = next.join(",");
    const locationStr = next.join(", ");
    onChange(locationStr, locationsStr);
  };

  const toggleLocation = (locName: string) => {
    let next: string[];
    const exists = selected.some((s) => s.toLowerCase() === locName.toLowerCase());
    if (exists) {
      next = selected.filter((s) => s.toLowerCase() !== locName.toLowerCase());
    } else {
      next = [...selected, locName];
    }
    setSelected(next);
    syncUpstream(next);
  };

  const removeLocation = (locName: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const next = selected.filter((s) => s.toLowerCase() !== locName.toLowerCase());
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

  // Filter lists based on input text
  const clean = inputText.trim().toLowerCase();

  const topCitiesMatching = clean
    ? TOP_CITIES.filter((c) => c.toLowerCase().includes(clean))
    : TOP_CITIES.slice(0, 6);

  const statesMatching = clean
    ? STATES_AND_REGIONS.filter((s) => s.name.toLowerCase().includes(clean)).length > 0
      ? STATES_AND_REGIONS.filter((s) => s.name.toLowerCase().includes(clean))
      : STATES_AND_REGIONS.slice(0, 4)
    : STATES_AND_REGIONS.slice(0, 4);

  // In cities matching: include exact or substring matches
  const citiesMatching = clean
    ? ALL_LOCATIONS.filter((c) => c.toLowerCase().includes(clean)).slice(0, 20)
    : ["Hyderabad", "Bengaluru", "Delhi", "Pune", "Trichy", "Shyamnagar", "Chennai", "Mumbai"];

  const allFilteredCitiesSelected =
    citiesMatching.length > 0 &&
    citiesMatching.every((c) =>
      selected.some((s) => s.toLowerCase() === c.toLowerCase()),
    );

  const toggleSelectAllFilteredCities = () => {
    if (allFilteredCitiesSelected) {
      const next = selected.filter(
        (s) => !citiesMatching.some((c) => c.toLowerCase() === s.toLowerCase()),
      );
      setSelected(next);
      syncUpstream(next);
    } else {
      const toAdd = citiesMatching.filter(
        (c) => !selected.some((s) => s.toLowerCase() === c.toLowerCase()),
      );
      const next = [...selected, ...toAdd];
      setSelected(next);
      syncUpstream(next);
    }
  };

  return (
    <div ref={containerRef} className="r-location-selector-wrap">
      {/* Main Location Input Bar */}
      <div
        className="r-location-input-bar"
        onClick={() => {
          setIsOpen(true);
        }}
      >
        <Search size={16} className="r-location-icon" />

        {selected.map((loc) => (
          <span key={loc} className="r-location-chip">
            <span>{loc}</span>
            <button
              type="button"
              onClick={(e) => removeLocation(loc, e)}
              aria-label={`Remove ${loc}`}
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
          onBlur={() => {
            const trimmed = inputText.trim();
            if (trimmed && !selected.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
              const next = [...selected, trimmed];
              setSelected(next);
              syncUpstream(next);
              setInputText("");
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder={selected.length === 0 ? placeholder : "Add location"}
          className="r-location-input"
        />

        {(selected.length > 0 || inputText) && (
          <button
            type="button"
            onClick={clearAll}
            aria-label="Clear all locations"
            className="r-find-keywords-clear"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {/* Toggle: Include relocating candidates matching Reference Image 2 */}
      {!hideToggle && (
        <div className="r-location-toggle-row">
          <label className="r-location-toggle-switch">
            <input
              type="checkbox"
              checked={includePreferred}
              onChange={(e) => onToggleIncludePreferred?.(e.target.checked)}
            />
            <span className="r-location-toggle-slider" />
          </label>
          <span className="r-location-toggle-text">Include relocating candidates</span>
        </div>
      )}

      {/* Floating Popup Modal matching Reference Image 1 */}
      {isOpen && (
        <div className="r-location-modal-popup" onClick={(e) => e.stopPropagation()}>
          <div className="r-location-modal-header">
            <span className="r-location-modal-title">Location</span>
            <button
              type="button"
              className="r-location-modal-close"
              onClick={() => setIsOpen(false)}
              aria-label="Close location dropdown"
            >
              <X size={16} />
            </button>
          </div>

          <div className="r-location-modal-search">
            <Search size={15} color="#64748b" style={{ marginRight: 6, flexShrink: 0 }} />
            <input
              ref={popupInputRef}
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onBlur={() => {
                const trimmed = inputText.trim();
                if (trimmed && !selected.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
                  const next = [...selected, trimmed];
                  setSelected(next);
                  syncUpstream(next);
                  setInputText("");
                }
              }}
              onKeyDown={handleKeyDown}
              placeholder="Enter location"
            />
            {inputText && (
              <button
                type="button"
                onClick={() => setInputText("")}
                className="r-find-keywords-clear"
                aria-label="Clear input"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="r-location-modal-grid">
            {/* Left Column: In Top Cities & States and Regions */}
            <div className="r-location-modal-col">
              <div className="r-location-col-title">
                In Top Cities ({topCitiesMatching.length})
              </div>
              {topCitiesMatching.map((city) => {
                const checked = selected.some(
                  (s) => s.toLowerCase() === city.toLowerCase(),
                );
                return (
                  <label key={city} className="r-location-check-row">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleLocation(city)}
                    />
                    <span>{city}</span>
                  </label>
                );
              })}

              <div className="r-location-col-title" style={{ marginTop: 12 }}>
                States and Regions
              </div>
              {statesMatching.map(({ name, count }) => {
                const checked = selected.some(
                  (s) => s.toLowerCase() === name.toLowerCase(),
                );
                return (
                  <label key={name} className="r-location-check-row">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleLocation(name)}
                    />
                    <span>
                      {name} ({count})
                    </span>
                  </label>
                );
              })}
            </div>

            {/* Right Column: Cities */}
            <div className="r-location-modal-col">
              <div className="r-location-col-title">Cities</div>
              {citiesMatching.length > 0 && (
                <label className="r-location-check-row" style={{ fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={allFilteredCitiesSelected}
                    onChange={toggleSelectAllFilteredCities}
                  />
                  <span>Select All</span>
                </label>
              )}
              {citiesMatching.map((city) => {
                const checked = selected.some(
                  (s) => s.toLowerCase() === city.toLowerCase(),
                );
                return (
                  <label key={city} className="r-location-check-row">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleLocation(city)}
                    />
                    <span>{city}</span>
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
