'use client';

import React, { useMemo } from 'react';
import katex from 'katex';

const VULGAR_FRACTIONS: Record<string, [string, string]> = {
  '½': ['1', '2'],
  '⅓': ['1', '3'],
  '⅔': ['2', '3'],
  '¼': ['1', '4'],
  '¾': ['3', '4'],
  '⅕': ['1', '5'],
  '⅖': ['2', '5'],
  '⅗': ['3', '5'],
  '⅘': ['4', '5'],
  '⅙': ['1', '6'],
  '⅚': ['5', '6'],
  '⅛': ['1', '8'],
  '⅜': ['3', '8'],
  '⅝': ['5', '8'],
  '⅞': ['7', '8'],
};

const SUP_DIGITS: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
  '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
};

const SUB_DIGITS: Record<string, string> = {
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
  '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
};

function decodeSup(s: string): string {
  return [...s].map((c) => SUP_DIGITS[c] ?? c).join('');
}

function decodeSub(s: string): string {
  return [...s].map((c) => SUB_DIGITS[c] ?? c).join('');
}

export interface MathSegment {
  type: 'text' | 'math';
  value: string;
}

/**
 * Splits learner-facing text into plain text and KaTeX LaTeX segments so that
 * explicit `$...$` LaTeX and standalone numeric/Unicode fractions (e.g. `2/3`,
 * `1 7/12`, `³⁄₄`, `1⅓`, `□/4`) render with stacked numerators and denominators
 * while dates (`12/05/2026`), currency (`$24.90 ... $50.00`), units (`km/h`),
 * and URLs remain untouched plain text.
 */
export function tokenizeMathText(input: string): MathSegment[] {
  if (!input) return [];

  // Order matters: explicit LaTeX -> Unicode sup/sub fractions -> vulgar fractions -> mixed ASCII -> simple ASCII
  const tokenRe =
    /(?:\$([^$\n]+?)\$)|(?:(?<![A-Za-z0-9./])(?:(\d+)\s+)?([⁰¹²³⁴⁵⁶⁷⁸⁹]+)\u2044([₀₁₂₃₄₅₆₇₈₉]+)(?![A-Za-z0-9./]))|(?:(?<![A-Za-z0-9./])(?:(\d+)\s*)?([½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])(?![A-Za-z0-9./]))|(?:(?<![A-Za-z0-9./])(\d+)\s+(\d+)\s*\/\s*(\d+)(?![A-Za-z0-9./]))|(?:(?<![A-Za-z0-9./])(\d+|□)\s*\/\s*(\d+)(?![A-Za-z0-9./]))/g;

  const segments: MathSegment[] = [];
  let lastIdx = 0;

  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(input)) !== null) {
    const [
      full,
      dollarInner,
      supWhole,
      supNum,
      subDen,
      vulgWhole,
      vulgChar,
      mixedWhole,
      mixedNum,
      mixedDen,
      simpleNum,
      simpleDen,
    ] = match;

    let latex: string | null = null;

    if (dollarInner !== undefined) {
      // Guard against currency pairs like "$24.90 and $17.45"
      const trimmed = dollarInner.trim();
      const looksLikeCurrency = /^\d+(?:,\d{3})*(?:\.\d+)?(?:\s|$)/.test(trimmed) && !/[\\^_=+\-*/<>]/.test(trimmed);
      if (!looksLikeCurrency && trimmed.length > 0) {
        latex = trimmed;
      }
    } else if (supNum && subDen) {
      const n = decodeSup(supNum);
      const d = decodeSub(subDen);
      latex = supWhole ? `${supWhole}\\dfrac{${n}}{${d}}` : `\\dfrac{${n}}{${d}}`;
    } else if (vulgChar && VULGAR_FRACTIONS[vulgChar]) {
      const [n, d] = VULGAR_FRACTIONS[vulgChar];
      latex = vulgWhole ? `${vulgWhole}\\dfrac{${n}}{${d}}` : `\\dfrac{${n}}{${d}}`;
    } else if (mixedWhole && mixedNum && mixedDen) {
      latex = `${mixedWhole}\\dfrac{${mixedNum}}{${mixedDen}}`;
    } else if (simpleNum && simpleDen) {
      const numLatex = simpleNum === '□' ? '\\square' : simpleNum;
      latex = `\\dfrac{${numLatex}}{${simpleDen}}`;
    }

    if (!latex) continue;

    if (match.index > lastIdx) {
      segments.push({ type: 'text', value: input.slice(lastIdx, match.index) });
    }
    segments.push({ type: 'math', value: latex });
    lastIdx = match.index + full.length;
  }

  if (lastIdx < input.length) {
    segments.push({ type: 'text', value: input.slice(lastIdx) });
  }

  return segments;
}

export function renderKatexSafe(latex: string): string {
  try {
    return katex.renderToString(latex, {
      throwOnError: false,
      trust: false,
      strict: 'ignore',
      output: 'html',
    });
  } catch {
    return latex;
  }
}

export interface NarratedLessonMathTextProps {
  text?: string | null;
  className?: string;
}

/**
 * Safe inline KaTeX renderer for learner-facing narrated lesson text.
 * Uses KaTeX with `trust: false` and leaves plain prose untouched.
 */
export function NarratedLessonMathText({ text, className }: NarratedLessonMathTextProps) {
  const segments = useMemo(() => tokenizeMathText(text ?? ''), [text]);

  if (!text) return null;
  if (segments.length === 1 && segments[0].type === 'text') {
    return className ? <span className={className}>{text}</span> : <>{text}</>;
  }

  return (
    <span className={className}>
      {segments.map((seg, idx) =>
        seg.type === 'text' ? (
          <React.Fragment key={idx}>{seg.value}</React.Fragment>
        ) : (
          <span
            key={idx}
            className="mx-[0.06em] inline-block align-middle leading-none [&_.katex]:text-[0.95em]"
            dangerouslySetInnerHTML={{ __html: renderKatexSafe(seg.value) }}
          />
        ),
      )}
    </span>
  );
}
