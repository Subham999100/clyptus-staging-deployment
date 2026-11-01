import React, { useState, useRef, useEffect } from "react";
import { Search, X, Check } from "lucide-react";
import { POPULAR_SKILLS, filterAndRankSkills } from "./skills-data";

interface SkillSelectorProps {
  value?: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export function SkillSelector({
  value = "",
  onChange,
  placeholder = "React, TypeScript",
}: SkillSelectorProps) {
  // Parse comma-separated value into an array of skills
  const [selected, setSelected] = useState<string[]>(() => {
    return value
      ? value
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
  });

  const [inputText, setInputText] = useState("");
  const [isOpen, setIsOpen] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Sync external changes (e.g. from AI generator or job load)
  useEffect(() => {
    const list = value
      ? value
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    setSelected(list);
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

  const syncUpstream = (next: string[]) => {
    onChange(next.join(", "));
  };

  const addSkill = (skillName: string) => {
    const trimmed = skillName.trim();
    if (!trimmed) return;
    if (selected.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      setInputText("");
      setIsOpen(false);
      return;
    }
    const next = [...selected, trimmed];
    setSelected(next);
    syncUpstream(next);
    setInputText("");
    setIsOpen(false);
  };

  const removeSkill = (skillName: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const next = selected.filter((s) => s.toLowerCase() !== skillName.toLowerCase());
    setSelected(next);
    syncUpstream(next);
    inputRef.current?.focus();
  };

  const clearAll = (e: React.MouseEvent) => {
    e.stopPropagation();
    setSelected([]);
    setInputText("");
    setIsOpen(false);
    syncUpstream([]);
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      if (filteredSkills.length > 0 && isOpen) {
        addSkill(filteredSkills[0]);
      } else if (inputText.trim()) {
        addSkill(inputText);
      }
    } else if (e.key === "Backspace" && !inputText && selected.length > 0) {
      removeSkill(selected[selected.length - 1]);
    } else if (e.key === "Escape") {
      setIsOpen(false);
    }
  };

  // Filter skills based on user typing
  const cleanInput = inputText.trim();
  const filteredSkills = cleanInput
    ? filterAndRankSkills(cleanInput, selected)
    : POPULAR_SKILLS.filter(
        (s) => !selected.some((sel) => sel.toLowerCase() === s.toLowerCase()),
      ).slice(0, 15);

  return (
    <div
      ref={containerRef}
      className="r-skill-selector-wrap"
      onClick={(e) => e.stopPropagation()}
      style={{ position: "relative", width: "100%" }}
    >
      <div
        className="r-skill-input-container"
        onClick={() => {
          setIsOpen(true);
          inputRef.current?.focus();
        }}
        style={{
          minHeight: "42px",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "6px",
          padding: "5px 36px 5px 34px",
          border: "1px solid #cbd5e1",
          borderRadius: "8px",
          background: "#ffffff",
          cursor: "text",
          position: "relative",
          transition: "border-color 0.15s ease, box-shadow 0.15s ease",
        }}
      >
        <Search
          size={16}
          style={{
            position: "absolute",
            left: "10px",
            top: "50%",
            transform: "translateY(-50%)",
            color: "#94a3b8",
            pointerEvents: "none",
          }}
        />

        {selected.map((skill) => (
          <span
            key={skill}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              background: "#f3e8ff",
              border: "1px solid #d8b4fe",
              borderRadius: "6px",
              padding: "2px 8px",
              fontSize: "12px",
              color: "#6b21a8",
              fontWeight: 500,
            }}
          >
            {skill}
            <button
              type="button"
              onClick={(e) => removeSkill(skill, e)}
              aria-label={`Remove ${skill}`}
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                padding: "1px",
                display: "inline-flex",
                alignItems: "center",
                color: "#9333ea",
                borderRadius: "50%",
              }}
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
            setTimeout(() => {
              const trimmed = inputText.trim();
              if (trimmed && !selected.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
                addSkill(trimmed);
              }
            }, 100);
          }}
          onKeyDown={handleKeyDown}
          placeholder={selected.length === 0 ? placeholder : "Add skill..."}
          style={{
            flex: 1,
            minWidth: "120px",
            border: "none",
            outline: "none",
            fontSize: "13px",
            color: "#1e293b",
            background: "transparent",
            padding: "3px 0",
          }}
        />

        {(selected.length > 0 || inputText) && (
          <button
            type="button"
            onClick={clearAll}
            aria-label="Clear all"
            style={{
              position: "absolute",
              right: "8px",
              top: "50%",
              transform: "translateY(-50%)",
              background: "none",
              border: "none",
              color: "#94a3b8",
              cursor: "pointer",
              padding: "3px",
              display: "flex",
              alignItems: "center",
            }}
          >
            <X size={14} />
          </button>
        )}
      </div>

      {isOpen && (
        <div
          className="r-skill-dropdown-menu"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => e.stopPropagation()}
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            right: 0,
            maxHeight: "240px",
            overflowY: "auto",
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "8px",
            boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)",
            zIndex: 60,
            padding: "4px",
          }}
        >
          {cleanInput &&
            !filteredSkills.some((s) => s.toLowerCase() === cleanInput.toLowerCase()) && (
              <div
                onMouseDown={(e) => {
                  e.preventDefault();
                  addSkill(cleanInput);
                }}
                onClick={() => addSkill(cleanInput)}
                style={{
                  padding: "8px 12px",
                  fontSize: "13px",
                  fontWeight: 500,
                  color: "#7c3aed",
                  cursor: "pointer",
                  borderRadius: "6px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  background: "#fbfbfe",
                }}
              >
                <span>Add &quot;<strong>{cleanInput}</strong>&quot;</span>
                <span style={{ fontSize: "11px", color: "#8b5cf6" }}>Press Enter</span>
              </div>
            )}

          {filteredSkills.map((skill) => {
            const isSelected = selected.some(
              (s) => s.toLowerCase() === skill.toLowerCase(),
            );
            return (
              <div
                key={skill}
                onMouseDown={(e) => {
                  e.preventDefault();
                  if (isSelected) {
                    removeSkill(skill);
                  } else {
                    addSkill(skill);
                  }
                }}
                onClick={() => {
                  if (isSelected) {
                    removeSkill(skill);
                  } else {
                    addSkill(skill);
                  }
                }}
                style={{
                  padding: "7px 12px",
                  fontSize: "13px",
                  color: isSelected ? "#7c3aed" : "#334155",
                  fontWeight: isSelected ? 600 : 400,
                  cursor: "pointer",
                  borderRadius: "6px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  background: isSelected ? "#f5f3ff" : "transparent",
                  transition: "background 0.12s ease",
                }}
                onMouseEnter={(e) => {
                  if (!isSelected) (e.currentTarget.style.background = "#f8fafc");
                }}
                onMouseLeave={(e) => {
                  if (!isSelected) (e.currentTarget.style.background = "transparent");
                }}
              >
                <span>{skill}</span>
                {isSelected && <Check size={14} color="#7c3aed" />}
              </div>
            );
          })}

          {filteredSkills.length === 0 && !cleanInput && (
            <div
              style={{
                padding: "12px",
                fontSize: "12px",
                color: "#94a3b8",
                textAlign: "center",
              }}
            >
              No suggestions available
            </div>
          )}
        </div>
      )}
    </div>
  );
}
