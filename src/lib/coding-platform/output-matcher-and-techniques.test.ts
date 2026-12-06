/**
 * Regression and mutation tests for:
 *  - P2A-050: Syntax-aware programming technique validation (`technique-validator.ts`)
 *  - P2A-051: Backward-compatible output comparison policies (`outputMatches`)
 */
import { describe, expect, it } from 'vitest';
import { outputMatches } from '@/lib/python-runner';
import { checkRequiredTechniques, hasRequiredTechnique, stripPythonCommentsAndStrings } from './technique-validator';

describe('P2A-050: syntax-aware programming technique validation', () => {
  it('never lets print( satisfy int( (false-accept mutation regression)', () => {
    expect(hasRequiredTechnique('print("42")', 'int(')).toBe(false);
    expect(checkRequiredTechniques('print("Total: 24")', ['int('])).toEqual(['int(']);
    expect(hasRequiredTechnique('x = int(input())\nprint(x)', 'int(')).toBe(true);
    expect(hasRequiredTechnique('x = int (input())', 'int(')).toBe(true);
  });

  it('ignores tokens hidden inside comments or string literals', () => {
    const sneaky = '# use int( and for i in range(5):\nprint("int(1) for while if def")';
    expect(checkRequiredTechniques(sneaky, ['int(', 'for', 'while', 'if', 'def'])).toEqual([
      'int(',
      'for',
      'while',
      'if',
      'def',
    ]);
    expect(stripPythonCommentsAndStrings('x = "hello # world" # trailing\ny = 2')).not.toContain('hello');
    expect(stripPythonCommentsAndStrings('x = "hello # world" # trailing\ny = 2')).toContain('y = 2');
  });

  it('enforces identifier boundaries for keywords, methods, and assignment', () => {
    expect(hasRequiredTechnique('before = 10\nprint(before)', 'for')).toBe(false);
    expect(hasRequiredTechnique('for i in range(3):\n    print(i)', 'for')).toBe(true);

    expect(hasRequiredTechnique('gift = 5\nprint(gift)', 'if')).toBe(false);
    expect(hasRequiredTechnique('if x > 0:\n    print(x)', 'if')).toBe(true);

    expect(hasRequiredTechnique('append(1)', '.append(')).toBe(false);
    expect(hasRequiredTechnique('items.append(1)', '.append(')).toBe(true);

    expect(hasRequiredTechnique('if a == b:\n    pass', '=')).toBe(false);
    expect(hasRequiredTechnique('a = 5', '=')).toBe(true);
  });

  it('requires real comments (not "#" inside strings) when requirement is "#"', () => {
    expect(hasRequiredTechnique('print("# not a comment")', '#')).toBe(false);
    expect(hasRequiredTechnique('# real comment\nprint(1)', '#')).toBe(true);
  });
});

describe('P2A-051: backward-compatible output comparison policies', () => {
  it('default "line" policy rejects "1 2 3" when "1\\n2\\n3" is expected (no newline collapsing)', () => {
    expect(outputMatches('1 2 3', '1\n2\n3')).toBe(false);
    expect(outputMatches('1\n2\n3\n', '1\n2\n3')).toBe(true);
    expect(outputMatches('1\r\n2\r\n3\r\n', '1\n2\n3')).toBe(true);
  });

  it('default "line" policy preserves valid alternatives with trailing spaces or horizontal multi-space', () => {
    expect(outputMatches('Hello  Python  \n', 'Hello Python')).toBe(true);
    expect(outputMatches('Total: 24', 'Total: 24')).toBe(true);
    expect(outputMatches('Total: 24\n', 'Total: 24')).toBe(true);
    expect(outputMatches('Total: 25', 'Total: 24')).toBe(false);
  });

  it('supports explicit "exact", "token", and numeric tolerance policies', () => {
    expect(outputMatches('hi\n', 'hi', 'exact')).toBe(false);
    expect(outputMatches('hi\n', 'hi\n', 'exact')).toBe(true);

    expect(outputMatches('1 2 3', '1\n2\n3', 'token')).toBe(true);
    expect(outputMatches('1 2 4', '1\n2\n3', 'token')).toBe(false);

    expect(outputMatches('3.1415', '3.1416', { mode: 'numeric', tolerance: 1e-3 })).toBe(true);
    expect(outputMatches('3.20', '3.1416', { mode: 'numeric', tolerance: 1e-3 })).toBe(false);
    expect(outputMatches('Total: 12.0001\n', 'Total: 12.0', { mode: 'numeric', tolerance: 1e-3 })).toBe(true);
    expect(outputMatches('1 2', '1\n2', { mode: 'numeric', tolerance: 1e-3 })).toBe(false);
  });
});
