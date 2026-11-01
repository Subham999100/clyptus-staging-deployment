import React from "react";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { ReportsPage } from "./ReportsPage";
import { api } from "../lib/api";
import { toast } from "../ui/toast";

vi.mock("../lib/api", () => ({
  api: {
    get: vi.fn(),
    download: vi.fn(),
  },
  errorMessage: (e: Error) => e.message,
}));

vi.mock("../lib/session", () => ({
  usePermissions: () => ({
    can: () => true,
    me: {
      user: { id: "u-1", name: "Priya Sharma", role: "RECRUITER" },
      organisation: { id: "org-1", name: "Acme Corp" },
    },
  }),
}));

vi.mock("../ui/toast", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
});

function mount(initialEntries = ["/org/reports?type=usage"]) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>
        <Routes>
          <Route path="/org/reports" element={<ReportsPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ReportsPage component", () => {
  it("renders Usage summary report with summary cards, mapped column headers and active badge", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      rows: [
        {
          Member: "Priya Sharma",
          "Login email": "priya@acme.com",
          "Account status": "Active",
          "Searches performed": 6,
          "Resume unlocks": 0,
          "Tokens debited": 0,
          "Tokens refunded": 0,
          "Net tokens": 0,
        },
      ],
      columns: [
        "Member",
        "Login email",
        "Account status",
        "Searches performed",
        "Resume unlocks",
        "Tokens debited",
        "Tokens refunded",
        "Net tokens",
      ],
      summary: {
        period: { resumeUnlocks: 0, debited: 0, refunded: 0, net: 0 },
        daily: { resumeUnlocks: 0, debited: 0, refunded: 0, net: 0 },
        monthly: { resumeUnlocks: 0, debited: 0, refunded: 0, net: 0 },
      },
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      scope: "Own activity",
      from: "2026-10-01",
      to: "2026-10-30",
      timeZone: "Asia/Kolkata",
      canExport: true,
    });

    mount(["/org/reports?type=usage&from=2026-10-01&to=2026-10-30"]);

    expect(await screen.findByText("Selected period")).toBeDefined();
    expect(screen.getByText("Usage summary report")).toBeDefined();

    // Verify column headers mapped
    expect(screen.getByRole("columnheader", { name: "Email" })).toBeDefined();
    expect(screen.getByRole("columnheader", { name: "Searches" })).toBeDefined();

    // Verify row data and badge
    expect(screen.getByText("Priya Sharma")).toBeDefined();
    expect(screen.getByText("priya@acme.com")).toBeDefined();
    const activeBadge = screen.getByText("Active");
    expect(activeBadge.className).toContain("r-badge-active");
  });

  it("omits Email column on-screen for Inventory consumption report and renders empty state when rows is empty", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      rows: [],
      columns: [
        "Date",
        "Member",
        "Email",
        "Feature",
        "Type",
        "Tokens",
        "Reference",
        "Reason",
      ],
      summary: {
        period: { resumeUnlocks: 0, debited: 0, refunded: 0, net: 0 },
        daily: { resumeUnlocks: 0, debited: 0, refunded: 0, net: 0 },
        monthly: { resumeUnlocks: 0, debited: 0, refunded: 0, net: 0 },
      },
      pagination: { page: 1, limit: 20, total: 0, totalPages: 1 },
      scope: "Own activity",
      from: "2026-10-01",
      to: "2026-10-30",
      timeZone: "Asia/Kolkata",
      canExport: true,
    });

    mount(["/org/reports?type=inventory&from=2026-10-01&to=2026-10-30"]);

    expect(await screen.findByText("No activity in this period")).toBeDefined();
    expect(screen.getByText("Try another date range or feature.")).toBeDefined();

    // Email column must NOT be present in table headers
    expect(screen.queryByRole("columnheader", { name: "Email" })).toBeNull();
    expect(screen.getByRole("columnheader", { name: "Date" })).toBeDefined();
    expect(screen.getByRole("columnheader", { name: "Feature" })).toBeDefined();
  });

  it("renders Job posting detailed report with copy Job ID button and PUBLISHED badge", async () => {
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    });

    vi.mocked(api.get).mockResolvedValueOnce({
      rows: [
        {
          "Job ID": "fcafe766-1295-4adc-a84b-c065872e47f9",
          "Job title": "Senior React Developer",
          Location: "Bengaluru",
          Status: "PUBLISHED",
          Published: "2026-10-17T07:47:00.000Z",
          Openings: 2,
        },
      ],
      columns: ["Job ID", "Job title", "Location", "Status", "Published", "Openings"],
      summary: null,
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      scope: "Own activity",
      from: "2026-10-01",
      to: "2026-10-30",
      timeZone: "Asia/Kolkata",
      canExport: true,
    });

    mount(["/org/reports?type=jobs&from=2026-10-01&to=2026-10-30"]);

    expect(await screen.findByText("Senior React Developer")).toBeDefined();
    expect(screen.getByText("fcafe766-1295-4adc-a84b-c065872e47f9")).toBeDefined();

    const statusBadge = screen.getByText("PUBLISHED");
    expect(statusBadge.className).toContain("r-badge-published");

    // Copy Job ID
    const copyBtn = screen.getByRole("button", { name: "Copy Job ID" });
    fireEvent.click(copyBtn);

    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      "fcafe766-1295-4adc-a84b-c065872e47f9",
    );
    expect(toast.success).toHaveBeenCalledWith("Job ID copied to clipboard");
  });

  it("renders Interview report with formatted Mode and SCHEDULED badge", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      rows: [
        {
          Interview: "Technical interview",
          Candidate: "Neha Kapoor",
          Job: "Senior React Developer",
          Scheduled: "2026-10-29T07:47:00.000Z",
          Mode: "VIDEO",
          Status: "SCHEDULED",
        },
      ],
      columns: ["Interview", "Candidate", "Job", "Scheduled", "Mode", "Status"],
      summary: null,
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      scope: "Own activity",
      from: "2026-10-01",
      to: "2026-10-30",
      timeZone: "Asia/Kolkata",
      canExport: true,
    });

    mount(["/org/reports?type=interviews&from=2026-10-01&to=2026-10-30"]);

    expect(await screen.findByText("Technical interview")).toBeDefined();
    expect(screen.getByText("Neha Kapoor")).toBeDefined();
    expect(screen.getByText("Video")).toBeDefined();

    const scheduledBadge = screen.getByText("SCHEDULED");
    expect(scheduledBadge.className).toContain("r-badge-scheduled");
  });

  it("renders Offer report preserving all columns and status formatting", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      rows: [
        {
          Offer: "Frontend Lead Offer",
          Candidate: "Rohan Verma",
          Job: "Lead Frontend Engineer",
          Status: "ACCEPTED",
          Created: "2026-10-10T10:00:00.000Z",
          Sent: "2026-10-11T12:00:00.000Z",
        },
      ],
      columns: ["Offer", "Candidate", "Job", "Status", "Created", "Sent"],
      summary: null,
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      scope: "Own activity",
      from: "2026-10-01",
      to: "2026-10-30",
      timeZone: "Asia/Kolkata",
      canExport: true,
    });

    mount(["/org/reports?type=offers&from=2026-10-01&to=2026-10-30"]);

    expect(await screen.findByText("Frontend Lead Offer")).toBeDefined();
    expect(screen.getByText("Rohan Verma")).toBeDefined();

    const acceptedBadge = screen.getByText("ACCEPTED");
    expect(acceptedBadge.className).toContain("r-badge-active");
  });

  it("validates date range when user submits invalid range", async () => {
    vi.mocked(api.get).mockResolvedValue({
      rows: [],
      columns: ["Member"],
      summary: null,
      pagination: { page: 1, limit: 20, total: 0, totalPages: 1 },
      scope: "Own activity",
      from: "2026-10-01",
      to: "2026-10-30",
      timeZone: "Asia/Kolkata",
      canExport: true,
    });

    mount(["/org/reports?type=usage&from=2026-10-01&to=2026-10-30"]);
    expect(await screen.findByRole("heading", { name: "Reports" })).toBeDefined();

    const fromInput = screen.getByLabelText("From");
    const toInput = screen.getByLabelText("To");
    const form = fromInput.closest("form")!;

    // Case 1: From date after To date
    fireEvent.change(fromInput, { target: { value: "2026-11-05" } });
    fireEvent.change(toInput, { target: { value: "2026-10-05" } });
    fireEvent.submit(form);

    expect(toast.error).toHaveBeenCalledWith("From date cannot be after To date.");

    // Case 2: Range > 366 days
    fireEvent.change(fromInput, { target: { value: "2024-01-01" } });
    fireEvent.change(toInput, { target: { value: "2026-01-01" } });
    fireEvent.submit(form);

    expect(toast.error).toHaveBeenCalledWith("Date range cannot exceed 366 days.");
  });

  it("enforces dirty filter lock: disables download button and displays warning when draft differs from applied", async () => {
    vi.mocked(api.get).mockResolvedValue({
      rows: [
        {
          Member: "Priya Sharma",
          "Login email": "priya@acme.com",
          "Account status": "Active",
          "Searches performed": 6,
          "Resume unlocks": 0,
          "Tokens debited": 0,
          "Tokens refunded": 0,
          "Net tokens": 0,
        },
      ],
      columns: ["Member", "Login email", "Account status", "Searches performed", "Resume unlocks", "Tokens debited", "Tokens refunded", "Net tokens"],
      summary: null,
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      scope: "Own activity",
      from: "2026-10-01",
      to: "2026-10-30",
      timeZone: "Asia/Kolkata",
      canExport: true,
    });

    mount(["/org/reports?type=usage&from=2026-10-01&to=2026-10-30"]);

    // Wait for query to resolve
    expect(await screen.findByText("Priya Sharma")).toBeDefined();

    const downloadBtn = screen.getByRole("button", { name: /Download report/i });
    expect(downloadBtn.hasAttribute("disabled")).toBe(false);
    expect(screen.queryByText("Apply filters before downloading")).toBeNull();

    // Change From date
    const fromInput = screen.getByLabelText("From");
    fireEvent.change(fromInput, { target: { value: "2026-10-05" } });

    // Should now be dirty
    expect(screen.getByText("Apply filters before downloading")).toBeDefined();
    expect(downloadBtn.hasAttribute("disabled")).toBe(true);

    // Submitting form applies filters
    const form = fromInput.closest("form")!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(screen.queryByText("Apply filters before downloading")).toBeNull();
    });
  });
});
