"use client";

import { useEffect, useRef } from "react";
import { fetchPdfFormBytes } from "@/app/lib/api";

type Props = {
  formId: string;
  highlightField?: { page: number; rect: number[] } | null;
};

/**
 * Renders all pages of a PDF into a scrollable viewer using pdf.js.
 * Dynamically imported so it only runs in the browser (pdfjs-dist is not SSR-friendly).
 * If highlightField is set, draws a yellow overlay over the field's rect.
 */
export default function PdfPreview({ formId, highlightField }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;

    async function render() {
      const container = containerRef.current;
      if (!container) return;
      container.innerHTML = "";

      // Dynamic import so Next.js never tries to SSR pdf.js.
      // pdfjs-dist 3.11.x does not ship .mjs entrypoints, so import the UMD
      // build and point the worker at the matching unpkg URL (stable and
      // doesn't require webpack asset handling).
      const pdfjsLib = await import("pdfjs-dist/build/pdf");
      const version = (pdfjsLib as unknown as { version: string }).version;
      (pdfjsLib as unknown as { GlobalWorkerOptions: { workerSrc: string } })
        .GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${version}/build/pdf.worker.min.js`;

      // Fetch PDF as raw bytes and hand them straight to pdf.js.
      // We deliberately do NOT use a blob: URL here — pdf.js runs in a Web
      // Worker, and workers can't resolve blob: URLs created in the main
      // thread. Passing a Uint8Array avoids that cross-context issue.
      const bytes = await fetchPdfFormBytes(formId);
      if (cancelled) return;

      const loadingTask = (pdfjsLib as unknown as {
        getDocument: (src: { data: Uint8Array }) => { promise: Promise<unknown> };
      }).getDocument({ data: bytes });
      const pdf = (await loadingTask.promise) as {
        numPages: number;
        getPage: (n: number) => Promise<{
          getViewport: (o: { scale: number }) => {
            width: number;
            height: number;
            convertToViewportRectangle: (r: number[]) => number[];
          };
          render: (o: {
            canvasContext: CanvasRenderingContext2D | null;
            viewport: unknown;
          }) => { promise: Promise<void> };
          getAnnotations: () => Promise<
            Array<{
              subtype?: string;
              rect: number[];
              fieldName?: string;
            }>
          >;
        }>;
      };
      if (cancelled) return;

      const scale = 1.3;

      for (let p = 1; p <= pdf.numPages; p++) {
        const page = await pdf.getPage(p);
        const viewport = page.getViewport({ scale });

        const pageWrap = document.createElement("div");
        pageWrap.className = "relative mx-auto my-4 shadow bg-white";
        pageWrap.style.width = `${viewport.width}px`;
        pageWrap.style.height = `${viewport.height}px`;
        pageWrap.dataset.pageNumber = String(p);

        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        pageWrap.appendChild(canvas);

        const ctx = canvas.getContext("2d");
        await page.render({ canvasContext: ctx, viewport }).promise;

        const overlay = document.createElement("div");
        overlay.className = "absolute inset-0 pointer-events-none";
        overlay.dataset.overlay = String(p);
        pageWrap.appendChild(overlay);

        // Outline every AcroForm field in pale blue
        const annots = await page.getAnnotations();
        for (const a of annots) {
          if (a.subtype !== "Widget") continue;
          const [x1, y1, x2, y2] = a.rect;
          const [vx1, vy1, vx2, vy2] = viewport.convertToViewportRectangle([
            x1,
            y1,
            x2,
            y2,
          ]);
          const left = Math.min(vx1, vx2);
          const top = Math.min(vy1, vy2);
          const width = Math.abs(vx2 - vx1);
          const height = Math.abs(vy2 - vy1);
          const el = document.createElement("div");
          el.className = "absolute border border-blue-300/50 rounded-sm";
          el.style.left = `${left}px`;
          el.style.top = `${top}px`;
          el.style.width = `${width}px`;
          el.style.height = `${height}px`;
          el.dataset.fieldName = a.fieldName || "";
          overlay.appendChild(el);
        }

        container.appendChild(pageWrap);
      }

      applyHighlight();
    }

    function applyHighlight() {
      const container = containerRef.current;
      if (!container || !highlightField) return;
      container.querySelectorAll("[data-hl]").forEach((e) => e.remove());

      const wrap = container.querySelector<HTMLDivElement>(
        `[data-page-number="${highlightField.page}"]`,
      );
      if (!wrap) return;

      const canvas = wrap.querySelector("canvas");
      if (!canvas) return;

      const [x1, y1, x2, y2] = highlightField.rect;
      const scale = 1.3;
      const pageHeight = canvas.height;
      const left = x1 * scale;
      const right = x2 * scale;
      const top = pageHeight - y2 * scale;
      const bottom = pageHeight - y1 * scale;

      const el = document.createElement("div");
      el.dataset.hl = "1";
      el.className =
        "absolute bg-yellow-300/40 border-2 border-yellow-500 rounded-sm animate-pulse pointer-events-none";
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
      el.style.width = `${Math.max(8, right - left)}px`;
      el.style.height = `${Math.max(8, bottom - top)}px`;
      wrap.appendChild(el);

      wrap.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    render().catch((e) => {
      console.error("PDF render failed:", e);
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formId]);

  // Re-apply highlight whenever the active field changes
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container.querySelectorAll("[data-hl]").forEach((e) => e.remove());
    if (!highlightField) return;
    const wrap = container.querySelector<HTMLDivElement>(
      `[data-page-number="${highlightField.page}"]`,
    );
    if (!wrap) return;
    const canvas = wrap.querySelector("canvas");
    if (!canvas) return;
    const [x1, y1, x2, y2] = highlightField.rect;
    const scale = 1.3;
    const pageHeight = canvas.height;
    const left = x1 * scale;
    const right = x2 * scale;
    const top = pageHeight - y2 * scale;
    const bottom = pageHeight - y1 * scale;
    const el = document.createElement("div");
    el.dataset.hl = "1";
    el.className =
      "absolute bg-yellow-300/40 border-2 border-yellow-500 rounded-sm pointer-events-none";
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.style.width = `${Math.max(8, right - left)}px`;
    el.style.height = `${Math.max(8, bottom - top)}px`;
    wrap.appendChild(el);
    wrap.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlightField?.page, highlightField?.rect?.join(",")]);

  return (
    <div
      ref={containerRef}
      className="h-full overflow-auto bg-[#e8ecef] p-4"
    />
  );
}
