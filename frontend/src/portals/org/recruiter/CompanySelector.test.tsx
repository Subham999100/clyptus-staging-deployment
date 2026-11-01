import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { CompanySelector } from "./CompanySelector";

afterEach(cleanup);

describe("CompanySelector Component", () => {
  it("renders with placeholder and opens popup on focus", () => {
    const onChange = vi.fn();
    render(<CompanySelector onChange={onChange} />);

    const input = screen.getByPlaceholderText("Enter company name");
    expect(input).toBeTruthy();

    fireEvent.focus(input);

    // Modal popup should open matching Reference Image 1
    expect(screen.getByText("Company")).toBeTruthy();
    expect(screen.getByText("Google")).toBeTruthy();
    expect(screen.getByText("Microsoft")).toBeTruthy();
    expect(screen.getByText("Amazon")).toBeTruthy();
  });

  it("filters companies when typing 'inf' matching Reference Image 1", () => {
    const onChange = vi.fn();
    render(<CompanySelector onChange={onChange} />);

    const input = screen.getByPlaceholderText("Enter company name");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "inf" } });

    // Matching companies from Reference Image 1
    expect(screen.getByText("INF Systems")).toBeTruthy();
    expect(screen.getByText("The Inf")).toBeTruthy();
    expect(screen.getByText("INF Robotics")).toBeTruthy();
    expect(screen.getByText("Label Inf")).toBeTruthy();
    expect(screen.getByText("INF-Care")).toBeTruthy();

    // Clicking checkbox should toggle company and call onChange
    const infSystemsCb = screen.getAllByRole("checkbox").find(
      (cb) => cb.closest("label")?.textContent?.includes("INF Systems"),
    );
    expect(infSystemsCb).toBeTruthy();

    if (infSystemsCb) {
      fireEvent.click(infSystemsCb);
      expect(onChange).toHaveBeenCalledWith("INF Systems");
    }
  });

  it("supports multiple selections", () => {
    const onChange = vi.fn();
    render(<CompanySelector value="INF Systems" onChange={onChange} />);

    const input = screen.getByPlaceholderText("Add company");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "inf" } });

    const theInfCb = screen.getAllByRole("checkbox").find(
      (cb) => cb.closest("label")?.textContent?.includes("The Inf"),
    );
    expect(theInfCb).toBeTruthy();

    if (theInfCb) {
      fireEvent.click(theInfCb);
      expect(onChange).toHaveBeenCalledWith("INF Systems, The Inf");
    }
  });
});
