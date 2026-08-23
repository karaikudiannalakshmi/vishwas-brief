"use client";

// Client-side OCR - runs entirely in the browser (Tesseract.js, WebAssembly),
// no server involved. English only for now; Hindi/Tamil via Sarvam AI is a
// planned follow-up once that's wired in separately.
//
// PDFs are rendered to images page-by-page (pdf.js) and each page is OCR'd
// in turn. Capped at MAX_PDF_PAGES so one huge scanned bundle can't hang
// the browser tab for many minutes unattended.

const MAX_PDF_PAGES = 10;

export type OcrProgress = { status: string; progress: number };

async function ocrImageBlob(
  blob: Blob | string,
  onProgress?: (p: OcrProgress) => void
): Promise<string> {
  const Tesseract = await import("tesseract.js");
  const { data } = await Tesseract.recognize(blob, "eng", {
    logger: (m: { status: string; progress: number }) => {
      if (onProgress) onProgress({ status: m.status, progress: m.progress });
    },
  });
  return data.text;
}

async function ocrPdf(
  file: File,
  onProgress?: (p: OcrProgress) => void
): Promise<{ text: string; truncated: boolean }> {
  const pdfjsLib = await import("pdfjs-dist");
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url
  ).toString();

  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  const pageCount = Math.min(pdf.numPages, MAX_PDF_PAGES);
  const pageTexts: string[] = [];

  for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
    if (onProgress) {
      onProgress({
        status: `reading page ${pageNum} of ${pageCount}`,
        progress: (pageNum - 1) / pageCount,
      });
    }
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    const blob: Blob | null = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/png")
    );
    if (blob) {
      const text = await ocrImageBlob(blob);
      pageTexts.push(text);
    }
  }

  return {
    text: pageTexts.join("\n\n--- page break ---\n\n"),
    truncated: pdf.numPages > MAX_PDF_PAGES,
  };
}

export async function ocrFile(
  file: File,
  onProgress?: (p: OcrProgress) => void
): Promise<{ text: string; truncated: boolean }> {
  if (file.type === "application/pdf") {
    return ocrPdf(file, onProgress);
  }
  if (file.type.startsWith("image/")) {
    const text = await ocrImageBlob(file, onProgress);
    return { text, truncated: false };
  }
  return { text: "", truncated: false };
}
