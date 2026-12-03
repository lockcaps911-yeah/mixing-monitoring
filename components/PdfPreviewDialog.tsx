'use client';

import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
import { useEffect, useRef, useState } from 'react';
import styles from './PdfPreviewDialog.module.css';

type PdfPreviewDialogProps = {
  blob: Blob;
  filename: string;
  onClose: () => void;
};

function PdfPreviewPage({
  document,
  pageNumber,
}: {
  document: PDFDocumentProxy;
  pageNumber: number;
}) {
  const pageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);

  useEffect(() => {
    const pageElement = pageRef.current;
    if (!pageElement) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setVisible(entry.isIntersecting);
      },
      { rootMargin: '500px 0px' },
    );
    observer.observe(pageElement);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const pageElement = pageRef.current;
    const canvas = canvasRef.current;
    if (!visible || !pageElement || !canvas) return;

    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;

    const renderPage = async () => {
      renderTaskRef.current?.cancel();
      try {
        const page: PDFPageProxy = await document.getPage(pageNumber);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const width = pageElement.clientWidth;
        if (width <= 0) return;

        const viewport = page.getViewport({ scale: width / baseViewport.width });
        const outputScale = Math.min(window.devicePixelRatio || 1, 2);

        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;

        const task = page.render({
          canvas,
          viewport,
          transform: outputScale === 1 ? undefined : [outputScale, 0, 0, outputScale, 0, 0],
        });
        renderTaskRef.current = task;
        await task.promise;
        if (!cancelled) setRenderError(null);
      } catch (error) {
        if (cancelled || (error instanceof Error && error.name === 'RenderingCancelledException')) return;
        console.error(`PDF preview rendering failed on page ${pageNumber}`, error);
        setRenderError('Halaman gagal ditampilkan. Unduh PDF untuk membukanya.');
      }
    };

    void renderPage();
    resizeObserver = new ResizeObserver(() => void renderPage());
    resizeObserver.observe(pageElement);

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      renderTaskRef.current?.cancel();
      renderTaskRef.current = null;
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [document, pageNumber, visible]);

  return (
    <article
      ref={pageRef}
      className={styles.page}
      aria-label={`Halaman ${pageNumber}`}
      style={{ aspectRatio: '210 / 297' }}
    >
      <canvas ref={canvasRef} className={styles.canvas} />
      {renderError && <p className={styles.pageError}>{renderError}</p>}
    </article>
  );
}

export default function PdfPreviewDialog({ blob, filename, onClose }: PdfPreviewDialogProps) {
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: import('pdfjs-dist').PDFDocumentLoadingTask | null = null;
    const previousOverflow = window.document.body.style.overflow;

    window.document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);

    const loadPdf = async () => {
      try {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/build/pdf.worker.min.mjs',
          import.meta.url,
        ).toString();
        loadingTask = pdfjs.getDocument({ data: await blob.arrayBuffer() });
        const loadedDocument = await loadingTask.promise;
        if (cancelled) {
          await loadedDocument.destroy();
          return;
        }
        setDocument(loadedDocument);
      } catch (loadError) {
        if (cancelled) return;
        console.error('PDF preview loading failed', loadError);
        setError('PDF tidak dapat ditampilkan. Silakan unduh file untuk membukanya.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadPdf();
    return () => {
      cancelled = true;
      window.document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
      if (loadingTask) {
        void loadingTask.destroy().catch((destroyError) => {
          console.error('PDF preview cleanup failed', destroyError);
        });
      }
    };
  }, [blob]);

  function downloadPdf() {
    const url = URL.createObjectURL(blob);
    const anchor = window.document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    window.document.body.appendChild(anchor);
    anchor.click();
    window.document.body.removeChild(anchor);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div
      className={styles.backdrop}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="pdf-preview-title">
        <header className={styles.toolbar}>
          <div className={styles.heading}>
            <h2 id="pdf-preview-title">Pratinjau Laporan PDF</h2>
            <p>
              {document
                ? `${document.numPages} halaman · tampilan vertikal`
                : 'Setiap halaman ditampilkan terpisah ke bawah'}
            </p>
          </div>
          <div className={styles.actions}>
            <button type="button" className={styles.downloadButton} onClick={downloadPdf}>
              Unduh PDF
            </button>
            <button
              ref={closeButtonRef}
              type="button"
              className={styles.closeButton}
              onClick={onClose}
              aria-label="Tutup pratinjau PDF"
            >
              Tutup
            </button>
          </div>
        </header>

        <div className={styles.scrollArea} aria-busy={loading}>
          {loading && <p className={styles.message}>Menyiapkan pratinjau PDF…</p>}
          {error && <p className={styles.error} role="alert">{error}</p>}
          {document && (
            <div className={styles.pages}>
              {Array.from({ length: document.numPages }, (_, index) => (
                <PdfPreviewPage key={index + 1} document={document} pageNumber={index + 1} />
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
