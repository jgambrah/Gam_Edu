/**
 * Syntax-aware programming technique validator for formative browser-side checks (P2A-050).
 *
 * Replaces raw `code.includes(token)` substring checks so:
 *  - `print(` NEVER satisfies a requirement for `int(`.
 *  - Comments (`# ...`) and string literals (`"int(1)"`) NEVER satisfy code-technique checks
 *    (except when the requirement itself is `'#'` for a comment-writing lesson).
 *  - Identifier boundaries are enforced for keywords (`for`, `if`, `while`, `def`, `class`, `import`, `return`, etc.)
 *    and function/method calls (`int(`, `len(`, `.append(`, etc.).
 *
 * NOTE: These are formative browser-side practice checks only — never authoritative high-stakes assessment.
 */

/**
 * Strips Python comments and replaces string literal interiors with spaces while preserving line structure.
 * Handles single/double quotes, triple-quoted strings, and escaped quotes deterministically.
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

    // String literal (single, double, or triple-quoted)
    if (ch === "'" || ch === '"') {
      const triple = code[i + 1] === ch && code[i + 2] === ch;
      const quote = triple ? ch + ch + ch : ch;
      i += quote.length;
      out.push(' ');
      while (i < n) {
        if (code[i] === '\\' && i + 1 < n) {
          i += 2;
          continue;
        }
        if (triple ? code.slice(i, i + 3) === quote : code[i] === ch) {
          i += quote.length;
          break;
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

  // Comment-teaching lessons explicitly require '#'
  if (req === '#') {
    // Must have an actual comment outside string literals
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

  const stripped = stripPythonCommentsAndStrings(code);

  // Function or constructor call requirement ending in '(' e.g. 'int(', 'input(', 'range(', 'len('
  if (/^[A-Za-z_][A-Za-z0-9_]*\($/.test(req)) {
    const fnName = req.slice(0, -1);
    const re = new RegExp(`(?<![A-Za-z0-9_.])${escapeRegExp(fnName)}\\s*\\(`);
    return re.test(stripped);
  }

  // Method call requirement starting with '.' e.g. '.append(', '.split(', '.upper('
  if (/^\.[A-Za-z_][A-Za-z0-9_]*\(?$/.test(req)) {
    const endsParen = req.endsWith('(');
    const name = endsParen ? req.slice(1, -1) : req.slice(1);
    const re = new RegExp(`\\.${escapeRegExp(name)}${endsParen ? '\\s*\\(' : '(?![A-Za-z0-9_])'}`);
    return re.test(stripped);
  }

  // Keyword or identifier token e.g. 'for', 'if', 'elif', 'else', 'while', 'def', 'class', 'import', 'return', 'try', 'except'
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(req)) {
    const re = new RegExp(`(?<![A-Za-z0-9_])${escapeRegExp(req)}(?![A-Za-z0-9_])`);
    return re.test(stripped);
  }

  // Multi-word construct e.g. 'for ', 'if ', 'from ... import'
  if (/^[A-Za-z_][A-Za-z0-9_\s]*$/.test(req)) {
    const parts = req.split(/\s+/).map(escapeRegExp).join('\\s+');
    const re = new RegExp(`(?<![A-Za-z0-9_])${parts}(?![A-Za-z0-9_])`);
    return re.test(stripped);
  }

  // Operators and punctuation (e.g. '==', '>=', '!=', '%', '+', '*', '[', '{', ':')
  if (req === '=') {
    // Assignment '=', not '==', '!=', '<=', '>='
    return /(?<![=!<>])=(?!=)/.test(stripped);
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
