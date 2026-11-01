import React, { useState, useRef, useEffect } from "react";
import { Search, Star, X } from "lucide-react";
import { POPULAR_SKILLS, filterAndRankSkills } from "./skills-data";

export interface SkillChip {
  id: string;
  label: string;
  starred: boolean;
}

interface KeywordChipInputProps {
  value?: string;
  skillsValue?: string;
  mandatorySkillsValue?: string;
  onChange: (search: string, skills: string, mandatorySkills: string) => void;
  placeholder?: string;
}

export function KeywordChipInput({
  value = "",
  skillsValue = "",
  mandatorySkillsValue = "",
  onChange,
  placeholder = "Enter keywords like Skills and Job Title",
}: KeywordChipInputProps) {
  // Initialize chips from mandatorySkillsValue and skillsValue
  const [chips, setChips] = useState<SkillChip[]>(() => {
    const list: SkillChip[] = [];
    const starredSet = new Set(
      mandatorySkillsValue
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    );
    const optionalSet = new Set(
      skillsValue
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    );

    starredSet.forEach((label) => {
      list.push({ id: `chip-${label}-${Math.random()}`, label, starred: true });
    });
    optionalSet.forEach((label) => {
      if (!starredSet.has(label)) {
        list.push({ id: `chip-${label}-${Math.random()}`, label, starred: false });
      }
    });
    return list;
  });

  const [inputText, setInputText] = useState(() => {
    if (!skillsValue && !mandatorySkillsValue && value) {
      return value;
    }
    return "";
  });
  const [isOpen, setIsOpen] = useState(false);
  const [starToastId, setStarToastId] = useState<string | null>(null);
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Synchronize upstream state when chips or inputText change
  const syncValues = (nextChips: SkillChip[], nextInput: string) => {
    const starred = nextChips.filter((c) => c.starred).map((c) => c.label);
    const optional = nextChips.filter((c) => !c.starred).map((c) => c.label);
    const chipLabels = nextChips.map((c) => c.label);

    const mandatoryStr = starred.join(",");
    const skillsStr = optional.join(",");
    
    // If there are chips, search contains all chip labels plus any pending typed text
    // If there are no chips, search contains just the typed text (for raw boolean/text queries)
    let searchStr = "";
    if (chipLabels.length > 0) {
      searchStr = [...chipLabels, ...(nextInput.trim() ? [nextInput.trim()] : [])].join(" ");
    } else {
      searchStr = nextInput;
    }

    onChange(searchStr, skillsStr, mandatoryStr);
  };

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

  // Synchronize when external reset occurs (e.g. Clear all button)
  useEffect(() => {
    if (!value && !skillsValue && !mandatorySkillsValue && chips.length > 0) {
      setChips([]);
      setInputText("");
    }
  }, [value, skillsValue, mandatorySkillsValue]);

  // Filter and rank skills based on user typing
  const cleanInput = inputText.trim();
  const filteredSkills = cleanInput
    ? filterAndRankSkills(
        cleanInput,
        chips.map((c) => c.label),
      )
    : [];

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInputText(val);
    if (val.trim()) {
      setIsOpen(true);
    } else {
      setIsOpen(false);
    }
    syncValues(chips, val);
  };

  const addChip = (label: string) => {
    const trimmed = label.trim();
    if (!trimmed) return;
    if (chips.some((c) => c.label.toLowerCase() === trimmed.toLowerCase())) {
      setInputText("");
      setIsOpen(false);
      return;
    }
    const newChip: SkillChip = {
      id: `chip-${trimmed}-${Date.now()}`,
      label: trimmed,
      starred: false,
    };
    const next = [...chips, newChip];
    setChips(next);
    setInputText("");
    setIsOpen(false);
    syncValues(next, "");
    inputRef.current?.focus();
  };

  const removeChip = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const next = chips.filter((c) => c.id !== id);
    setChips(next);
    syncValues(next, inputText);
    inputRef.current?.focus();
  };

  const toggleStar = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    let isNowStarred = false;
    const next = chips.map((c) => {
      if (c.id === id) {
        const nextStarred = !c.starred;
        if (nextStarred) isNowStarred = true;
        return { ...c, starred: nextStarred };
      }
      return c;
    });

    setChips(next);
    syncValues(next, inputText);

    // If marked as star, display "Marked as star" toast that disappears after 1.5s
    if (isNowStarred) {
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
      setStarToastId(id);
      toastTimeoutRef.current = setTimeout(() => {
        setStarToastId(null);
      }, 1500);
    } else {
      if (starToastId === id) setStarToastId(null);
    }
  };

  const clearAll = (e: React.MouseEvent) => {
    e.stopPropagation();
    setChips([]);
    setInputText("");
    setIsOpen(false);
    syncValues([], "");
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      if (filteredSkills.length > 0 && isOpen) {
        addChip(filteredSkills[0]);
      } else if (inputText.trim()) {
        addChip(inputText);
      }
    } else if (e.key === "Backspace" && !inputText && chips.length > 0) {
      removeChip(chips[chips.length - 1].id);
    } else if (e.key === "Escape") {
      setIsOpen(false);
    }
  };

  return (
    <div ref={containerRef} style={{ position: "relative", width: "100%" }}>
      <div
        onClick={() => inputRef.current?.focus()}
        style={{
          minHeight: "45px",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "6px",
          padding: "6px 40px 6px 38px",
          border: "1px solid var(--r-border)",
          borderRadius: "4px",
          background: "var(--r-surface, #ffffff)",
          cursor: "text",
          position: "relative",
        }}
      >
        <Search
          size={18}
          style={{
            position: "absolute",
            left: "12px",
            top: "50%",
            transform: "translateY(-50%)",
            color: "var(--r-muted)",
            pointerEvents: "none",
          }}
        />

        {chips.map((chip) => (
          <div
            key={chip.id}
            style={{
              position: "relative",
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              background: "#f3e8ff",
              border: "1px solid #d8b4fe",
              borderRadius: "16px",
              padding: "2px 8px 2px 6px",
              fontSize: "13px",
              color: "#374151",
              fontWeight: 500,
            }}
          >
            {/* Star button */}
            <button
              type="button"
              onClick={(e) => toggleStar(chip.id, e)}
              aria-label={chip.starred ? "Starred mandatory skill" : "Mark skill as starred"}
              title={chip.starred ? "Mandatory skill (Starred)" : "Click to mark as mandatory"}
              style={{
                background: "none",
                border: "none",
                padding: 0,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                color: chip.starred ? "#9333ea" : "#9ca3af",
              }}
            >
              <Star
                size={14}
                fill={chip.starred ? "#9333ea" : "none"}
                color={chip.starred ? "#9333ea" : "#6b7280"}
                strokeWidth={chip.starred ? 1.5 : 2}
              />
            </button>

            <span>{chip.label}</span>

            {/* Remove chip button */}
            <button
              type="button"
              onClick={(e) => removeChip(chip.id, e)}
              aria-label={`Remove ${chip.label}`}
              style={{
                background: "none",
                border: "none",
                padding: 0,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                color: "#9ca3af",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = "#4b5563")}
              onMouseLeave={(e) => (e.currentTarget.style.color = "#9ca3af")}
            >
              <X size={13} />
            </button>

            {/* Toast popup when marked as star */}
            {starToastId === chip.id && (
              <div
                style={{
                  position: "absolute",
                  bottom: "calc(100% + 7px)",
                  left: "50%",
                  transform: "translateX(-50%)",
                  background: "#1e1b4b",
                  color: "#ffffff",
                  padding: "4px 9px",
                  borderRadius: "4px",
                  fontSize: "11px",
                  fontWeight: 500,
                  whiteSpace: "nowrap",
                  zIndex: 100,
                  boxShadow: "0 4px 12px rgba(0,0,0,0.2)",
                  pointerEvents: "none",
                }}
              >
                Marked as star
                <div
                  style={{
                    position: "absolute",
                    top: "100%",
                    left: "50%",
                    transform: "translateX(-50%)",
                    borderWidth: "4px",
                    borderStyle: "solid",
                    borderColor: "#1e1b4b transparent transparent transparent",
                  }}
                />
              </div>
            )}
          </div>
        ))}

        <input
          ref={inputRef}
          type="text"
          aria-label="Keywords: skills or job title"
          value={inputText}
          onChange={handleInputChange}
          onFocus={() => {
            if (inputText.trim()) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={chips.length === 0 ? placeholder : ""}
          style={{
            flex: 1,
            minWidth: "120px",
            border: "none",
            outline: "none",
            background: "transparent",
            fontSize: "14px",
            color: "var(--r-text)",
            padding: "4px 0",
          }}
        />

        {/* Clear all icon on the right */}
        {(chips.length > 0 || inputText) && (
          <button
            type="button"
            onClick={clearAll}
            aria-label="Clear all keywords"
            title="Clear all"
            style={{
              position: "absolute",
              right: "12px",
              top: "50%",
              transform: "translateY(-50%)",
              background: "none",
              border: "none",
              color: "var(--r-muted)",
              cursor: "pointer",
              padding: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
            onMouseEnter={(e) => (e.currentTarget.style.color = "var(--r-text)")}
            onMouseLeave={(e) => (e.currentTarget.style.color = "var(--r-muted)")}
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Autocomplete dropdown popup */}
      {isOpen && cleanInput && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            right: 0,
            background: "#ffffff",
            border: "1px solid var(--r-border, #e5e7eb)",
            borderRadius: "6px",
            boxShadow: "0 8px 24px rgba(0, 0, 0, 0.12)",
            maxHeight: "260px",
            overflowY: "auto",
            zIndex: 60,
          }}
        >
          {filteredSkills.length > 0 ? (
            filteredSkills.map((skill, index) => (
              <div
                key={skill}
                onMouseDown={(e) => {
                  e.preventDefault();
                  addChip(skill);
                }}
                style={{
                  padding: "10px 16px",
                  fontSize: "14px",
                  color: "#1f2937",
                  cursor: "pointer",
                  background: index === 0 ? "#f1f5f9" : "transparent",
                  borderBottom: "1px solid #f3f4f6",
                  transition: "background 0.15s ease",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "#f5f3ff";
                  e.currentTarget.style.color = "#7c3aed";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = index === 0 ? "#f1f5f9" : "transparent";
                  e.currentTarget.style.color = "#1f2937";
                }}
              >
                {skill}
              </div>
            ))
          ) : (
            <div
              onMouseDown={(e) => {
                e.preventDefault();
                addChip(inputText);
              }}
              style={{
                padding: "12px 16px",
                fontSize: "13px",
                color: "#6b7280",
                cursor: "pointer",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "#f5f3ff")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
            >
              Add "{inputText}"
            </div>
          )}
        </div>
      )}
    </div>
  );
}
