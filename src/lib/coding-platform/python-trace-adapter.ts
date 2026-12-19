/**
 * Phase B — Python Sandbox Visual Execution Trace Adapter (Corrective Iteration 3 / H-03).
 *
 * Resolves CX-03 findings CX03-01, CX03-05, and CX03-06 while preserving all C-11/C-12 fixes:
 * - CX03-01 (Branch accuracy): Pure AST instrumentation wraps `ast.If.test` in `_gam_vex_br(lineno, expr)`
 *   so the ACTUAL executed branch outcome is recorded ONCE without ever re-evaluating learner predicates,
 *   preserving short-circuit evaluation, side effects, inline mutations (`if x==1: x=2`), inline calls
 *   (`if pos(4): k=1`), multiline conditions, comments, nested `if`/`elif`/`else`, AND retaining BOTH
 *   `controlFlow` and `stdoutDelta` for inline prints (`if True: print(5)`).
 * - CX03-05 (Exception context): Captures failing user frame (`line`, `locals`, full `callStack`) on
 *   `event == 'exception'` BEFORE stack unwind, clearing it on normal `event == 'line'` recovery (caught
 *   exceptions) and attaching the exact failing frame + stack to unhandled `'error'` frames (e.g. `module > g > f`
 *   with `a = 0`).
 * - CX03-06 (Console integrity): Delivers final trace envelope OUT-OF-BAND via `_target_ns['__gam_vex_envelope_json__']`
 *   so trace metadata NEVER touches learner `stdout` or `consoleOutput` (0 bytes for no-print programs,
 *   even under frame-inspection probes). Also scrubs any partial-stream delimiter from `_safe_preview`.
 */
import {
  VISUAL_EXECUTION_LIMITS,
  computeRevisionHash,
  createExecutionSessionId,
  measureUtf8Bytes,
  sanitizeVisualExecutionTrace,
  type VisualExecutionFrame,
  type VisualExecutionStatus,
  type VisualExecutionTrace,
} from './visual-execution';

/** Transport budget for out-of-band trace envelope (strictly within 512 KiB `MAX_TRACE_PAYLOAD_BYTES`). */
const MAX_ENVELOPE_TRACE_BYTES = 480_000;

export function buildPythonTraceWrappedCode(
  userCode: string,
  opts: {
    sentinel: string;
    partialSentinel?: string;
    executionSessionId: string;
    sourceRevisionHash: string;
    inputRevisionHash: string;
    maxSteps?: number;
  },
): string {
  const maxSteps = Math.max(
    1,
    Math.min(opts.maxSteps ?? VISUAL_EXECUTION_LIMITS.MAX_TRACE_STEPS, VISUAL_EXECUTION_LIMITS.MAX_TRACE_STEPS),
  );
  const codeJson = JSON.stringify(userCode);
  const sentinelJson = JSON.stringify(opts.sentinel);
  const partialSentinelJson = JSON.stringify(opts.partialSentinel ?? '');
  const sessionJson = JSON.stringify(opts.executionSessionId);
  const srcHashJson = JSON.stringify(opts.sourceRevisionHash);
  const inHashJson = JSON.stringify(opts.inputRevisionHash);

  return `
def _gam_vex_entry(_target_ns):
    import sys as _sys, json as _json, math as _math, types as _types, ast as _ast, traceback as _tb, dis as _dis
    _USER_CODE = ${codeJson}
    _SRC_LINES = _USER_CODE.replace('\\r\\n', '\\n').split('\\n')
    _SENTINEL = ${sentinelJson}
    _PARTIAL_SENTINEL = ${partialSentinelJson}
    _SESSION_ID = ${sessionJson}
    _SRC_HASH = ${srcHashJson}
    _IN_HASH = ${inHashJson}
    _MAX_STEPS = ${maxSteps}
    _MAX_LOCALS = ${VISUAL_EXECUTION_LIMITS.MAX_LOCALS_PER_FRAME}
    _MAX_PREVIEW = ${VISUAL_EXECUTION_LIMITS.MAX_VALUE_PREVIEW_CHARS}
    _MAX_DEPTH = ${VISUAL_EXECUTION_LIMITS.MAX_CALL_STACK_DEPTH}
    _MAX_COL = ${VISUAL_EXECUTION_LIMITS.MAX_COLLECTION_ITEMS}
    _MAX_BYTES = min(${VISUAL_EXECUTION_LIMITS.MAX_TRACE_PAYLOAD_BYTES}, ${MAX_ENVELOPE_TRACE_BYTES})
    _PARTIAL_MILESTONES = {1, 5, 25, 100, 250, _MAX_STEPS}

    # Static AST analysis + semantics-preserving branch-edge instrumentation (CX03-01)
    _class_def_lines = set()
    _if_info = {}
    _if_test_cont_to_head = {}
    _loop_info = {}
    _compiled = None
    _parse_error = None
    try:
        _tree = _ast.parse(_USER_CODE)
        def _collect_lines(nodes):
            out = set()
            for _n in nodes:
                for _sub in _ast.walk(_n):
                    _ln = getattr(_sub, 'lineno', None)
                    if isinstance(_ln, int):
                        out.add(_ln)
            return out
        def _collect_nested_loops(nodes):
            out = set()
            for _n in nodes:
                for _sub in _ast.walk(_n):
                    if isinstance(_sub, (_ast.For, _ast.While, _ast.AsyncFor)):
                        out.add(_sub.lineno)
            return out
        for _node in _ast.walk(_tree):
            if isinstance(_node, _ast.ClassDef):
                _class_def_lines.add(_node.lineno)
            elif isinstance(_node, _ast.If):
                _seg = _ast.get_source_segment(_USER_CODE, _node.test)
                if not _seg:
                    _raw_l = _SRC_LINES[_node.lineno - 1].strip() if 1 <= _node.lineno <= len(_SRC_LINES) else ''
                    _seg = _raw_l
                _seg_clean = ' '.join(_seg.split())
                _b_lines = _collect_lines(_node.body)
                _t_lines = _collect_lines([_node.test]) | {_node.lineno}
                _inline = bool(_node.body) and getattr(_node.body[0], 'lineno', None) == _node.lineno
                _if_info[_node.lineno] = {
                    'cond': _seg_clean,
                    'body_lines': _b_lines,
                    'test_lines': _t_lines,
                    'inline': _inline,
                }
                for _tl in _t_lines:
                    if _tl != _node.lineno:
                        _if_test_cont_to_head[_tl] = _node.lineno
            elif isinstance(_node, (_ast.For, _ast.While)):
                _b_lines = _collect_lines(_node.body)
                _inline = bool(_node.body) and getattr(_node.body[0], 'lineno', None) == _node.lineno
                _loop_info[_node.lineno] = {
                    'body_lines': _b_lines,
                    'nested_loops': _collect_nested_loops(_node.body),
                    'inline': _inline,
                }

        # Wrap every ast.If.test with _gam_vex_br(lineno, test) so the ACTUAL branch decision is recorded ONCE
        class _BranchInstrumenter(_ast.NodeTransformer):
            def visit_If(self, node):
                self.generic_visit(node)
                _call = _ast.Call(
                    func=_ast.Name(id='_gam_vex_br', ctx=_ast.Load()),
                    args=[_ast.Constant(value=int(node.lineno)), node.test],
                    keywords=[],
                )
                _ast.copy_location(_call, node.test)
                node.test = _call
                return node

        _tree = _BranchInstrumenter().visit(_tree)
        _ast.fix_missing_locations(_tree)
        _compiled = compile(_tree, '<user_code>', 'exec')
    except SyntaxError as _syn:
        _parse_error = _syn

    _ref_map = {}
    _ref_counter = [0]
    _frames = []
    _expected_frame_count = [0]
    _prev_fp_stack = [{}]
    _pending_stack = []
    _loop_counts_stack = [{}]
    _exc_stack = []
    _exc_snapshot = [None]
    _exc_snaps = {}  # C13-02: first-raise snapshot per exception OBJECT (survives except/finally/with lines and bare re-raise), bounded
    _branch_outcomes = {}
    _truncated = [False]
    _truncated_reason = [None]
    _tampered = [False]
    _nondet = set()
    _stack = []

    _orig_stdout = _sys.stdout
    _step_stdout_buf = []

    class _StdoutTee:
        def write(self, s):
            if isinstance(s, str) and s:
                _step_stdout_buf.append(s)
            return _orig_stdout.write(s)
        def flush(self):
            return _orig_stdout.flush()
        def __getattr__(self, attr):
            return getattr(_orig_stdout, attr)

    def _take_stdout_delta():
        if not _step_stdout_buf:
            return None
        delta = ''.join(_step_stdout_buf)
        _step_stdout_buf.clear()
        return delta

    def _scrub_delims(s):
        if _SENTINEL and _SENTINEL in s:
            s = s.replace(_SENTINEL, '[redacted]')
        if _PARTIAL_SENTINEL and _PARTIAL_SENTINEL in s:
            s = s.replace(_PARTIAL_SENTINEL, '[redacted]')
        return s

    def _trunc(s, n=_MAX_PREVIEW):
        s = _scrub_delims(s)
        return s if len(s) <= n else (s[:n - 1] + '…')

    def _get_ref(obj):
        oid = id(obj)
        if oid not in _ref_map:
            _ref_counter[0] += 1
            _ref_map[oid] = f"ref#{_ref_counter[0]}"
        return _ref_map[oid]

    def _safe_preview(val, depth=0):
        t = type(val)
        if val is None:
            return ('None', 'None', None)
        if t is bool:
            return ('bool', 'True' if val else 'False', None)
        if t is int:
            return ('int', _trunc(str(val)), None)
        if t is float:
            if _math.isnan(val):
                return ('float', 'NaN', None)
            if _math.isinf(val):
                return ('float', 'Infinity' if val > 0 else '-Infinity', None)
            if val == 0.0:
                val = 0.0
            return ('float', _trunc(repr(val)), None)
        if t is str:
            return ('str', _trunc(str.__repr__(val)), None)
        if t is _types.FunctionType:
            return ('other', _trunc(f"function {getattr(val, '__name__', 'fn')}()"), None)
        if depth >= 2:
            return ('other', f"<{t.__name__}>", None)
        if t is list:
            parts = [_safe_preview(x, depth + 1)[1] for x in val[:_MAX_COL]]
            if len(val) > _MAX_COL:
                parts.append('…')
            return ('list', _trunc('[' + ', '.join(parts) + ']'), _get_ref(val))
        if t is tuple:
            parts = [_safe_preview(x, depth + 1)[1] for x in val[:_MAX_COL]]
            if len(val) > _MAX_COL:
                parts.append('…')
            return ('tuple', _trunc('(' + ', '.join(parts) + ')'), None)
        if t is dict:
            keys = list(val.keys())
            parts = [f"{_safe_preview(k, depth + 1)[1]}: {_safe_preview(val[k], depth + 1)[1]}" for k in keys[:_MAX_COL]]
            if len(keys) > _MAX_COL:
                parts.append('…')
            return ('dict', _trunc('{' + ', '.join(parts) + '}'), _get_ref(val))
        if t is set:
            items = sorted([_safe_preview(x, depth + 1)[1] for x in val])[:_MAX_COL]
            if len(val) > _MAX_COL:
                items.append('…')
            return ('set', _trunc('{' + ', '.join(items) + '}'), None)
        return ('other', _trunc(f"{t.__name__} value"), None)

    def _full_fp(val, depth=0):
        t = type(val)
        if val is None:
            return 'N'
        if t is bool:
            return 'B1' if val else 'B0'
        if t is int:
            return f"I:{val}"
        if t is float:
            if _math.isnan(val):
                return 'F:NaN'
            if _math.isinf(val):
                return 'F:+Inf' if val > 0 else 'F:-Inf'
            return f"F:{0.0 if val == 0.0 else repr(val)}"
        if t is str:
            return f"S:{len(val)}:{hash(val)}"
        if depth >= 3:
            return f"O:{t.__name__}"
        if t is list:
            return f"L:{len(val)}:[{','.join(_full_fp(x, depth + 1) for x in val[:512])}]"
        if t is tuple:
            return f"T:{len(val)}:({','.join(_full_fp(x, depth + 1) for x in val[:512])})"
        if t is dict:
            return f"D:{len(val)}:{{{','.join(_full_fp(k, depth + 1) + '=' + _full_fp(v, depth + 1) for k, v in list(val.items())[:512])}}}"
        if t is set:
            return f"E:{len(val)}:{{{','.join(sorted(_full_fp(x, depth + 1) for x in list(val)[:512]))}}}"
        return f"O:{t.__name__}:{_get_ref(val)}"

    def _gam_vex_br(_lineno, _val):
        # Evaluates truthiness ONCE and records the actual branch decision for the active caller frame
        _b = bool(_val)
        try:
            _caller = _sys._getframe(1)
            _branch_outcomes[(id(_caller), int(_lineno))] = _b
        except Exception:
            pass
        return _b

    def _build_locals_and_collections(py_frame, prev_fp, update_prev=True):
        loc_items = []
        col_views = []
        cur_fp = {}
        raw_locals = py_frame.f_locals or {}
        names = [k for k in raw_locals.keys() if isinstance(k, str) and not k.startswith('__') and not k.startswith('_gam_') and not k.startswith('.')]
        for name in names[:_MAX_LOCALS]:
            v = raw_locals[name]
            tag, prev, ref_id = _safe_preview(v)
            fp = _full_fp(v)
            cur_fp[name] = fp
            entry = {
                'name': name,
                'typeTag': tag,
                'valuePreview': prev,
                'changed': prev_fp.get(name) != fp,
            }
            if ref_id is not None:
                entry['refId'] = ref_id
            loc_items.append(entry)
            if type(v) is list:
                c_entries = [
                    {'key': str(idx), 'valuePreview': _safe_preview(item, 1)[1], 'highlighted': False}
                    for idx, item in enumerate(v[:_MAX_COL])
                ]
                col_views.append({
                    'name': name,
                    'kind': 'list',
                    'displayMode': 'value-snapshot',
                    'refId': ref_id,
                    'entries': c_entries,
                    'totalLength': len(v),
                    'truncated': len(v) > _MAX_COL,
                })
            elif type(v) is dict:
                d_keys = list(v.keys())
                c_entries = [
                    {'key': _trunc(str(dk), 40), 'valuePreview': _safe_preview(v[dk], 1)[1], 'highlighted': False}
                    for dk in d_keys[:_MAX_COL]
                ]
                col_views.append({
                    'name': name,
                    'kind': 'dict',
                    'displayMode': 'value-snapshot',
                    'refId': ref_id,
                    'entries': c_entries,
                    'totalLength': len(d_keys),
                    'truncated': len(d_keys) > _MAX_COL,
                })
        if update_prev:
            prev_fp.clear()
            prev_fp.update(cur_fp)
        return (loc_items, col_views)

    def _emit_partial_snapshot(force=False):
        if not _PARTIAL_SENTINEL:
            return
        if not force and len(_frames) not in _PARTIAL_MILESTONES:
            return
        try:
            _snap = _frames[:200]
            _payload = _json.dumps({'frames': _snap}, separators=(',', ':'))
            if _PARTIAL_SENTINEL not in _payload and len(_payload.encode('utf-8')) <= 96_000:
                _orig_stdout.write(f"\\n{_PARTIAL_SENTINEL}{_payload}{_PARTIAL_SENTINEL}\\n")
                _orig_stdout.flush()
        except Exception:
            pass

    def _append_frame(frame_obj):
        _frames.append(frame_obj)
        _expected_frame_count[0] += 1
        _emit_partial_snapshot(force=False)

    def _classify_line(py_frame, lineno, next_lineno, stdout_delta):
        src = _SRC_LINES[lineno - 1].strip() if 1 <= lineno <= len(_SRC_LINES) else ''
        # CX03-01: Check branch BEFORE stdout_delta so inline prints like 'if True: print(5)' preserve BOTH branchTaken AND stdoutDelta!
        if lineno in _if_info:
            info = _if_info[lineno]
            _key = (id(py_frame), int(lineno))
            if _key in _branch_outcomes:
                taken = _branch_outcomes.pop(_key)
            else:
                taken = (next_lineno is not None and next_lineno in info['body_lines'])
            return ('branch', src, {'branchCondition': _trunc(info['cond'], 80), 'branchTaken': bool(taken)}, False)
        if stdout_delta:
            return ('output', src, None, False)
        if lineno in _loop_info:
            linfo = _loop_info[lineno]
            counts = _loop_counts_stack[-1] if _loop_counts_stack else {}
            entering = (
                (next_lineno is not None and next_lineno in linfo['body_lines']) or
                (linfo['inline'] and next_lineno == lineno)
            )
            if entering:
                counts[lineno] = counts.get(lineno, 0) + 1
                for _nl in linfo['nested_loops']:
                    counts.pop(_nl, None)
                return ('loop-iter', src, {'loopLabel': _trunc(src, 80), 'iteration': counts[lineno]}, False)
            else:
                counts.pop(lineno, None)
                for _nl in linfo['nested_loops']:
                    counts.pop(_nl, None)
                return ('line', src, None, True)
        return ('line', src, None, False)

    def _snapshot_frame(py_frame, lineno, event_kind, stack_override=None, fp_dict=None, ret_val=None, next_lineno=None):
        if _truncated[0]:
            return
        if len(_frames) >= _MAX_STEPS:
            _truncated[0] = True
            _truncated_reason[0] = f"Trace cap reached ({_MAX_STEPS} steps)."
            _append_frame({
                'stepIndex': len(_frames),
                'label': 'Trace truncated',
                'detail': _truncated_reason[0],
                'eventKind': 'truncated',
                'locals': _frames[-1]['locals'] if _frames else [],
                'callStack': list(_stack[:_MAX_DEPTH]),
            })
            _emit_partial_snapshot(force=True)
            return

        stdout_delta = _take_stdout_delta() if event_kind == 'line' else None
        control_flow = None
        src_label = f"Line {lineno}"
        if event_kind == 'line':
            event_kind, src_text, control_flow, skip_frame = _classify_line(py_frame, lineno, next_lineno, stdout_delta)
            if skip_frame:
                return
            src_label = _trunc(src_text or f"Line {lineno}", 100)
        elif event_kind == 'call':
            fn_name = py_frame.f_code.co_name
            src_label = f"Enter {fn_name}()"
        elif event_kind == 'return':
            fn_name = py_frame.f_code.co_name
            src_label = f"Return from {fn_name}()"

        prev_fp = fp_dict if fp_dict is not None else (_prev_fp_stack[-1] if _prev_fp_stack else {})
        loc_items, col_views = _build_locals_and_collections(py_frame, prev_fp, update_prev=True)

        active_stack = stack_override if stack_override is not None else _stack
        stack_copy = [dict(s) for s in active_stack[:_MAX_DEPTH]]
        if event_kind == 'return' and stack_copy:
            stack_copy[-1]['returnPreview'] = _safe_preview(ret_val)[1]

        frame_obj = {
            'stepIndex': len(_frames),
            'line': int(lineno),
            'label': src_label,
            'eventKind': event_kind,
            'locals': loc_items,
            'callStack': stack_copy if stack_copy else [{'fnName': '<module>', 'depth': 0, 'argsPreview': ''}],
        }
        if control_flow:
            frame_obj['controlFlow'] = control_flow
        if col_views:
            frame_obj['collectionViews'] = col_views
        if stdout_delta:
            frame_obj['stdoutDelta'] = _trunc(stdout_delta, 200)
        _append_frame(frame_obj)

    def _tracer(py_frame, event, arg):
        if py_frame.f_code.co_filename != '<user_code>':
            return None
        if _truncated[0]:
            return None
        if event == 'call':
            fn_name = py_frame.f_code.co_name
            if fn_name in ('<listcomp>', '<dictcomp>', '<setcomp>', '<genexpr>') or py_frame.f_lineno in _class_def_lines:
                return None
            if len(_stack) >= _MAX_DEPTH:
                _truncated[0] = True
                _truncated_reason[0] = f"Call stack depth limit reached ({_MAX_DEPTH})."
                _append_frame({
                    'stepIndex': len(_frames),
                    'label': 'Trace truncated',
                    'detail': _truncated_reason[0],
                    'eventKind': 'truncated',
                    'locals': _frames[-1]['locals'] if _frames else [],
                    'callStack': list(_stack[:_MAX_DEPTH]),
                })
                _emit_partial_snapshot(force=True)
                return None
            arg_count = py_frame.f_code.co_argcount
            arg_names = py_frame.f_code.co_varnames[:arg_count]
            args_str = ', '.join(f"{a}={_safe_preview(py_frame.f_locals.get(a))[1]}" for a in arg_names)
            _stack.append({'fnName': fn_name, 'depth': len(_stack), 'argsPreview': _trunc(args_str)})
            _prev_fp_stack.append({})
            _pending_stack.append(None)
            _loop_counts_stack.append({})
            _exc_stack.append(False)
            if fn_name != '<module>':
                _snapshot_frame(py_frame, py_frame.f_lineno, 'call', stack_override=_stack, fp_dict=_prev_fp_stack[-1])
            return _tracer
        if event == 'line':
            # Normal execution resumed (e.g. inside an except handler): clear this frame's unwinding flag (snapshots are per exception object and are NOT cleared here)
            if _exc_stack:
                _exc_stack[-1] = False
            cur_ln = py_frame.f_lineno
            if _pending_stack and _pending_stack[-1] is not None:
                prev_lineno = _pending_stack[-1]
                # Multiline if-predicate continuation (including CPython 3.11 jump back to head line before _gam_vex_br call)
                if prev_lineno in _if_info and cur_ln in _if_info[prev_lineno]['test_lines'] and (id(py_frame), int(prev_lineno)) not in _branch_outcomes:
                    return _tracer
                _snapshot_frame(py_frame, prev_lineno, 'line', stack_override=_stack, fp_dict=_prev_fp_stack[-1], next_lineno=cur_ln)
            if _pending_stack:
                _pending_stack[-1] = _if_test_cont_to_head.get(cur_ln, cur_ln)
            return _tracer
        if event == 'exception':
            if _exc_stack:
                _exc_stack[-1] = True
            # CX03-05: Capture failing frame, its locals, and full user call stack BEFORE stack unwind!
            _exc_obj = arg[1] if isinstance(arg, tuple) and len(arg) > 1 else None
            if _exc_obj is not None and id(_exc_obj) not in _exc_snaps:
                _prev_fp = _prev_fp_stack[-1] if _prev_fp_stack else {}
                _err_locs, _err_cols = _build_locals_and_collections(py_frame, _prev_fp, update_prev=False)
                if len(_exc_snaps) >= 32:
                    del _exc_snaps[next(iter(_exc_snaps))]
                _exc_snaps[id(_exc_obj)] = (_exc_obj, {
                    'line': int(py_frame.f_lineno),
                    'locals': _err_locs,
                    'collectionViews': _err_cols,
                    'callStack': [dict(s) for s in _stack[:_MAX_DEPTH]] if _stack else [{'fnName': '<module>', 'depth': 0, 'argsPreview': ''}],
                })
            if _pending_stack:
                _pending_stack[-1] = None
            return _tracer
        if event == 'return':
            # C13-02: a 'return' trace event during exception unwinding is NOT a real return. Decide from the bytecode that is
            # executing (RETURN_VALUE / YIELD_VALUE = genuine return) instead of a flag that finally/except/with lines reset.
            try:
                is_unwinding = _dis.opname[py_frame.f_code.co_code[py_frame.f_lasti]] not in ('RETURN_VALUE', 'YIELD_VALUE', 'RETURN_GENERATOR')
            except Exception:
                is_unwinding = bool(_exc_stack and _exc_stack[-1])
            if not is_unwinding:
                if _pending_stack and _pending_stack[-1] is not None:
                    prev_lineno = _pending_stack[-1]
                    _pending_stack[-1] = None
                    _snapshot_frame(py_frame, prev_lineno, 'line', stack_override=_stack, fp_dict=_prev_fp_stack[-1], next_lineno=None)
                if _stack and _stack[-1]['fnName'] != '<module>':
                    _snapshot_frame(py_frame, py_frame.f_lineno, 'return', stack_override=_stack, fp_dict=_prev_fp_stack[-1], ret_val=arg)
            if _stack:
                _stack.pop()
            if len(_prev_fp_stack) > 1:
                _prev_fp_stack.pop()
            if _pending_stack:
                _pending_stack.pop()
            if len(_loop_counts_stack) > 1:
                _loop_counts_stack.pop()
            if _exc_stack:
                _exc_stack.pop()
            return _tracer
        return _tracer

    def _exec_isolated(_c, _ns):
        exec(_c, _ns, _ns)

    import builtins as _builtins_mod
    # H-04 (C13-04): Keep _gam_vex_br out of _user_ns so learner globals()/dir() stays clean.
    _user_ns = {'__name__': '__main__'}
    _exec_ok = True
    _err_msg = None
    _status = 'complete'
    try:
        for _mod in ('random', 'time', 'uuid'):
            if f"import {_mod}" in _USER_CODE or f"from {_mod}" in _USER_CODE:
                _nondet.add(_mod)
        if _parse_error is not None:
            raise _parse_error
        setattr(_builtins_mod, '_gam_vex_br', _gam_vex_br)
        _sys.stdout = _StdoutTee()
        _sys.settrace(_tracer)
        try:
            _exec_isolated(_compiled, _user_ns)
            if not _truncated[0] and _sys.gettrace() is not _tracer:
                _tampered[0] = True
            if len(_frames) != _expected_frame_count[0]:
                _tampered[0] = True
        finally:
            _sys.settrace(None)
            _sys.stdout = _orig_stdout
            try:
                delattr(_builtins_mod, '_gam_vex_br')
            except Exception:
                pass
    except Exception as _ex:
        _exec_ok = False
        _err_msg = f"{type(_ex).__name__}: {_ex}"
        _snap_entry = _exc_snaps.get(id(_ex))
        _snap = _snap_entry[1] if _snap_entry is not None and _snap_entry[0] is _ex else None
        _err_line = _snap['line'] if _snap else None
        if _err_line is None:
            _tbs = _tb.extract_tb(_ex.__traceback__)
            for _tframe in reversed(_tbs):
                if _tframe.filename == '<user_code>':
                    _err_line = _tframe.lineno
                    break
        if _err_line is None:
            _err_line = getattr(_ex, 'lineno', None)
        if not _truncated[0]:
            _status = 'failed'
            _err_frame = {
                'stepIndex': len(_frames),
                'label': 'Python runtime error',
                'detail': _trunc(_err_msg, 240),
                'eventKind': 'error',
                'locals': _snap['locals'] if _snap else (_frames[-1]['locals'] if _frames else []),
                'callStack': _snap['callStack'] if _snap else ([dict(s) for s in _stack[:_MAX_DEPTH]] if _stack else [{'fnName': '<module>', 'depth': 0, 'argsPreview': ''}]),
            }
            if _snap and _snap.get('collectionViews'):
                _err_frame['collectionViews'] = _snap['collectionViews']
            if isinstance(_err_line, int) and _err_line > 0:
                _err_frame['line'] = int(_err_line)
            _append_frame(_err_frame)
    finally:
        if _tampered[0]:
            _status = 'tampered'
            _truncated_reason[0] = 'Execution tracer or trace buffer was modified during run.'
        elif _truncated[0]:
            _status = 'truncated'
        for _idx, _fr in enumerate(_frames):
            _fr['stepIndex'] = _idx
        _trace = {
            'schemaVersion': 1,
            'executionSessionId': _SESSION_ID,
            'language': 'python',
            'sourceRevisionHash': _SRC_HASH,
            'inputRevisionHash': _IN_HASH,
            'timingSemantics': 'after-line',
            'status': _status,
            'evidenceTrust': 'formative-untrusted',
            'byteSize': 0,
            'frames': _frames,
        }
        if _truncated_reason[0]:
            _trace['truncatedReason'] = _truncated_reason[0]
        if _nondet:
            _trace['nonDeterministicSources'] = sorted(_nondet)
        _envelope = {'execOk': _exec_ok, 'execError': _err_msg, 'trace': _trace}
        _serialized = _json.dumps(_envelope, separators=(',', ':'))
        if len(_serialized.encode('utf-8')) > _MAX_BYTES:
            _reason = f"Trace payload exceeded transport budget ({_MAX_BYTES} bytes)."
            _lo, _hi, _best = 0, len(_frames), 0
            while _lo <= _hi:
                _mid = (_lo + _hi) // 2
                _cand_frames = _frames[:_mid] + [{
                    'stepIndex': _mid,
                    'label': 'Trace truncated',
                    'detail': _reason,
                    'eventKind': 'truncated',
                    'locals': _frames[_mid - 1]['locals'] if _mid > 0 else [],
                    'callStack': [{'fnName': '<module>', 'depth': 0, 'argsPreview': ''}],
                }]
                _trace['status'] = 'truncated'
                _trace['truncatedReason'] = _reason
                _trace['frames'] = _cand_frames
                _cand_ser = _json.dumps({'execOk': _exec_ok, 'execError': _err_msg, 'trace': _trace}, separators=(',', ':'))
                if len(_cand_ser.encode('utf-8')) <= _MAX_BYTES:
                    _best = _mid
                    _lo = _mid + 1
                else:
                    _hi = _mid - 1
            _trace['status'] = 'truncated'
            _trace['truncatedReason'] = _reason
            _trace['frames'] = _frames[:_best] + [{
                'stepIndex': _best,
                'label': 'Trace truncated',
                'detail': _reason,
                'eventKind': 'truncated',
                'locals': _frames[_best - 1]['locals'] if _best > 0 else [],
                'callStack': [{'fnName': '<module>', 'depth': 0, 'argsPreview': ''}],
            }]
            _envelope = {'execOk': _exec_ok, 'execError': _err_msg, 'trace': _trace}
            _serialized = _json.dumps(_envelope, separators=(',', ':'))
        # CX03-06: Deliver final trace envelope OUT-OF-BAND via _target_ns so stdout & consoleOutput stay 100% clean!
        if isinstance(_target_ns, dict):
            _target_ns['__gam_vex_envelope_json__'] = _serialized
            if _exec_ok:
                for _k, _v in _user_ns.items():
                    if _k != '__builtins__' and not _k.startswith('_gam_'):
                        _target_ns[_k] = _v

_gam_vex_entry(globals())
del _gam_vex_entry
`;
}

/**
 * Unconditionally strips any residual trace or partial-trace sentinel blocks from learner-visible text.
 */
export function stripPythonTraceSentinels(
  text: string,
  sentinel: string,
  partialSentinel?: string,
): string {
  let clean = text;
  const stripOne = (input: string, marker: string): string => {
    if (!marker || !input.includes(marker)) return input;
    const parts = input.split(marker);
    let out = '';
    for (let i = 0; i < parts.length; i += 2) {
      let seg = parts[i];
      if (i > 0) seg = seg.replace(/^\n/, '');
      if (i + 1 < parts.length) seg = seg.replace(/\n$/, '');
      out = out && seg ? `${out}\n${seg}` : out || seg;
    }
    return out;
  };
  if (partialSentinel) {
    clean = stripOne(clean, partialSentinel);
  }
  clean = stripOne(clean, sentinel);
  return clean;
}

/**
 * Extracts and strictly validates the sandbox-emitted `VisualExecutionTrace` + real `execOk`/`execError`.
 * Prefers out-of-band `meta.traceEnvelopeJson` (CX03-06: zero stdout/console contamination), with legacy
 * sentinel fallback for unit-test compatibility.
 */
export function extractPythonVisualTrace(
  rawOutput: string,
  sentinel: string,
  meta: {
    ok: boolean;
    error?: string;
    timedOut?: boolean;
    stoppedByUser?: boolean;
    traceEnvelopeJson?: string | null;
    partialTraceJson?: string | null;
    partialSentinel?: string;
    source: string;
    stdin?: string;
    executionSessionId: string;
    sourceRevisionHash: string;
    inputRevisionHash: string;
  },
): { cleanOutput: string; ok: boolean; error?: string; visualTrace: VisualExecutionTrace } {
  const cleanOutput = stripPythonTraceSentinels(rawOutput, sentinel, meta.partialSentinel);

  // 1. Preferred out-of-band envelope (CX03-06)
  let jsonStr: string | null =
    typeof meta.traceEnvelopeJson === 'string' && meta.traceEnvelopeJson.length > 0
      ? meta.traceEnvelopeJson
      : null;
  let learnerPrintedSentinel = false;

  // 2. Legacy in-band sentinel fallback (only when out-of-band envelope not supplied)
  if (!jsonStr) {
    const endIdx = rawOutput.lastIndexOf(sentinel);
    const startIdx = endIdx > 0 ? rawOutput.lastIndexOf(sentinel, endIdx - 1) : -1;
    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
      jsonStr = rawOutput.slice(startIdx + sentinel.length, endIdx);
      learnerPrintedSentinel = rawOutput.indexOf(sentinel) < startIdx;
    }
  } else if (sentinel && rawOutput.includes(sentinel)) {
    learnerPrintedSentinel = true;
  }

  if (jsonStr) {
    try {
      const parsed = JSON.parse(jsonStr);
      const isEnvelope = parsed && typeof parsed === 'object' && 'trace' in parsed && 'execOk' in parsed;
      const rawTrace = isEnvelope ? parsed.trace : parsed;
      const execOk = isEnvelope ? parsed.execOk === true : meta.ok;
      const execError = isEnvelope
        ? (typeof parsed.execError === 'string' ? parsed.execError : meta.error)
        : meta.error;
      const validated = sanitizeVisualExecutionTrace(rawTrace);
      if (validated.ok) {
        if (learnerPrintedSentinel) {
          const tamperedTrace: VisualExecutionTrace = {
            ...validated.trace,
            status: 'tampered',
            evidenceTrust: 'formative-untrusted',
            truncatedReason: 'Detected learner attempt to emit trace sentinel.',
          };
          return { cleanOutput, ok: execOk, error: execError, visualTrace: tamperedTrace };
        }
        return { cleanOutput, ok: execOk, error: execError, visualTrace: validated.trace };
      }
    } catch {
      // Fall through to partial/fallback recovery
    }
  }

  // Recover streamed partial frames when timed out, cancelled, or transport-truncated
  let recoveredFrames: VisualExecutionFrame[] = [];
  if (meta.partialTraceJson) {
    try {
      const parsedPartial = JSON.parse(meta.partialTraceJson);
      if (parsedPartial && Array.isArray(parsedPartial.frames) && parsedPartial.frames.length > 0) {
        const candidate: VisualExecutionTrace = {
          schemaVersion: 1,
          executionSessionId: meta.executionSessionId,
          language: 'python',
          sourceRevisionHash: meta.sourceRevisionHash,
          inputRevisionHash: meta.inputRevisionHash,
          timingSemantics: 'after-line',
          status: 'complete',
          evidenceTrust: 'formative-untrusted',
          byteSize: 0,
          frames: parsedPartial.frames
            .filter(
              (f: unknown) =>
                f &&
                typeof f === 'object' &&
                (f as Record<string, unknown>).eventKind !== 'truncated' &&
                (f as Record<string, unknown>).eventKind !== 'error',
            )
            .slice(0, VISUAL_EXECUTION_LIMITS.MAX_TRACE_STEPS - 1)
            .map((f: Record<string, unknown>, idx: number) => ({ ...f, stepIndex: idx })),
        };
        const sanitizedPartial = sanitizeVisualExecutionTrace(candidate);
        if (sanitizedPartial.ok) {
          recoveredFrames = [...sanitizedPartial.trace.frames];
        }
      }
    } catch {
      recoveredFrames = [];
    }
  }

  if (meta.ok && !meta.timedOut && !meta.stoppedByUser) {
    const truncatedReason = 'Visual trace exceeded output buffer limit; program execution succeeded.';
    const frames: VisualExecutionFrame[] = [
      ...recoveredFrames,
      {
        stepIndex: recoveredFrames.length,
        label: 'Trace truncated',
        detail: truncatedReason,
        eventKind: 'truncated',
        locals: recoveredFrames.length > 0 ? recoveredFrames[recoveredFrames.length - 1].locals : [],
        callStack: [{ fnName: '<module>', depth: 0, argsPreview: '' }],
      },
    ];
    const trace: VisualExecutionTrace = {
      schemaVersion: 1,
      executionSessionId: meta.executionSessionId,
      language: 'python',
      sourceRevisionHash: meta.sourceRevisionHash,
      inputRevisionHash: meta.inputRevisionHash,
      timingSemantics: 'after-line',
      status: 'truncated',
      evidenceTrust: 'formative-untrusted',
      truncatedReason,
      byteSize: 0,
      frames,
    };
    return {
      cleanOutput,
      ok: true,
      visualTrace: { ...trace, byteSize: measureUtf8Bytes(trace) },
    };
  }

  const fallbackStatus: VisualExecutionStatus = meta.timedOut
    ? 'timed-out'
    : meta.stoppedByUser
      ? 'cancelled'
      : 'failed';
  const terminalFrame: VisualExecutionFrame = {
    stepIndex: recoveredFrames.length,
    label: `Python execution ${fallbackStatus}`,
    detail: meta.error ?? `Execution ended with status "${fallbackStatus}".`,
    eventKind: 'error',
    locals: recoveredFrames.length > 0 ? recoveredFrames[recoveredFrames.length - 1].locals : [],
    callStack:
      recoveredFrames.length > 0
        ? recoveredFrames[recoveredFrames.length - 1].callStack
        : [{ fnName: '<module>', depth: 0, argsPreview: '' }],
  };
  const fallbackTrace: VisualExecutionTrace = {
    schemaVersion: 1,
    executionSessionId: meta.executionSessionId,
    language: 'python',
    sourceRevisionHash: meta.sourceRevisionHash,
    inputRevisionHash: meta.inputRevisionHash,
    timingSemantics: 'after-line',
    status: fallbackStatus,
    evidenceTrust: 'formative-untrusted',
    truncatedReason: meta.error ?? `Execution ended with status "${fallbackStatus}".`,
    byteSize: 0,
    frames: [...recoveredFrames, terminalFrame],
  };
  return {
    cleanOutput,
    ok: false,
    error: meta.error,
    visualTrace: { ...fallbackTrace, byteSize: measureUtf8Bytes(fallbackTrace) },
  };
}

export function createPythonTraceSession(source: string, stdin = '', seq = 0) {
  const sourceRevisionHash = computeRevisionHash(source);
  const inputRevisionHash = computeRevisionHash(stdin);
  const executionSessionId = createExecutionSessionId('python', sourceRevisionHash, inputRevisionHash, seq);
  const randHex =
    typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function'
      ? Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')
      : `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 14)}`;
  const sentinel = `__GAM_VEX_${randHex}__`;
  const partialSentinel = `__GAM_VEX_PARTIAL_${randHex}__`;
  return { sourceRevisionHash, inputRevisionHash, executionSessionId, sentinel, partialSentinel };
}
