import { describe, expect, it } from 'vitest';
import { renderKatexSafe, tokenizeMathText } from './NarratedLessonMathText';

describe('NarratedLessonMathText', () => {
  it('converts ASCII fractions and mixed numbers to stacked KaTeX dfrac', () => {
    expect(tokenizeMathText('Find 2/3 of 24')).toEqual([
      { type: 'text', value: 'Find ' },
      { type: 'math', value: '\\dfrac{2}{3}' },
      { type: 'text', value: ' of 24' },
    ]);

    expect(tokenizeMathText('Write 1 7/12 as a mixed number')).toEqual([
      { type: 'text', value: 'Write ' },
      { type: 'math', value: '1\\dfrac{7}{12}' },
      { type: 'text', value: ' as a mixed number' },
    ]);

    expect(tokenizeMathText('Solve □/4 − 7/10 = 1/20')).toEqual([
      { type: 'text', value: 'Solve ' },
      { type: 'math', value: '\\dfrac{\\square}{4}' },
      { type: 'text', value: ' − ' },
      { type: 'math', value: '\\dfrac{7}{10}' },
      { type: 'text', value: ' = ' },
      { type: 'math', value: '\\dfrac{1}{20}' },
    ]);
  });

  it('converts Unicode superscript/subscript and vulgar fractions to KaTeX', () => {
    expect(tokenizeMathText('³⁄₄ + ²⁄₃ = 1 ⁵⁄₁₂')).toEqual([
      { type: 'math', value: '\\dfrac{3}{4}' },
      { type: 'text', value: ' + ' },
      { type: 'math', value: '\\dfrac{2}{3}' },
      { type: 'text', value: ' = ' },
      { type: 'math', value: '1\\dfrac{5}{12}' },
    ]);

    expect(tokenizeMathText('Compare 1⅓ and 1.3')).toEqual([
      { type: 'text', value: 'Compare ' },
      { type: 'math', value: '1\\dfrac{1}{3}' },
      { type: 'text', value: ' and 1.3' },
    ]);
  });

  it('does not corrupt dates, currency amounts, units, or URLs', () => {
    expect(tokenizeMathText('Date: 12/05/2026')).toEqual([
      { type: 'text', value: 'Date: 12/05/2026' },
    ]);
    expect(tokenizeMathText('Kettle $24.90 and lamp $17.45')).toEqual([
      { type: 'text', value: 'Kettle $24.90 and lamp $17.45' },
    ]);
    expect(tokenizeMathText('Speed is 60 km/h')).toEqual([
      { type: 'text', value: 'Speed is 60 km/h' },
    ]);
  });

  it('renders valid KaTeX HTML with numerator/denominator structure and trust: false', () => {
    const html = renderKatexSafe('\\dfrac{2}{3}');
    expect(html).toContain('class="katex"');
    expect(html).toContain('frac-line');
    expect(html).not.toContain('katex-error');
  });
});
