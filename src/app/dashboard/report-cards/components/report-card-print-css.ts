/**
 * Print stylesheet for the report card (A4 portrait, 210 x 297 mm).
 *
 * Rendered by <ReportCardTemplate> so every place that shows a report card
 * (manager, parent/student view, my-reports, signing) prints identically with
 * window.print() / Ctrl+P:
 *  - @page A4 with a printable margin (printers cannot print to the paper edge)
 *  - the sheet is sized to the printable width instead of a fixed 794px
 *  - everything except the report card (sidebar, header, buttons) is removed
 *  - colours are preserved, rows/blocks are never split across pages and the
 *    table header repeats if a very long card has to continue on a second page
 *
 * Scoped to media print: it has no effect on screen or on the html2canvas PDF
 * export, which renders the sheet at its 794px (A4 @ 96dpi) design width.
 */
export const REPORT_CARD_PRINT_CSS = `
@media print {
  @page { size: A4 portrait; margin: 6mm; }

  html, body {
    width: auto !important;
    height: auto !important;
    margin: 0 !important;
    padding: 0 !important;
    background: #ffffff !important;
    overflow: visible !important;
  }

  /* Remove everything that is not the report card or one of its ancestors. */
  body *:not(:has(.report-card-sheet)):not(.report-card-sheet):not(.report-card-sheet *) {
    display: none !important;
  }

  /* Neutralise layout wrappers (sidebars offsets, scroll containers, fixed heights). */
  body *:has(.report-card-sheet) {
    position: static !important;
    display: block !important;
    visibility: visible !important;
    width: auto !important;
    max-width: none !important;
    height: auto !important;
    min-height: 0 !important;
    max-height: none !important;
    margin: 0 !important;
    padding: 0 !important;
    border: 0 !important;
    box-shadow: none !important;
    transform: none !important;
    scale: none !important;
    zoom: 1 !important;
    overflow: visible !important;
    background: #ffffff !important;
  }

  .report-card-sheet,
  .report-card-sheet * {
    visibility: visible !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }

  .report-card-sheet {
    width: 100% !important;
    max-width: 100% !important;
    /* 297mm - 2 x 6mm margin - 1mm tolerance: exactly one A4 page when content fits */
    min-height: 284mm !important;
    margin: 0 !important;
    padding: 0 !important;
    box-shadow: none !important;
    break-inside: auto;
  }

  .report-card-sheet table { width: 100% !important; table-layout: auto; }
  .report-card-sheet thead { display: table-header-group; }
  .report-card-sheet tr,
  .report-card-sheet [data-rc-block] {
    break-inside: avoid;
    page-break-inside: avoid;
  }

  /* Batch print: one student per page, no trailing blank page. */
  .print-page-break:not(:last-child) {
    break-after: page;
    page-break-after: always;
  }
}
`;

