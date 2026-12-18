/**
 * Phase B — Python Sandbox Visual Execution Trace Adapter (Corrective Iteration 2).
 *
 * Resolves C-12 findings PHASEB-C12-PY-CALLLINE, PHASEB-C12-LOOPCOUNT, PHASEB-C12-BRANCH,
 * PHASEB-C12-INTEGRITY, PHASEB-C12-ACADEMY, PHASEB-C12-PARTIAL, and PHASEB-C12-EXC:
 * - True 'after-line' timing across function calls: caller's pending line is NOT flushed before a callee
 *   executes, so assignments (`r = dbl(4)`), last-line calls (`r = fact(4)`), mutations (`add(nums)`),
 *   and call-based branch conditions (`if pos(3):`) are snapshotted AFTER the call completes.
 * - AST-driven loop & branch analysis (`ast.parse`): loop exit checks are never counted as extra iterations,
 *   nested loop counters reset per enclosing iteration, and `branchTaken` uses exact AST body line sets
 *   (handling comment gaps, inline `if`, and calls in conditions).
 * - Exception honesty: tracks `event == 'exception'` so raising lines are never shown as completed,
 *   unwinding functions are never captioned "returned None", and the error frame carries its exact line.
 * - Clean learner view: skips internal comprehension (`<listcomp>`, etc.) and class-body construction frames;
 *   formats strings with Python `repr()` (`'...'`) without ever invoking user `__repr__`.
 * - Formative trust boundary: all Python traces carry `evidenceTrust: 'formative-untrusted'` (never mastery-eligible)
 *   plus defense-in-depth tamper detection (`sys.gettrace()`, frame-count integrity, sentinel forgery check).
 * - Academy compatibility: exports `_user_ns` into caller `globals()` on success so `validation` runs in the
 *   exact learner namespace; strips sentinels from BOTH `output` and `consoleOutput`; binary-search-trims trace
 *   payloads below `maxOutputChars` so valid large programs stay `ok: true` with honest `status: 'truncated'`.
 * - Partial frame streaming via `partialSentinel` preserves real frames on timeout and user cancellation.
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

/** Safe trace serialization budget well under `PYTHON_SANDBOX_LIMITS.maxOutputChars` (200,000). */
const MAX_STDOUT_TRACE_BYTES = 155_000;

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
    import sys as _sys, json as _json, math as _math, types as _types, ast as _ast, traceback as _tb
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
    _MAX_BYTES = min(${VISUAL_EXECUTION_LIMITS.MAX_TRACE_PAYLOAD_BYTES}, ${MAX_STDOUT_TRACE_BYTES})
    _PARTIAL_MILESTONES = {1, 5, 25, 100, 250, _MAX_STEPS}

    # Static AST analysis (purely read-only, never executes user code)
    _class_def_lines = set()
    _if_info = {}
    _loop_info = {}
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
        def _has_call(node):
            return any(isinstance(_s, _ast.Call) for _s in _ast.walk(node))
        for _node in _ast.walk(_tree):
            if isinstance(_node, _ast.ClassDef):
                _class_def_lines.add(_node.lineno)
            elif isinstance(_node, _ast.If):
                _seg = _ast.get_source_segment(_USER_CODE, _node.test)
                if not _seg:
                    _raw_l = _SRC_LINES[_node.lineno - 1].strip() if 1 <= _node.lineno <= len(_SRC_LINES) else ''
                    _seg = _raw_l
                _b_lines = _collect_lines(_node.body)
                _inline = bool(_node.body) and getattr(_node.body[0], 'lineno', None) == _node.lineno
                _pure_test = None
                if _inline and not _has_call(_node.test):
                    try:
                        _pure_test = compile(_ast.Expression(_node.test), '<vex_cond>', 'eval')
                    except Exception:
                        _pure_test = None
                _if_info[_node.lineno] = {
                    'cond': _seg.strip(),
                    'body_lines': _b_lines,
                    'inline': _inline,
                    'pure_test': _pure_test,
                }
            elif isinstance(_node, (_ast.For, _ast.While)):
                _b_lines = _collect_lines(_node.body)
                _inline = bool(_node.body) and getattr(_node.body[0], 'lineno', None) == _node.lineno
                _loop_info[_node.lineno] = {
                    'body_lines': _b_lines,
                    'nested_loops': _collect_nested_loops(_node.body),
                    'inline': _inline,
                }
    except SyntaxError:
        pass

    _ref_map = {}
    _ref_counter = [0]
    _frames = []
    _expected_frame_count = [0]
    _prev_fp_stack = [{}]
    _pending_stack = []
    _loop_counts_stack = [{}]
    _exc_stack = []
    _last_exc_line = [None]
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

    def _trunc(s, n=_MAX_PREVIEW):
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
            # str.__repr__ is a C builtin (never invokes user code) and renders idiomatic Python quotes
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

    def _emit_partial_snapshot(force=False):
        if not _PARTIAL_SENTINEL:
            return
        if not force and len(_frames) not in _PARTIAL_MILESTONES:
            return
        try:
            _snap = _frames[:200]
            _payload = _json.dumps({'frames': _snap}, separators=(',', ':'))
            if len(_payload.encode('utf-8')) <= 96_000:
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
        if stdout_delta:
            return ('output', src, None, False)
        if lineno in _if_info:
            info = _if_info[lineno]
            if info['inline']:
                taken = False
                if info['pure_test'] is not None:
                    try:
                        taken = bool(eval(info['pure_test'], py_frame.f_globals, py_frame.f_locals))
                    except Exception:
                        taken = False
                else:
                    taken = (next_lineno is not None and next_lineno in info['body_lines'])
            else:
                taken = (next_lineno is not None and next_lineno in info['body_lines'])
            return ('branch', src, {'branchCondition': _trunc(info['cond'], 80), 'branchTaken': bool(taken)}, False)
        if lineno in _loop_info:
            linfo = _loop_info[lineno]
            counts = _loop_counts_stack[-1] if _loop_counts_stack else {}
            entering = (
                (next_lineno is not None and next_lineno in linfo['body_lines']) or
                (linfo['inline'] and next_lineno == lineno)
            )
            if entering:
                counts[lineno] = counts.get(lineno, 0) + 1
                # Reset any nested loop counters inside this loop whenever a new outer iteration begins
                for _nl in linfo['nested_loops']:
                    counts.pop(_nl, None)
                return ('loop-iter', src, {'loopLabel': _trunc(src, 80), 'iteration': counts[lineno]}, False)
            else:
                # Loop exited: reset counter & nested counters and do NOT emit a bogus extra iteration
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

        prev_fp.clear()
        prev_fp.update(cur_fp)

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
            # Skip internal comprehension & class-body construction frames so learner view stays clean
            if fn_name in ('<listcomp>', '<dictcomp>', '<setcomp>', '<genexpr>') or py_frame.f_lineno in _class_def_lines:
                return None
            # PHASEB-C12-PY-CALLLINE: Do NOT flush caller's pending line here; keep it on _pending_stack
            # so the caller's line is snapshotted AFTER the callee returns and any assignment/mutation finishes.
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
            if _exc_stack:
                _exc_stack[-1] = False
            if _pending_stack and _pending_stack[-1] is not None:
                prev_lineno = _pending_stack[-1]
                _snapshot_frame(py_frame, prev_lineno, 'line', stack_override=_stack, fp_dict=_prev_fp_stack[-1], next_lineno=py_frame.f_lineno)
            if _pending_stack:
                _pending_stack[-1] = py_frame.f_lineno
            return _tracer
        if event == 'exception':
            if _exc_stack:
                _exc_stack[-1] = True
            _last_exc_line[0] = py_frame.f_lineno
            # Clear pending line so a raising statement is NOT snapshotted as a completed after-line frame
            if _pending_stack:
                _pending_stack[-1] = None
            return _tracer
        if event == 'return':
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

    _user_ns = {'__name__': '__main__'}
    _exec_ok = True
    _err_msg = None
    _status = 'complete'
    try:
        for _mod in ('random', 'time', 'uuid'):
            if f"import {_mod}" in _USER_CODE or f"from {_mod}" in _USER_CODE:
                _nondet.add(_mod)
        _compiled = compile(_USER_CODE, '<user_code>', 'exec')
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
    except Exception as _ex:
        _exec_ok = False
        _err_msg = f"{type(_ex).__name__}: {_ex}"
        _err_line = None
        _tbs = _tb.extract_tb(_ex.__traceback__)
        for _tframe in reversed(_tbs):
            if _tframe.filename == '<user_code>':
                _err_line = _tframe.lineno
                break
        if _err_line is None:
            _err_line = getattr(_ex, 'lineno', None)
        if _err_line is None:
            _err_line = _last_exc_line[0]
        if not _truncated[0]:
            _status = 'failed'
            _err_frame = {
                'stepIndex': len(_frames),
                'label': 'Python runtime error',
                'detail': _trunc(_err_msg, 240),
                'eventKind': 'error',
                'locals': _frames[-1]['locals'] if _frames else [],
                'callStack': list(_stack[:_MAX_DEPTH]) if _stack else [{'fnName': '<module>', 'depth': 0, 'argsPreview': ''}],
            }
            if isinstance(_err_line, int) and _err_line > 0:
                _err_frame['line'] = int(_err_line)
            _append_frame(_err_frame)
    finally:
        if _tampered[0]:
            _status = 'tampered'
            _truncated_reason[0] = 'Execution tracer or trace buffer was modified during run.'
        elif _truncated[0]:
            _status = 'truncated'
        # Re-index stepIndex cleanly in case of any unexpected gap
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
            # Binary search for maximum number of frames that fits cleanly under _MAX_BYTES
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
        _orig_stdout.write(f"\\n{_SENTINEL}{_serialized}{_SENTINEL}\\n")
        _orig_stdout.flush()
        # Export learner namespace into worker globals ONLY on successful completion so Academy validation works (PHASEB-C12-ACADEMY)
        if _exec_ok and isinstance(_target_ns, dict):
            for _k, _v in _user_ns.items():
                if _k != '__builtins__' and not _k.startswith('_gam_'):
                    _target_ns[_k] = _v

_gam_vex_entry(globals())
del _gam_vex_entry
`;
}

/**
 * Unconditionally strips all trace and partial-trace sentinel blocks from learner-visible text
 * (`output` AND `consoleOutput`) so raw trace JSON NEVER leaks to the learner console.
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
    // Keep even-indexed segments (outside marker pairs) and remove stray trailing/leading newlines around stripped blocks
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
 * Always strips EVERY occurrence of `sentinel` (and `partialSentinel`) from learner output.
 * Preserves partial frames on timeout/cancel and NEVER flips a valid `meta.ok === true` run into `ok: false`
 * if optional visualisation hits resource limits.
 */
export function extractPythonVisualTrace(
  rawOutput: string,
  sentinel: string,
  meta: {
    ok: boolean;
    error?: string;
    timedOut?: boolean;
    stoppedByUser?: boolean;
    partialTraceJson?: string | null;
    partialSentinel?: string;
    source: string;
    stdin?: string;
    executionSessionId: string;
    sourceRevisionHash: string;
    inputRevisionHash: string;
  },
): { cleanOutput: string; ok: boolean; error?: string; visualTrace: VisualExecutionTrace } {
  const endIdx = rawOutput.lastIndexOf(sentinel);
  const startIdx = endIdx > 0 ? rawOutput.lastIndexOf(sentinel, endIdx - 1) : -1;

  const cleanOutput = stripPythonTraceSentinels(rawOutput, sentinel, meta.partialSentinel);

  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const jsonStr = rawOutput.slice(startIdx + sentinel.length, endIdx);
    try {
      const parsed = JSON.parse(jsonStr);
      const isEnvelope = parsed && typeof parsed === 'object' && 'trace' in parsed && 'execOk' in parsed;
      const rawTrace = isEnvelope ? parsed.trace : parsed;
      const execOk = isEnvelope ? parsed.execOk === true : meta.ok;
      const execError = isEnvelope
        ? (typeof parsed.execError === 'string' ? parsed.execError : meta.error)
        : meta.error;
      const learnerPrintedSentinel = rawOutput.indexOf(sentinel) < startIdx;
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
            .filter((f: unknown) => f && typeof f === 'object' && (f as Record<string, unknown>).eventKind !== 'truncated' && (f as Record<string, unknown>).eventKind !== 'error')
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

  // PHASEB-C12-ACADEMY: Valid program whose optional trace hit transport/output limits stays ok: true with honest 'truncated' status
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
