import html2canvas from 'html2canvas';
import type jsPDF from 'jspdf';

/** A4 at 96 dpi: the design width of the report card sheet. */
export const CARD_WIDTH_PX = 794;
const CARD_HEIGHT_PX = 1123;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`)), ms);
        promise.then(
            value => { clearTimeout(timer); resolve(value); },
            error => { clearTimeout(timer); reject(error); },
        );
    });
}

const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0));

/**
 * A private, off-screen document used to rasterise report cards.
 *
 * html2canvas deep-clones the WHOLE host document on every call. Capturing straight from the
 * dashboard page therefore clones the entire app plus every hidden report card each time, which
 * made a 32-card class take minutes and froze the tab. Rendering one card at a time in a tiny
 * iframe keeps each capture's cost constant, and the iframe is positioned off-screen so nothing is
 * ever painted over (or behind) the user's UI.
 */
export interface CaptureHost {
    readonly doc: Document;
    dispose(): void;
}

export async function createCaptureHost(): Promise<CaptureHost> {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.setAttribute('tabindex', '-1');
    iframe.setAttribute('title', 'Report card renderer');
    iframe.style.cssText = [
        'position:fixed', 'left:-20000px', 'top:0', `width:${CARD_WIDTH_PX}px`, `height:${CARD_HEIGHT_PX}px`,
        'border:0', 'pointer-events:none', 'opacity:0',
    ].join(';');
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument;
    if (!doc) {
        iframe.remove();
        throw new Error('Could not create the PDF renderer');
    }
    doc.open();
    doc.write('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
    doc.close();

    // Same look as the app: copy its stylesheets, theme classes and font classes.
    doc.documentElement.className = document.documentElement.className;
    doc.documentElement.setAttribute('style', document.documentElement.getAttribute('style') || '');
    doc.body.className = document.body.className;
    const pending: Promise<void>[] = [];
    document.querySelectorAll('link[rel="stylesheet"], style').forEach(node => {
        const copy = node.cloneNode(true) as HTMLElement;
        if (copy.tagName === 'LINK') {
            pending.push(new Promise<void>(resolve => {
                copy.addEventListener('load', () => resolve());
                copy.addEventListener('error', () => resolve());
            }));
        }
        doc.head.appendChild(copy);
    });
    const reset = doc.createElement('style');
    // Capture-only compensation: html2canvas paints text a few px lower than the browser lays it out,
    // which pushed table text onto the row borders (clipping the bottom of capitals). Moving the cell
    // padding to the bottom makes the painted text land centred. Print/screen CSS is unaffected.
    reset.textContent =
        'html,body{margin:0;padding:0;background:#fff!important;overflow:visible!important}' +
        '.report-card-sheet tbody td{padding-top:0!important;padding-bottom:5px!important}';
    doc.head.appendChild(reset);
    await Promise.race([Promise.all(pending), new Promise(resolve => setTimeout(resolve, 10000))]);

    return { doc, dispose: () => iframe.remove() };
}

export interface CapturedCard {
    canvas: HTMLCanvasElement;
    breakPoints: number[];
}

/** Render one report card (a deep copy of `source`) to a canvas. Rejects instead of hanging. */
export async function captureCard(host: CaptureHost, source: HTMLElement, scale: number): Promise<CapturedCard> {
    const { doc } = host;
    const wrapper = doc.createElement('div');
    wrapper.style.cssText = `width:${CARD_WIDTH_PX}px;background:#fff`;
    wrapper.appendChild(source.cloneNode(true));
    doc.body.replaceChildren(wrapper);

    // Images (logo/signatures) and fonts must be ready, but a slow one must never block forever.
    const images = Array.from(wrapper.querySelectorAll('img')).filter(img => !img.complete);
    await Promise.race([
        Promise.all([
            ...images.map(img => new Promise<void>(resolve => {
                img.addEventListener('load', () => resolve());
                img.addEventListener('error', () => resolve());
            })),
            (doc as any).fonts?.ready ?? Promise.resolve(),
        ]),
        new Promise(resolve => setTimeout(resolve, 8000)),
    ]);

    const canvas = await withTimeout(
        html2canvas(wrapper, {
            scale,
            useCORS: true,
            logging: false,
            backgroundColor: '#ffffff',
            windowWidth: CARD_WIDTH_PX,
            windowHeight: CARD_HEIGHT_PX,
            imageTimeout: 10000,
        }),
        45000,
        'Rendering report card',
    );
    const breakPoints = getPdfBreakPoints(wrapper);
    doc.body.replaceChildren();
    await tick();
    return { canvas, breakPoints };
}

/**
 * Y offsets (CSS px, relative to the element top) where a card may be split
 * across PDF pages without cutting through a table row or a content block.
 */
export function getPdfBreakPoints(element: HTMLElement): number[] {
    const top = element.getBoundingClientRect().top;
    return Array.from(element.querySelectorAll<HTMLElement>('tr, [data-rc-block]'))
        .map(el => el.getBoundingClientRect().bottom - top)
        .filter(y => y > 0)
        .sort((x, y) => x - y);
}

/**
 * Adds one rendered report card to the PDF on A4 pages (210 x 297 mm), full width, no
 * scaling-down of text. A card that fits is placed on a single page; a longer card continues on
 * the next page(s), always splitting between rows/blocks rather than through them.
 * Every iteration advances by at least one pixel and the page count is capped, so it always ends.
 */
export function addCanvasToPdf(pdf: jsPDF, canvas: HTMLCanvasElement, breakPointsCssPx: number[], quality: number) {
    const PAGE_W = 210;
    const PAGE_H = 297;
    const pxPerCss = canvas.width / CARD_WIDTH_PX;
    const pageHpx = Math.floor((canvas.width * PAGE_H) / PAGE_W);
    const mmPerPx = PAGE_W / canvas.width;

    if (canvas.height <= pageHpx * 1.02) {
        pdf.addImage(canvas.toDataURL('image/jpeg', quality), 'JPEG', 0, 0, PAGE_W, Math.min(canvas.height * mmPerPx, PAGE_H));
        return;
    }

    const candidates = breakPointsCssPx.map(y => Math.round(y * pxPerCss));
    let y0 = 0;
    let first = true;
    for (let guard = 0; y0 < canvas.height - 2 && guard < 12; guard++) {
        let y1 = Math.min(y0 + pageHpx, canvas.height);
        if (y1 < canvas.height) {
            const fit = candidates.filter(c => c > y0 + pageHpx * 0.4 && c <= y1);
            if (fit.length) y1 = fit[fit.length - 1];
        }
        if (y1 <= y0) y1 = Math.min(y0 + pageHpx, canvas.height);
        const slice = document.createElement('canvas');
        slice.width = canvas.width;
        slice.height = y1 - y0;
        const ctx = slice.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D context unavailable for PDF pagination');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, slice.width, slice.height);
        ctx.drawImage(canvas, 0, y0, canvas.width, y1 - y0, 0, 0, canvas.width, y1 - y0);
        if (!first) pdf.addPage();
        pdf.addImage(slice.toDataURL('image/jpeg', quality), 'JPEG', 0, 0, PAGE_W, (y1 - y0) * mmPerPx);
        first = false;
        y0 = y1;
    }
}
