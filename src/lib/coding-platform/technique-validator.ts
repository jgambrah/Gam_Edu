/**
 * Syntax-aware programming technique validator for formative browser-side checks (P2A-050 / P2A-055).
 *
 * Replaces raw `code.includes(token)` substring checks so:
 *  - `print(` NEVER satisfies a requirement for `int(`.
 *  - Comments (`# ...`) NEVER satisfy code-technique checks (except when `requirement === '#'`).
 *  - Non-f-string literals NEVER satisfy keyword/function checks (`"int(1)"` does not satisfy `int(`),
 *    while f-string interpolation expressions (`f"{int(x)}"`) ARE inspected as code.
 *  - Bare call tokens (`remove(`, `pop(`) match BOTH standalone calls (`int(x)`) AND method calls (`items.remove(x)`)
 *    while still enforcing left identifier boundaries (`print(` / `point(` never match `int(`).
 *  - Literal requirements (`"`, `f"`, `'w'`, `'a'`, `siddhartha.txt`) are matched against comment-stripped code.
 *  - Valid Python alternatives are accepted:
 *      * `import math` accepts `from math import ...`
 *      * `class Dog:` accepts `class Dog(object):` / subclasses
 *      * `except:` accepts `except Exception:` / specific exception clauses
 *      * `1 / 0` accepts `1/0` (flexible spacing around operators)
 *      * `[:]` matches slice syntax `expr[a:b]` without matching arbitrary colons like `if True:`
 *
 * NOTE: Formative browser-side practice checks only — never authoritative high-stakes assessment.
 */

/**
 * Strips Python `# ...` comments while preserving string literals intact.
 */
export function stripPythonCommentsOnly(code: string): string {
  const out: string[] = [];
  let i = 0;
  const n = code.length;

  while (i < n) {
    const ch = code[i];
    if (ch === '#') {
      while (i < n && code[i] !== '\n') i++;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const triple = code[i + 1] === ch && code[i + 2] === ch;
      const quote = triple ? ch + ch + ch : ch;
      out.push(quote);
      i += quote.length;
      while (i < n) {
        if (code[i] === '\\' && i + 1 < n) {
          out.push(code[i], code[i + 1]);
          i += 2;
          continue;
        }
        if (triple ? code.slice(i, i + 3) === quote : code[i] === ch) {
          out.push(quote);
          i += quote.length;
          break;
        }
        out.push(code[i]);
        i++;
      }
      continue;
    }
    out.push(ch);
    i++;
  }

  return out.join('');
}

/**
 * Strips Python comments and replaces regular string literal interiors with spaces while
 * PRESERVING f-string `{ ... }` interpolation expressions as code (so `f"{int(x)}"` counts as calling `int(`).
 */
export function stripPythonCommentsAndStrings(code: string): string {
  const out: string[] = [];
  let i = 0;
  const n = code.length;

  while (i < n) {
    const ch = code[i];

    // Comment to end of line
    if (ch === '#') {
      while (i < n && code[i] !== '\n') i++;
      continue;
    }

    // String literal (optionally prefixed with f/r/b/u combinations)
    if (ch === "'" || ch === '"') {
      // Check whether immediately preceded by an f-string prefix (e.g. f", fr", rf", F')
      let p = out.length - 1;
      let prefix = '';
      while (p >= 0 && /[A-Za-z]/.test(out[p])) {
        prefix = out[p] + prefix;
        p--;
      }
      const isFString = /^[fFrRbBuU]+$/.test(prefix) && /[fF]/.test(prefix);

      const triple = code[i + 1] === ch && code[i + 2] === ch;
      const quote = triple ? ch + ch + ch : ch;
      i += quote.length;
      out.push(' ');
      let braceDepth = 0;
      while (i < n) {
        if (code[i] === '\\' && i + 1 < n) {
          i += 2;
          continue;
        }
        if (braceDepth === 0 && (triple ? code.slice(i, i + 3) === quote : code[i] === ch)) {
          i += quote.length;
          break;
        }
        if (isFString) {
          if (code[i] === '{') {
            if (code[i + 1] === '{') {
              i += 2;
              continue;
            }
            braceDepth++;
            out.push(' ');
            i++;
            continue;
          }
          if (code[i] === '}' && braceDepth > 0) {
            braceDepth--;
            out.push(' ');
            i++;
            continue;
          }
          if (braceDepth > 0) {
            out.push(code[i]);
            i++;
            continue;
          }
        }
        if (code[i] === '\n') out.push('\n');
        i++;
      }
      out.push(' ');
      continue;
    }

    out.push(ch);
    i++;
  }

  return out.join('');
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Checks whether a single `mustUse` requirement is satisfied in `code` using syntax-aware token boundaries.
 */
export function hasRequiredTechnique(code: string, requirement: string): boolean {
  const req = requirement.trim();
  if (!req) return true;

  // 1. Comment-teaching lessons explicitly require '#' outside strings
  if (req === '#') {
    let i = 0;
    const n = code.length;
    while (i < n) {
      const ch = code[i];
      if (ch === '#') return true;
      if (ch === "'" || ch === '"') {
        const triple = code[i + 1] === ch && code[i + 2] === ch;
        const q = triple ? ch + ch + ch : ch;
        i += q.length;
        while (i < n) {
          if (code[i] === '\\' && i + 1 < n) { i += 2; continue; }
          if (triple ? code.slice(i, i + 3) === q : code[i] === ch) { i += q.length; break; }
          i++;
        }
        continue;
      }
      i++;
    }
    return false;
  }

  const noComments = stripPythonCommentsOnly(code);

  // 2. Literal / string / f-string / filename requirements (P2A-055)
  // Quote literal requirement e.g. `"` or `'` (p1-3-2)
  if (req === '"' || req === "'") {
    return noComments.includes('"') || noComments.includes("'");
  }
  // f-string requirement e.g. `f"` or `f'` (p9-1-1)
  if (/^[fF]["']$/.test(req)) {
    return /(?<![A-Za-z0-9_])[fFrRbBuU]*[fF][rR]?["']/.test(noComments);
  }
  // Quoted literal token e.g. `'w'`, `'a'`, `"r"` (p7-1-2) — accept single or double quotes
  if (/^(['"])([^'"\n]+)\1$/.test(req)) {
    const inner = req.slice(1, -1);
    const re = new RegExp(`['"]${escapeRegExp(inner)}['"]`);
    return re.test(noComments);
  }
  // Filename literal e.g. `siddhartha.txt`, `numbers.json`, `students.csv` (p7-1-1)
  if (/^[A-Za-z0-9_./-]+\.(?:txt|json|csv|py|bmp|png|svg)$/i.test(req)) {
    return noComments.includes(req);
  }

  const stripped = stripPythonCommentsAndStrings(code);

  // 3. Slice syntax requirement `[:]` (p3-1-5, V8) — requires a colon inside brackets, not `if True:`
  if (req === '[:]') {
    return /\[[^\]\n]*:[^\]\n]*\]/.test(stripped);
  }

  // 4. Valid-alternative rules (P2A-050 residual V7):
  // `import <mod>` also accepts `from <mod> import ...`
  const importMatch = /^import\s+([A-Za-z_][A-Za-z0-9_.]*)$/.exec(req);
  if (importMatch) {
    const mod = escapeRegExp(importMatch[1]);
    return (
      new RegExp(`(?<![A-Za-z0-9_])import\\s+${mod}(?![A-Za-z0-9_])`).test(stripped) ||
      new RegExp(`(?<![A-Za-z0-9_])from\\s+${mod}(?:\\.[A-Za-z0-9_]+)*\\s+import(?![A-Za-z0-9_])`).test(stripped)
    );
  }

  // `class <Name>:` also accepts `class <Name>(object):` or other base classes
  const classMatch = /^class\s+([A-Za-z_][A-Za-z0-9_]*)\s*:$/.exec(req);
  if (classMatch) {
    const cls = escapeRegExp(classMatch[1]);
    return new RegExp(`(?<![A-Za-z0-9_])class\\s+${cls}\\s*(?:\\([^)\\n]*\\))?\\s*:`).test(stripped);
  }

  // `except:` also accepts `except Exception:` / `except ValueError as e:`
  if (req === 'except:') {
    return /(?<![A-Za-z0-9_])except(?:\s+[^:\n]+)?\s*:/.test(stripped);
  }

  // 5. Function or method call requirement ending in '(' e.g. 'int(', 'remove(', 'pop(', 'pg.Rect('
  // Allows leading '.' so bare `remove(` matches `items.remove(x)` (P2A-055), while still blocking `print(` for `int(`.
  if (/^[A-Za-z_][A-Za-z0-9_.]*\($/.test(req)) {
    const fnName = req.slice(0, -1);
    const re = new RegExp(`(?<![A-Za-z0-9_])${escapeRegExp(fnName)}\\s*\\(`);
    return re.test(stripped);
  }

  // 6. Explicit method call requirement starting with '.' e.g. '.append(', '.split(', '.upper('
  if (/^\.[A-Za-z_][A-Za-z0-9_]*\(?$/.test(req)) {
    const endsParen = req.endsWith('(');
    const name = endsParen ? req.slice(1, -1) : req.slice(1);
    const re = new RegExp(`\\.${escapeRegExp(name)}${endsParen ? '\\s*\\(' : '(?![A-Za-z0-9_])'}`);
    return re.test(stripped);
  }

  // 7. Keyword or identifier token e.g. 'for', 'if', 'elif', 'else', 'while', 'def', 'class', 'import', 'return', 'try', 'except'
  if (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(req)) {
    const re = new RegExp(`(?<![A-Za-z0-9_])${escapeRegExp(req)}(?![A-Za-z0-9_])`);
    return re.test(stripped);
  }

  // 8. Multi-word identifier construct e.g. 'raise ValueError', 'from pizza import'
  if (/^[A-Za-z_][A-Za-z0-9_.\s]*$/.test(req)) {
    const parts = req.split(/\s+/).map(escapeRegExp).join('\\s+');
    const re = new RegExp(`(?<![A-Za-z0-9_])${parts}(?![A-Za-z0-9_])`);
    return re.test(stripped);
  }

  // 9. Assignment '=' (not '==', '!=', '<=', '>=')
  if (req === '=') {
    return /(?<![=!<>])=(?!=)/.test(stripped);
  }

  // 10. Expression/operator patterns with flexible spacing (e.g. `1 / 0` matches `1/0`, `try:` matches `try :`)
  if (/\s/.test(req)) {
    const tokens = req.split(/\s+/).filter(Boolean);
    const pattern = tokens
      .map((tok, idx) => {
        const escaped = escapeRegExp(tok);
        if (idx === 0) return escaped;
        const prev = tokens[idx - 1];
        const bothWords = /[A-Za-z0-9_]$/.test(prev) && /^[A-Za-z0-9_]/.test(tok);
        return (bothWords ? '\\s+' : '\\s*') + escaped;
      })
      .join('');
    return new RegExp(pattern).test(stripped);
  }

  return stripped.includes(req);
}

/**
 * Returns the list of missing required techniques from `mustUse`.
 */
export function checkRequiredTechniques(code: string, mustUse: string[] | undefined): string[] {
  if (!mustUse || mustUse.length === 0) return [];
  return mustUse.filter((req) => !hasRequiredTechnique(code, req));
}
