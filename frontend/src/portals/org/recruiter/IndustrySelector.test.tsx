import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { IndustrySelector } from "./IndustrySelector";

afterEach(cleanup);

describe("IndustrySelector Component", () => {
  it("renders with placeholder and opens popup on focus", () => {
    const onChange = vi.fn();
    render(<IndustrySelector onChange={onChange} />);

    const input = screen.getByPlaceholderText("Enter industry");
    expect(input).toBeTruthy();

    fireEvent.focus(input);

    // Modal popup should open matching Reference Image 1
    expect(screen.getByText("Industry")).toBeTruthy();
    expect(screen.getByText("BPM / ITES (2)")).toBeTruthy();
    expect(screen.getByText("IT Services & Consulting (1)")).toBeTruthy();
    expect(screen.getByText("Software Product (5)")).toBeTruthy();
    expect(screen.getByText("Technology (13)")).toBeTruthy();
    expect(screen.getByText("Select All")).toBeTruthy();
    expect(screen.getByText("Analytics / KPO / Research")).toBeTruthy();
    expect(screen.getByText("BPM / BPO")).toBeTruthy();
  });

  it("selects a subcategory when clicked and calls onChange", () => {
    const onChange = vi.fn();
    render(<IndustrySelector onChange={onChange} />);

    const input = screen.getByPlaceholderText("Enter industry");
    fireEvent.focus(input);

    const analyticsCheckbox = screen.getAllByRole("checkbox").find(
      (cb) => cb.closest("label")?.textContent?.includes("Analytics / KPO / Research"),
    );
    expect(analyticsCheckbox).toBeTruthy();

    if (analyticsCheckbox) {
      fireEvent.click(analyticsCheckbox);
      expect(onChange).toHaveBeenCalledWith("Analytics / KPO / Research");
    }
  });

  it("switches category and displays its subcategories", () => {
    const onChange = vi.fn();
    render(<IndustrySelector onChange={onChange} />);

    const input = screen.getByPlaceholderText("Enter industry");
    fireEvent.focus(input);

    const softwareProductCategory = screen.getByText("Software Product (5)");
    fireEvent.click(softwareProductCategory);

    // Subcategories for Software Product should now appear
    expect(screen.getByText("Enterprise Software")).toBeTruthy();
    expect(screen.getByText("SaaS / Cloud Software")).toBeTruthy();
  });
});
