/**
 * Inventory-wide regression guard for Python Academy (63 built-in lessons) & Logic Lab (43 built-in missions)
 * covering P2A-055, P2A-056, P2A-057, P2A-050 valid alternatives, and P2A-053/V4/V8 content corrections.
 */
import { describe, expect, it } from 'vitest';
import { PYTHON_ACADEMY_CURRICULUM, PYTHON_CHEAT_SHEETS } from '@/lib/python-academy-data';
import { IGCSE_CH8_PYTHON_PHASE } from '@/lib/python-ch8-missions';
import { CURRICULUM as LOGIC_LAB_MISSIONS } from '@/lib/logic-lab-data';
import { checkRequiredTechniques, hasRequiredTechnique } from './technique-validator';

const CORE_ACADEMY_LESSONS = PYTHON_ACADEMY_CURRICULUM.flatMap((phase) =>
  phase.mainTopics.flatMap((topic) => topic.lessons),
);
const IGCSE_CH8_LESSONS = IGCSE_CH8_PYTHON_PHASE.mainTopics.flatMap((topic) => topic.lessons);
const ALL_ACADEMY_LESSONS = [...CORE_ACADEMY_LESSONS, ...IGCSE_CH8_LESSONS];

describe('P2A-055 / P2A-056: inventory-wide reference-starter mustUse verification', () => {
  it('verified built-in inventory counts: 63 core Python Academy lessons (+ 9 IGCSE Ch8), 16 cheat sheets (32 snippets), 43 Logic Lab missions', () => {
    expect(CORE_ACADEMY_LESSONS).toHaveLength(63);
    expect(IGCSE_CH8_LESSONS).toHaveLength(9);
    expect(ALL_ACADEMY_LESSONS).toHaveLength(72);
    expect(PYTHON_CHEAT_SHEETS).toHaveLength(16);
    expect(PYTHON_CHEAT_SHEETS.reduce((acc, s) => acc + s.snippets.length, 0)).toBe(32);
    expect(LOGIC_LAB_MISSIONS).toHaveLength(43);
  });

  it('every single built-in Python Academy reference starter (72/72) satisfies its own mustUse requirements', () => {
    const failures: Array<{ id: string; missing: string[] }> = [];
    for (const lesson of ALL_ACADEMY_LESSONS) {
      const missing = checkRequiredTechniques(lesson.startingCode, lesson.mustUse);
      if (missing.length > 0) {
        failures.push({ id: lesson.id, missing });
      }
    }
    expect(failures).toEqual([]);
  });

  it('all 6 previously regressed P2A-055 lessons + P2A-056 p8-2-1 + p3-1-5 slicing pass their checks', () => {
    const byId = new Map(ALL_ACADEMY_LESSONS.map((l) => [l.id, l]));
    for (const id of ['p1-3-2', 'p2-2-4', 'p3-1-3', 'p3-1-5', 'p7-1-1', 'p7-1-2', 'p8-2-1', 'p9-1-1']) {
      const lesson = byId.get(id);
      expect(lesson, `lesson ${id} must exist`).toBeDefined();
      expect(checkRequiredTechniques(lesson!.startingCode, lesson!.mustUse)).toEqual([]);
    }

    // p3-1-5 slicing rejects non-slice colons (e.g. `if True:`) and accepts real slices
    expect(hasRequiredTechnique('if True:\n    first_two = ["sam", "bob"]', '[:]')).toBe(false);
    expect(hasRequiredTechnique('first_two = finishers[:2]', '[:]')).toBe(true);
    expect(hasRequiredTechnique('first_two = finishers[0:2]', '[:]')).toBe(true);

    // P2A-057 shim disclosure present in p8-2-1 and p8-2-2
    expect(byId.get('p8-2-1')!.theory).toMatch(/shim/i);
    expect(byId.get('p8-2-2')!.theory).toMatch(/shim/i);
  });

  it('P2A-050 valid-alternative patterns are accepted without reverting to unreliable substring checks', () => {
    // 1. import math vs from math import sqrt
    expect(hasRequiredTechnique('from math import sqrt\nprint(sqrt(16))', 'import math')).toBe(true);
    // 2. class Dog: vs class Dog(object):
    expect(hasRequiredTechnique('class Dog(object):\n    pass', 'class Dog:')).toBe(true);
    // 3. 1 / 0 vs 1/0
    expect(hasRequiredTechnique('x = 1/0', '1 / 0')).toBe(true);
    // 4. except: vs except Exception:
    expect(hasRequiredTechnique('try:\n    x = 1/0\nexcept Exception:\n    pass', 'except:')).toBe(true);
    // 5. int( inside an f-string expression
    expect(hasRequiredTechnique('print(f"Total: {int(input())}")', 'int(')).toBe(true);

    // Substring look-alike MUST STILL BE REJECTED
    expect(hasRequiredTechnique('print("42")', 'int(')).toBe(false);
    expect(hasRequiredTechnique('print("int(42)")', 'int(')).toBe(false);
    expect(hasRequiredTechnique('# int(42)\nprint(42)', 'int(')).toBe(false);
  });

  it('Logic Lab missions 6, 20, 25, 27 enforce real concepts (no literal-print bypass or hidden variable name) while preserving missions 0 and 1', () => {
    const byId = new Map(LOGIC_LAB_MISSIONS.map((m) => [m.id, m]));
    // Missions 0 and 1 remain print exercises
    expect(byId.get(0)!.mustUse || []).toEqual([]);
    expect(byId.get(1)!.mustUse || []).toEqual([]);

    // Mission 6 rejects literal print and accepts if/else
    expect(checkRequiredTechniques("print('Bigger')", byId.get(6)!.mustUse)).toEqual(['if', 'else']);
    expect(checkRequiredTechniques("if 10 > 5:\n    print('Bigger')\nelse:\n    print('Smaller')", byId.get(6)!.mustUse)).toEqual([]);

    // Mission 20 accepts any variable name using [0]
    expect(checkRequiredTechniques("word = 'Python'\nprint(word[0])", byId.get(20)!.mustUse)).toEqual([]);
    expect(checkRequiredTechniques("print('P')", byId.get(20)!.mustUse)).toEqual(['[0]']);

    // Mission 25 rejects literal print and accepts open(
    expect(checkRequiredTechniques("print('Writing to file...')", byId.get(25)!.mustUse)).toEqual(['open(']);
    expect(checkRequiredTechniques("f = open('test.txt', 'w')\nf.write('Hi')\nf.close()\nprint('Writing to file...')", byId.get(25)!.mustUse)).toEqual([]);

    // Mission 27 requires both import random and randint(
    expect(checkRequiredTechniques("import random\nprint('Random Number')", byId.get(27)!.mustUse)).toEqual(['randint(']);
    expect(checkRequiredTechniques("import random\nrandom.randint(1,10)\nprint('Random Number')", byId.get(27)!.mustUse)).toEqual([]);
  });
});
