import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ResumeSection } from "./ResumeSection";
import { api } from "../lib/api";
import { apiClient } from "../../../services/api";

const pdfMock = vi.hoisted(() => ({
  loadedFiles: new WeakSet<object>(),
  makeBlob: (type: string) => ({ type, arrayBuffer: async () => new Uint8Array([37, 80, 68, 70]).buffer }),
}));
vi.mock("react-pdf", () => ({
  pdfjs: { GlobalWorkerOptions: { workerSrc: "" } },
  Document: ({ file, onLoadSuccess, children }: any) => {
    if (file && !pdfMock.loadedFiles.has(file)) {
      pdfMock.loadedFiles.add(file);
      setTimeout(() => onLoadSuccess?.({ numPages: 3 }), 0);
    }
    return React.createElement("div", { "data-testid": "pdf-document" }, children);
  },
  Page: ({ pageNumber }: { pageNumber: number }) =>
    React.createElement("div", { "data-testid": "pdf-page" }, `PDF page ${pageNumber}`),
}));

vi.mock("../../../services/api", () => ({
  apiClient: { get: vi.fn().mockResolvedValue({ data: pdfMock.makeBlob("application/pdf") }) },
}));
vi.mock("../lib/session", () => ({ usePermissions: () => ({ can: () => access.allowed }) }));
vi.mock("../lib/api", () => ({
  api: { download: vi.fn() },
  errorMessage: (e: Error) => e.message,
}));

URL.createObjectURL = vi.fn(() => "blob:test-resume");
URL.revokeObjectURL = vi.fn();
const access = vi.hoisted(() => ({ allowed: true }));
const candidate = { id: "c1", name: "Test Candidate", hasResume: true, contact: null, unlockCost: 2 };
const onUnlock = vi.fn();

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  access.allowed = true;
  onUnlock.mockReset();
});

function mount(overrides = {}, extraProps: { unlockError?: string; unlockPending?: boolean } = {}) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
      <ResumeSection
        candidate={{ ...candidate, ...overrides }}
        canUnlock
        unlockPending={extraProps.unlockPending ?? false}
        unlockError={extraProps.unlockError ?? ""}
        onUnlock={onUnlock}
      />
    </QueryClientProvider>,
  );
}

it("does not request private bytes before unlock and presents the combined unlock action", () => {
  mount();
  expect(apiClient.get).not.toHaveBeenCalled();
  const button = screen.getByRole("button", { name: "Unlock contact & resume · 2 tokens" });
  expect(screen.getByText("One-time unlock for your organisation. View and download again without another charge.")).toBeTruthy();
  fireEvent.click(button);
  expect(onUnlock).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId("pdf-document")).toBeNull();
});

it("renders original multipage PDFs with page navigation and a single app download control", async () => {
  const view = mount({
    contact: { email: "test@example.com", phone: null, resumeUrl: "private://r2/resumes/test.pdf", resumeText: "search only" },
  });
  expect(await screen.findByText("Page 1 of 3")).toBeTruthy();
  expect(screen.getByTestId("pdf-page").textContent).toBe("PDF page 1");
  fireEvent.click(screen.getByRole("button", { name: "Next page" }));
  expect(screen.getByText("Page 2 of 3")).toBeTruthy();
  expect(screen.getByTestId("pdf-page").textContent).toBe("PDF page 2");
  expect(screen.getAllByRole("button", { name: "Download resume" })).toHaveLength(1);
  expect(screen.queryByText("search only")).toBeNull();
  expect(view.container.querySelector("iframe")).toBeNull();
});

it("keeps the document locked after insufficient tokens", async () => {
  mount({}, { unlockError: "Insufficient tokens" });
  expect(screen.getByRole("alert").textContent).toContain("Insufficient tokens");
  expect(apiClient.get).not.toHaveBeenCalled();
});

it("shows an already unlocked resume without attempting another unlock", async () => {
  mount({ contact: { email: "test@example.com", phone: null, resumeUrl: null, resumeText: "search only" } });
  expect(await screen.findByTestId("pdf-document")).toBeTruthy();
  expect(onUnlock).not.toHaveBeenCalled();
});

it("places the app download action in the header and reports download failures", async () => {
  vi.mocked(api.download).mockRejectedValueOnce(new Error("Storage is unavailable"));
  const view = mount({ contact: { email: "test@example.com", phone: null, resumeUrl: "private://r2/resumes/test.pdf", resumeText: null } });
  const heading = screen.getByRole("heading", { name: "Attached resume" });
  const button = screen.getByRole("button", { name: "Download resume" });
  expect(heading.parentElement?.contains(button)).toBe(true);
  fireEvent.click(button);
  expect(await screen.findByRole("alert")).toHaveProperty("textContent", expect.stringContaining("Storage is unavailable"));
  expect(view.container.querySelector("iframe")).toBeNull();
});

it("shows a recoverable preview error and retries the authenticated request", async () => {
  vi.mocked(apiClient.get).mockRejectedValueOnce(new Error("Preview unavailable"));
  mount({ contact: { email: "test@example.com", phone: null, resumeUrl: "private://r2/resumes/test.pdf", resumeText: null } });
  expect(await screen.findByText("Preview unavailable")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Retry preview" }));
  expect(await screen.findByText("Page 1 of 3")).toBeTruthy();
});

it("keeps download available when an original DOC/DOCX has no inline preview", async () => {
  vi.mocked(apiClient.get).mockResolvedValueOnce({ data: pdfMock.makeBlob("application/vnd.openxmlformats-officedocument.wordprocessingml.document") } as any);
  mount({ contact: { email: "test@example.com", phone: null, resumeUrl: "private://r2/resumes/test.docx", resumeText: null } });
  expect(await screen.findByText("Preview available for PDF files. Download the original DOC/DOCX file below.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Download resume" })).toBeTruthy();
  expect(screen.queryByTestId("pdf-document")).toBeNull();
});

it("prevents an obsolete candidate request from displaying its document", async () => {
  let resolveOld!: (value: any) => void;
  vi.mocked(apiClient.get).mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }) as any);
  vi.mocked(apiClient.get).mockResolvedValueOnce({ data: pdfMock.makeBlob("application/pdf") } as any);
  const view = mount({ contact: { email: "old@example.com", phone: null, resumeUrl: "old.pdf", resumeText: null } });
  view.rerender(
    <QueryClientProvider client={new QueryClient()}>
      <ResumeSection
        candidate={{ ...candidate, id: "c2", name: "New Candidate", contact: { email: "new@example.com", phone: null, resumeUrl: "new.pdf", resumeText: null } }}
        canUnlock unlockPending={false} unlockError="" onUnlock={onUnlock}
      />
    </QueryClientProvider>,
  );
  resolveOld({ data: pdfMock.makeBlob("application/pdf") });
  await waitFor(() => expect(screen.getByTestId("pdf-document")).toBeTruthy());
  expect(screen.getByTestId("pdf-page").textContent).toBe("PDF page 1");
  expect(apiClient.get).toHaveBeenCalledTimes(2);
});

it("does not offer unlock actions without permission or a resume", () => {
  const missing = mount({ hasResume: false });
  expect(screen.queryByRole("button", { name: /Unlock contact/ })).toBeNull();
  missing.unmount();
  access.allowed = false;
  mount();
  expect((screen.getByRole("button", { name: /Unlock contact/ }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: /Unlock contact/ }));
  expect(onUnlock).not.toHaveBeenCalled();
});
