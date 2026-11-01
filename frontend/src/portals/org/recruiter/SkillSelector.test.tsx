import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { SkillSelector } from "./SkillSelector";

afterEach(cleanup);

describe("SkillSelector Component", () => {
  it("renders with placeholder and empty chips", () => {
    const onChange = vi.fn();
    render(<SkillSelector onChange={onChange} placeholder="React, TypeScript" />);

    expect(screen.getByPlaceholderText("React, TypeScript")).toBeTruthy();
  });

  it("opens dropdown and filters skills when typing", () => {
    const onChange = vi.fn();
    render(<SkillSelector onChange={onChange} />);

    const input = screen.getByPlaceholderText("React, TypeScript");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "python" } });

    // Suggestion for Python should appear in dropdown
    const option = screen.getByText(/python/i);
    expect(option).toBeTruthy();

    fireEvent.click(option);
    expect(onChange).toHaveBeenCalledWith(expect.stringMatching(/python/i));
  });

  it("supports multiple skills as chips and removes them", () => {
    const onChange = vi.fn();
    render(<SkillSelector value="React, Node.js" onChange={onChange} />);

    expect(screen.getByText("React")).toBeTruthy();
    expect(screen.getByText("Node.js")).toBeTruthy();

    const removeReactBtn = screen.getByLabelText("Remove React");
    fireEvent.click(removeReactBtn);

    expect(onChange).toHaveBeenCalledWith("Node.js");
  });

  it("adds custom skill on Enter", () => {
    const onChange = vi.fn();
    render(<SkillSelector onChange={onChange} />);

    const input = screen.getByPlaceholderText("React, TypeScript");
    fireEvent.change(input, { target: { value: "CustomSkill123" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onChange).toHaveBeenCalledWith("CustomSkill123");
  });

  it("selects a skill on mousedown/click from dropdown", () => {
    const onChange = vi.fn();
    render(<SkillSelector onChange={onChange} />);

    const input = screen.getByPlaceholderText("React, TypeScript");
    fireEvent.focus(input);

    // SAP should be in the default list
    const sapOption = screen.getByText("SAP");
    expect(sapOption).toBeTruthy();

    fireEvent.mouseDown(sapOption);
    expect(onChange).toHaveBeenCalledWith("SAP");
  });
});
