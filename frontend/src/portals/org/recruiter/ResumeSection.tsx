import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, FileText, LockKeyhole, RefreshCw, ZoomIn, ZoomOut } from "lucide-react";
import { Document, Page, pdfjs } from "react-pdf";
import { api, errorMessage } from "../lib/api";
import { usePermissions } from "../lib/session";
import { apiClient } from "../../../services/api";
import { TalentDetail } from "./types";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import "./recruiter.css";

try {
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
} catch {
  pdfjs.GlobalWorkerOptions.workerSrc = "pdfjs-dist/build/pdf.worker.min.mjs";
}

type ResumeCandidate = Pick<
  TalentDetail,
  "id" | "name" | "hasResume" | "contact"
>;

interface Props {
  candidate: ResumeCandidate;
  canUnlock: boolean;
  unlockPending: boolean;
  unlockError: string;
  onUnlock: () => void;
}

/** The locked document is decorative only; no private file request occurs before unlock. */
export function ResumeSection({
  candidate: c,
  canUnlock,
  unlockPending,
  unlockError,
  onUnlock,
}: Props) {
  const { can } = usePermissions();
  const viewerRef = useRef<HTMLDivElement>(null);
  const requestVersion = useRef(0);
  const downloadInFlight = useRef(false);
  const [pdf, setPdf] = useState<{ candidateId: string; bytes: Uint8Array } | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [previewMessage, setPreviewMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [pageCount, setPageCount] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [retry, setRetry] = useState(0);
  const [viewerWidth, setViewerWidth] = useState(0);

  const permitted = can("candidates.resume.view");
  const unlockAllowed = permitted && canUnlock;
  const contact = permitted ? c.contact : null;

  useEffect(() => {
    const node = viewerRef.current;
    if (!node) return;
    const updateWidth = () => setViewerWidth(Math.max(200, node.clientWidth - 40));
    updateWidth();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(node);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", updateWidth);
    return () => window.removeEventListener("resize", updateWidth);
  }, [Boolean(pdf)]);

  useEffect(() => {
    const version = ++requestVersion.current;
    const abort = new AbortController();
    setPdf(null);
    setPreviewError("");
    setPreviewMessage("");
    setPageCount(0);
    setPageNumber(1);
    setZoom(1);
    setLoading(Boolean(contact && c.hasResume));
    if (!contact || !c.hasResume) return () => { abort.abort(); };

    apiClient
      .get(`/org/recruiter/candidates/${encodeURIComponent(c.id)}/resume/preview`, {
        responseType: "blob",
        timeout: 60000,
        signal: abort.signal,
      })
      .then(async (response) => {
        if (abort.signal.aborted || requestVersion.current !== version) return;
        const blob = response.data as Blob;
        if (!blob.type.toLowerCase().includes("application/pdf")) {
          setPreviewMessage("Preview available for PDF files. Download the original DOC/DOCX file below.");
          return;
        }
        const bytes = new Uint8Array(await blob.arrayBuffer());
        if (abort.signal.aborted || requestVersion.current !== version) return;
        setPdf({ candidateId: c.id, bytes });
      })
      .catch((error: unknown) => {
        if (!abort.signal.aborted && requestVersion.current === version) {
          setPreviewError(errorMessage(error, "Unable to load the original resume."));
        }
      })
      .finally(() => {
        if (!abort.signal.aborted && requestVersion.current === version) setLoading(false);
      });

    return () => {
      abort.abort();
      if (requestVersion.current === version) requestVersion.current++;
    };
  }, [c.id, c.hasResume, Boolean(contact), retry]);

  const visiblePdf = pdf?.candidateId === c.id ? pdf.bytes : null;
  const pdfFile = useMemo(() => visiblePdf ? { data: visiblePdf } : null, [visiblePdf]);

  const download = async () => {
    if (!permitted || !contact || !c.hasResume || downloadInFlight.current) return;
    downloadInFlight.current = true;
    setDownloading(true);
    setDownloadError("");
    try {
      await api.download(
        `/org/recruiter/candidates/${encodeURIComponent(c.id)}/resume/download`,
        `${c.name.replace(/[^a-z0-9_-]/gi, "_")}_Resume`,
      );
    } catch (error: unknown) {
      setDownloadError(errorMessage(error, "Resume download failed. Please try again."));
    } finally {
      downloadInFlight.current = false;
      setDownloading(false);
    }
  };

  return (
    <section className="r-profile-section r-resume-section" aria-labelledby={`resume-title-${c.id}`}>
      <div className="r-resume-header">
        <h2 id={`resume-title-${c.id}`}>
          <FileText size={20} aria-hidden="true" /> Attached resume
        </h2>
        {c.hasResume && contact && permitted && (
          <button type="button" className="r-button r-resume-download" onClick={() => void download()} disabled={downloading}>
            <Download size={16} aria-hidden="true" />
            {downloading ? "Downloading…" : "Download resume"}
          </button>
        )}
      </div>

      {!c.hasResume ? (
        <p className="r-muted">No original resume file is available.</p>
      ) : !contact ? (
        <>
          <div className="r-resume-locked" aria-label="Resume preview locked">
            <span className="r-resume-placeholder" aria-hidden="true">
              <span className="r-resume-heading-line" />
              {Array.from({ length: 16 }, (_, i) => (
                <span key={i} style={{ width: `${i % 4 === 0 ? 48 : i % 3 === 0 ? 75 : 94}%` }} />
              ))}
            </span>
            <span className="r-resume-overlay">
              <LockKeyhole size={26} aria-hidden="true" />
              <strong>Professional resume is private</strong>
              <span>Unlock contact and resume together to view the original file.</span>
            </span>
          </div>
          <button type="button" className="r-button r-combined-unlock-button" disabled={!unlockAllowed || unlockPending} onClick={onUnlock}>
            <LockKeyhole size={16} aria-hidden="true" />
            {unlockPending ? "Unlocking…" : "Unlock contact & resume · 2 tokens"}
          </button>
          <p className="r-resume-unlock-note">One-time unlock for your organisation. View and download again without another charge.</p>
          {!unlockAllowed && <p className="r-muted">Resume access permission is required to unlock this candidate.</p>}
          {unlockError && <p role="alert" className="r-error">{unlockError}</p>}
        </>
      ) : (
        <>
          {loading && <p role="status">Loading original resume…</p>}
          {previewMessage && <p className="r-muted">{previewMessage}</p>}
          {previewError && (
            <div className="r-resume-error" role="alert">
              <p>{previewError}</p>
              <button type="button" className="r-button" onClick={() => { setPreviewError(""); setRetry((value) => value + 1); }}>
                <RefreshCw size={15} aria-hidden="true" /> Retry preview
              </button>
            </div>
          )}
          {visiblePdf && !previewError && (
            <div ref={viewerRef} className="r-pdf-viewer">
              {pageCount > 0 && (
                <div className="r-pdf-controls" aria-label="PDF viewer controls">
                  <div className="r-pdf-page-controls">
                    <button type="button" aria-label="Previous page" disabled={pageNumber <= 1} onClick={() => setPageNumber((page) => Math.max(1, page - 1))}>
                      <ChevronLeft size={18} />
                    </button>
                    <span>Page {pageNumber} of {pageCount}</span>
                    <button type="button" aria-label="Next page" disabled={pageNumber >= pageCount} onClick={() => setPageNumber((page) => Math.min(pageCount, page + 1))}>
                      <ChevronRight size={18} />
                    </button>
                  </div>
                  <div className="r-pdf-zoom-controls">
                    <button type="button" aria-label="Zoom out" disabled={zoom <= 0.6} onClick={() => setZoom((value) => Math.max(0.6, Number((value - 0.2).toFixed(1))))}>
                      <ZoomOut size={17} />
                    </button>
                    <span>{Math.round(zoom * 100)}%</span>
                    <button type="button" aria-label="Zoom in" disabled={zoom >= 2} onClick={() => setZoom((value) => Math.min(2, Number((value + 0.2).toFixed(1))))}>
                      <ZoomIn size={17} />
                    </button>
                    <button type="button" aria-label="Fit width" onClick={() => setZoom(1)}>Fit width</button>
                  </div>
                </div>
              )}
              {viewerWidth > 0 && (
                <Document
                  key={c.id}
                  file={pdfFile}
                  loading={<p role="status" className="r-pdf-status">Rendering original PDF…</p>}
                  onLoadSuccess={({ numPages }) => {
                    setPageCount(numPages);
                    setPageNumber(1);
                  }}
                  onLoadError={() => {
                    setPreviewError("The original file could not be rendered as a PDF. You can still download the original file.");
                  }}
                >
                  <div className="r-pdf-page-wrap">
                    <Page
                      pageNumber={pageNumber}
                      width={viewerWidth * zoom}
                      renderTextLayer
                      renderAnnotationLayer
                      loading={<p role="status" className="r-pdf-status">Rendering page…</p>}
                    />
                  </div>
                </Document>
              )}
            </div>
          )}
          {downloadError && <p role="alert" className="r-error">{downloadError}</p>}
        </>
      )}
    </section>
  );
}
