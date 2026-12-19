// C-13 independent numeric-comparison probes (Claude). Expected values derived by hand from exact decimal arithmetic,
// independent of the H-03 implementation. Copy to src/lib/coding-platform/ in an isolated worktree and run with vitest.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { matchPredictionAnswer } from './visual-execution';

type M = 'approximate-numeric' | 'numeric' | 'exact-numeric' | 'strict-type' | 'exact-string' | 'boolean' | 'auto' | 'collection';
// [id, learner, expected, mode, tol, expectedResult]
const cases: [string, string, string, M, number | undefined, boolean][] = [
  // tolerance, inclusive, exact decimal
  ['t01_0.4_vs_0.3_tol0.1', '0.4', '0.3', 'approximate-numeric', 0.1, true],
  ['t02_0.3_vs_0.4_tol0.1', '0.3', '0.4', 'approximate-numeric', 0.1, true],
  ['t03_0.5_vs_0.3_tol0.1', '0.5', '0.3', 'approximate-numeric', 0.1, false],
  ['t04_0.30000000000000004_vs_0.3_tol0', '0.30000000000000004', '0.3', 'approximate-numeric', 0, false],
  ['t05_0.3_vs_0.30_tol0', '0.3', '0.30', 'approximate-numeric', 0, true],
  ['t06_1.1_vs_1_tol0.1', '1.1', '1', 'approximate-numeric', 0.1, true],
  ['t07_0.7_vs_0.6_tol0.1', '0.7', '0.6', 'approximate-numeric', 0.1, true],
  ['t08_0.8_vs_0.6_tol0.1', '0.8', '0.6', 'approximate-numeric', 0.1, false],
  ['t09_neg_-0.4_vs_-0.3_tol0.1', '-0.4', '-0.3', 'approximate-numeric', 0.1, true],
  ['t10_cross_zero_-0.05_vs_0.05_tol0.1', '-0.05', '0.05', 'approximate-numeric', 0.1, true],
  ['t11_cross_zero_-0.06_vs_0.05_tol0.1', '-0.06', '0.05', 'approximate-numeric', 0.1, false],
  ['t12_tol_0.01_3.14_vs_3.1416', '3.14', '3.1416', 'approximate-numeric', 0.01, true],
  ['t13_tol_0.001_3.14_vs_3.1416', '3.14', '3.1416', 'approximate-numeric', 0.001, false],
  ['t14_tol_sci_1e-7', '0.0000001', '0', 'approximate-numeric', 1e-7, true],
  ['t15_tol_sci_1e-7_over', '0.00000011', '0', 'approximate-numeric', 1e-7, false],
  ['t16_tol_large_1e21', '1e21', '0', 'approximate-numeric', 1e21, true],
  ['t17_tol_negative', '1', '1', 'approximate-numeric', -0.1, false],
  ['t18_tol_NaN', '1', '1', 'approximate-numeric', NaN, false],
  ['t19_tol_Infinity', '1', '99', 'approximate-numeric', Infinity, false],
  ['t20_tol_missing', '1', '1', 'approximate-numeric', undefined, false],
  ['t21_sci_learner_1.5e1_vs_15', '1.5e1', '15', 'approximate-numeric', 0, true],
  ['t22_leading_plus_+2_vs_2', '+2', '2', 'approximate-numeric', 0, true],
  ['t23_dot_leading_.5_vs_0.5', '.5', '0.5', 'approximate-numeric', 0, true],
  ['t24_trailing_dot_5._vs_5', '5.', '5', 'approximate-numeric', 0, true],
  ['t25_neg_zero_-0_vs_0', '-0', '0', 'approximate-numeric', 0, true],
  // large integers / zero tolerance
  ['t26_big_adjacent_tol0', '10000000000000001', '10000000000000000', 'approximate-numeric', 0, false],
  ['t27_big_adjacent_tol1', '10000000000000001', '10000000000000000', 'approximate-numeric', 1, true],
  ['t28_big_adjacent_tol0.5', '10000000000000001', '10000000000000000', 'approximate-numeric', 0.5, false],
  ['t29_huge_int_equal', '123456789012345678901234567890', '123456789012345678901234567890', 'approximate-numeric', 0, true],
  ['t30_huge_int_off_by_one', '123456789012345678901234567891', '123456789012345678901234567890', 'approximate-numeric', 0, false],
  ['t31_huge_int_off_by_one_numeric', '123456789012345678901234567891', '123456789012345678901234567890', 'numeric', undefined, false],
  ['t32_numeric_equiv_1e2_100', '1e2', '100', 'numeric', undefined, true],
  ['t33_numeric_equiv_12.0_12', '12.0', '12', 'numeric', undefined, true],
  ['t34_numeric_equiv_0.30000000000000004', '0.30000000000000004', '0.3', 'numeric', undefined, false],
  ['t35_auto_0.30000000000000004_vs_0.3', '0.30000000000000004', '0.3', 'auto', undefined, false],
  ['t36_auto_0.3_vs_0.30', '0.3', '0.30', 'auto', undefined, true],
  // underflow / extreme exponents
  ['t37_1e-400_vs_0_tol0', '1e-400', '0', 'approximate-numeric', 0, false],
  ['t38_1e-400_vs_0_tol1e-399', '1e-400', '0', 'approximate-numeric', 1e-300, true],
  ['t39_adjacent_unsafe_exp', '1e9007199254740993', '1e9007199254740992', 'numeric', undefined, false],
  ['t40_adjacent_unsafe_exp_tol0', '1e9007199254740993', '1e9007199254740992', 'approximate-numeric', 0, false],
  ['t41_same_unsafe_exp', '1e9007199254740993', '1e9007199254740993', 'approximate-numeric', 0, true],
  ['t42_far_scales_small_vs_half_tol1', '1e-600', '0.5', 'approximate-numeric', 1, true], // |1e-600-0.5| = 0.4999.. <= 1
  ['t43_far_scales_big_vs_small_tol1', '1e600', '1', 'approximate-numeric', 1, false],
  ['t44_far_scales_equal_value_diff_repr', '1e600', '1000e597', 'approximate-numeric', 0, true],
  ['t45_exp_neg_unsafe', '1e-9007199254740993', '0', 'approximate-numeric', 1, true], // |tiny| <= 1
  // oversized / invalid / typing
  ['t46_oversized_input', '9'.repeat(129), '9'.repeat(129), 'numeric', undefined, false],
  ['t47_len128_ok', '9'.repeat(128), '9'.repeat(128), 'numeric', undefined, true],
  ['t48_invalid_abc', 'abc', '3', 'approximate-numeric', 1, false],
  ['t49_invalid_1e', '1e', '1', 'approximate-numeric', 0, false],
  ['t50_invalid_empty', '', '1', 'approximate-numeric', 0, false],
  ['t51_invalid_nan', 'NaN', '1', 'approximate-numeric', 1, false],
  ['t52_invalid_infinity', 'Infinity', '1', 'approximate-numeric', 1, false],
  ['t53_invalid_hex', '0x10', '16', 'approximate-numeric', 0, false],
  ['t54_invalid_commas', '1,000', '1000', 'approximate-numeric', 0, false],
  ['t55_invalid_two_dots', '1.2.3', '1.2', 'approximate-numeric', 5, false],
  ['t56_exact_numeric_12_vs_12.0', '12', '12.0', 'exact-numeric', undefined, false],
  ['t57_strict_12_vs_"12"', '"12"', '12', 'strict-type', undefined, false],
  ['t58_exact_string_case', 'abc', 'ABC', 'exact-string', undefined, false],
  ['t59_bool_1_vs_True', '1', 'True', 'boolean', undefined, false],
  ['t60_bool_True', 'True', 'True', 'boolean', undefined, true],
  ['t61_collection_order', '[1, 2]', '[2, 1]', 'collection', undefined, false],
  ['t62_collection_equal_quotes', "['a', 'b']", '["a", "b"]', 'collection', undefined, true],
  ['t63_auto_string_case', 'Hello', "'hello'", 'auto', undefined, false],
  ['t64_auto_string_quotes', 'hello', "'hello'", 'auto', undefined, true],
  ['t65_numeric_string_vs_number', '"12"', '12', 'numeric', undefined, false],
];

describe('c13 numeric probes', () => {
  it('records all cases', () => {
    const rows: any[] = [];
    for (const [id, l, e, mode, tol, want] of cases) {
      const t0 = performance.now();
      let got: boolean | string;
      try { got = matchPredictionAnswer(l.length > 40 ? l : l, e, mode, { numericTolerance: tol }); } catch (err: any) { got = 'THROW ' + err.message; }
      rows.push({ id, learner: l.length > 40 ? l.slice(0, 20) + `…(${l.length})` : l, expected: e.length > 40 ? e.slice(0, 20) + `…(${e.length})` : e, mode, tol: String(tol), want, got, ms: +(performance.now() - t0).toFixed(2), pass: got === want });
    }
    // resource bound: pathological inputs must return quickly
    const slow: any[] = [];
    for (const [a, b] of [['1e999999999999999999999999', '1e-999999999999999999999999'], ['9'.repeat(128) + 'e999999999', '1'], ['1e99999999999', '1e-99999999999']]) {
      const t0 = performance.now();
      const got = matchPredictionAnswer(a.slice(0, 128), b, 'approximate-numeric', { numericTolerance: 1 });
      slow.push({ a: a.slice(0, 24), b: b.slice(0, 24), got, ms: +(performance.now() - t0).toFixed(2) });
    }
    fs.writeFileSync(process.env.C13_NUM_OUT || 'c13-numeric-results.json', JSON.stringify({ rows, slow }, null, 1));
    const failed = rows.filter((r) => !r.pass);
    console.log(`NUMERIC ${rows.length - failed.length}/${rows.length}`, failed.map((f) => f.id + ' got=' + f.got).join(' | '));
    expect(rows.length).toBeGreaterThan(0);
  });
});
