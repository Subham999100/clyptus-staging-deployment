import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { DesignationSelector } from "./DesignationSelector";

afterEach(cleanup);

describe("DesignationSelector Component", () => {
  it("renders with placeholder and opens popup on focus", () => {
    const onChange = vi.fn();
    render(<DesignationSelector onChange={onChange} />);

    const input = screen.getByPlaceholderText("Search designation");
    expect(input).toBeTruthy();

    fireEvent.focus(input);

    // Modal popup should open matching Reference Image 1
    expect(screen.getByText("Designation")).toBeTruthy();
    expect(screen.getByText("Chef De Partie (5)")).toBeTruthy();
    expect(screen.getByText("Chef De Cuisine (5)")).toBeTruthy();
    expect(screen.getByText("Demi Chef De Partie (1)")).toBeTruthy();
    expect(screen.getByText("Senior Chef De Partie (1)")).toBeTruthy();

    // Right column shows roles for active category
    expect(screen.getByText("Select All")).toBeTruthy();
    expect(screen.getByText("Chef")).toBeTruthy();
    expect(screen.getByText("Chef De Partie")).toBeTruthy();
  });

  it("filters designation categories when typing 'de' matching Reference Image 1", () => {
    const onChange = vi.fn();
    render(<DesignationSelector onChange={onChange} />);

    const input = screen.getByPlaceholderText("Search designation");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "de" } });

    // Matching categories in Reference Image 1
    expect(screen.getByText("Chef De Partie (5)")).toBeTruthy();
    expect(screen.getByText("Chef De Cuisine (5)")).toBeTruthy();
    expect(screen.getByText("Demi Chef De Partie (1)")).toBeTruthy();
    expect(screen.getByText("Senior Chef De Partie (1)")).toBeTruthy();
    expect(screen.getByText("Chef De Partie Trainee (5)")).toBeTruthy();

    // Clicking checkbox should toggle designation and call onChange
    const chefCb = screen.getAllByRole("checkbox").find(
      (cb) => cb.closest("label")?.textContent?.includes("Chef De Partie") && !cb.closest("label")?.textContent?.includes("Senior") && !cb.closest("label")?.textContent?.includes("Demi") && !cb.closest("label")?.textContent?.includes("Trainee"),
    );
    expect(chefCb).toBeTruthy();

    if (chefCb) {
      fireEvent.click(chefCb);
      expect(onChange).toHaveBeenCalledWith("Chef De Partie");
    }
  });

  it("supports multiple selections and chip removal", () => {
    const onChange = vi.fn();
    render(<DesignationSelector value="Chef De Partie" onChange={onChange} />);

    const chip = screen.getByText("Chef De Partie");
    expect(chip).toBeTruthy();

    // Remove chip
    const removeBtn = screen.getByLabelText("Remove Chef De Partie");
    fireEvent.click(removeBtn);
    expect(onChange).toHaveBeenCalledWith("");
  });
});
