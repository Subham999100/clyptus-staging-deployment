import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { LocationSelector } from "./LocationSelector";

afterEach(cleanup);

describe("LocationSelector Component", () => {
  it("renders with placeholder and toggle", () => {
    const onChange = vi.fn();
    render(<LocationSelector onChange={onChange} />);

    expect(screen.getByPlaceholderText("Enter location")).toBeTruthy();
    expect(screen.getByText("Include relocating candidates")).toBeTruthy();
  });

  it("opens modal on focus/input and filters locations by letter 'hy'", () => {
    const onChange = vi.fn();
    render(<LocationSelector onChange={onChange} />);

    const input = screen.getByPlaceholderText("Enter location");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "hy" } });

    // Dropdown modal should be visible
    expect(screen.getByText("In Top Cities (1)")).toBeTruthy();
    expect(screen.getByText("States and Regions")).toBeTruthy();
    expect(screen.getByText("Select All")).toBeTruthy();

    // Find checkbox next to Hyderabad
    const checkboxes = screen.getAllByRole("checkbox");
    const hyderabadCheckbox = checkboxes.find(
      (cb) => cb.closest("label")?.textContent?.includes("Hyderabad"),
    );
    expect(hyderabadCheckbox).toBeTruthy();

    if (hyderabadCheckbox) {
      fireEvent.click(hyderabadCheckbox);
      expect(onChange).toHaveBeenCalledWith("Hyderabad", "Hyderabad");
    }
  });

  it("selects a city by checking it in the modal", () => {
    const onChange = vi.fn();
    render(<LocationSelector onChange={onChange} />);

    const input = screen.getByPlaceholderText("Enter location");
    fireEvent.focus(input);

    const checkboxes = screen.getAllByRole("checkbox");
    const bengaluruCheckbox = checkboxes.find(
      (cb) => cb.closest("label")?.textContent?.includes("Bengaluru"),
    );
    expect(bengaluruCheckbox).toBeTruthy();

    if (bengaluruCheckbox) {
      fireEvent.click(bengaluruCheckbox);
      expect(onChange).toHaveBeenCalledWith("Bengaluru", "Bengaluru");
    }
  });
});
