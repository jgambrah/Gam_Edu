/**
 * Phase B — Python Sandbox Visual Execution Trace Adapter (Corrective Iteration 1).
 *
 * Resolves C-11 findings DB1, DB3, DB5, DB6, B7, and H1:
 * - True 'after-line' timing: snapshots state after executing `prev_lineno` (never next-line/before-state).
 * - Per-stack-frame `_prev_fp_stack` prevents scope/locals mismatch and spurious `changed` flags on return.
 * - Preserves Python dict insertion order; detects mutations on full value (beyond 120-char preview).
 * - Emits real `branch`, `loop-iter`, `output` (`stdoutDelta`), `call`, `return`, `error`, `truncated` frames.
 * - Never calls user `__repr__`; never leaks raw memory addresses (`id()` / `0x...`).
 * - Tamper detection: detects `sys.settrace(None)` / tracer replacement -> status `'tampered'` (never `'complete'`).
 * - Preserves real `ok: false` + `error` on runtime exceptions; strips all sentinels so raw JSON never leaks to learner output.
 */
import {
  VISUAL_EXECUTION_LIMITS,
  computeRevisionHash,
  createExecutionSessionId,
  measureUtf8Bytes,
  sanitizeVisualExecutionTrace,
  type VisualExecutionStatus,
  type VisualExecutionTrace,
} from './visual-execution';

export function buildPythonTraceWrappedCode(
  userCode: string,
  opts: {
    sentinel: string;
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
  const sessionJson = JSON.stringify(opts.executionSessionId);
  const srcHashJson = JSON.stringify(opts.sourceRevisionHash);
  const inHashJson = JSON.stringify(opts.inputRevisionHash);

  return `
def _gam_vex_entry():
    import sys as _sys, json as _json, math as _math, types as _types
    _USER_CODE = ${codeJson}
    _SRC_LINES = _USER_CODE.replace('\\r\\n', '\\n').split('\\n')
    _SENTINEL = ${sentinelJson}
    _SESSION_ID = ${sessionJson}
    _SRC_HASH = ${srcHashJson}
    _IN_HASH = ${inHashJson}
    _MAX_STEPS = ${maxSteps}
    _MAX_LOCALS = ${VISUAL_EXECUTION_LIMITS.MAX_LOCALS_PER_FRAME}
    _MAX_PREVIEW = ${VISUAL_EXECUTION_LIMITS.MAX_VALUE_PREVIEW_CHARS}
    _MAX_DEPTH = ${VISUAL_EXECUTION_LIMITS.MAX_CALL_STACK_DEPTH}
    _MAX_COL = ${VISUAL_EXECUTION_LIMITS.MAX_COLLECTION_ITEMS}
    _MAX_BYTES = ${VISUAL_EXECUTION_LIMITS.MAX_TRACE_PAYLOAD_BYTES}

    _ref_map = {}
    _ref_counter = [0]
    _frames = []
    _prev_fp_stack = [{}]
    _pending_stack = []
    _loop_counts = {}
    _truncated = [False]
    _truncated_reason = [None]
    _tampered = [False]
    _nondet = set()
    _stack = []

    # Lightweight stdout tee so every step captures exact stdoutDelta without altering real sys.stdout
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
            return ('str', _trunc(_json.dumps(val)), None)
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
            # Preserve Python 3.7+ dict insertion order (DB3)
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
        # Full-value canonical fingerprint (not truncated at 120 chars) so mutations beyond 120 chars are always detected (DB3/DB6)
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

    def _classify_line(lineno, next_lineno, stdout_delta):
        src = _SRC_LINES[lineno - 1].strip() if 1 <= lineno <= len(_SRC_LINES) else ''
        if stdout_delta:
            return ('output', src, None)
        if src.startswith('if ') or src.startswith('elif '):
            cond = src[3:-1].strip() if src.startswith('if ') and src.endswith(':') else (src[5:-1].strip() if src.startswith('elif ') and src.endswith(':') else src)
            taken = (next_lineno is not None and next_lineno == lineno + 1)
            return ('branch', src, {'branchCondition': _trunc(cond, 80), 'branchTaken': bool(taken)})
        if src.startswith('for ') or src.startswith('while '):
            _loop_counts[lineno] = _loop_counts.get(lineno, 0) + 1
            return ('loop-iter', src, {'loopLabel': _trunc(src, 80), 'iteration': _loop_counts[lineno]})
        return ('line', src, None)

    def _snapshot_frame(py_frame, lineno, event_kind, stack_override=None, fp_dict=None, ret_val=None, next_lineno=None):
        if _truncated[0]:
            return
        if len(_frames) >= _MAX_STEPS:
            _truncated[0] = True
            _truncated_reason[0] = f"Trace cap reached ({_MAX_STEPS} steps)."
            _frames.append({
                'stepIndex': len(_frames),
                'label': 'Trace truncated',
                'detail': _truncated_reason[0],
                'eventKind': 'truncated',
                'locals': _frames[-1]['locals'] if _frames else [],
                'callStack': list(_stack[:_MAX_DEPTH]),
            })
            return

        stdout_delta = _take_stdout_delta() if event_kind == 'line' else None
        control_flow = None
        src_label = f"Line {lineno}"
        if event_kind == 'line':
            event_kind, src_text, control_flow = _classify_line(lineno, next_lineno, stdout_delta)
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
        names = [k for k in raw_locals.keys() if isinstance(k, str) and not k.startswith('__') and not k.startswith('_gam_')]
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
        _frames.append(frame_obj)

    def _tracer(py_frame, event, arg):
        if py_frame.f_code.co_filename != '<user_code>':
            return None
        if _truncated[0]:
            return None
        if event == 'call':
            fn_name = py_frame.f_code.co_name
            # If entering a callee from a user caller, flush caller's pending line first with caller's scope
            if fn_name != '<module>' and _pending_stack and _pending_stack[-1] is not None and py_frame.f_back is not None and py_frame.f_back.f_code.co_filename == '<user_code>':
                caller_lineno = _pending_stack[-1]
                _pending_stack[-1] = None
                _snapshot_frame(py_frame.f_back, caller_lineno, 'line', stack_override=_stack, fp_dict=_prev_fp_stack[-1])
            if len(_stack) >= _MAX_DEPTH:
                _truncated[0] = True
                _truncated_reason[0] = f"Call stack depth limit reached ({_MAX_DEPTH})."
                _frames.append({
                    'stepIndex': len(_frames),
                    'label': 'Trace truncated',
                    'detail': _truncated_reason[0],
                    'eventKind': 'truncated',
                    'locals': _frames[-1]['locals'] if _frames else [],
                    'callStack': list(_stack[:_MAX_DEPTH]),
                })
                return None
            arg_count = py_frame.f_code.co_argcount
            arg_names = py_frame.f_code.co_varnames[:arg_count]
            args_str = ', '.join(f"{a}={_safe_preview(py_frame.f_locals.get(a))[1]}" for a in arg_names)
            _stack.append({'fnName': fn_name, 'depth': len(_stack), 'argsPreview': _trunc(args_str)})
            _prev_fp_stack.append({})
            _pending_stack.append(None)
            if fn_name != '<module>':
                _snapshot_frame(py_frame, py_frame.f_lineno, 'call', stack_override=_stack, fp_dict=_prev_fp_stack[-1])
            return _tracer
        if event == 'line':
            if _pending_stack and _pending_stack[-1] is not None:
                prev_lineno = _pending_stack[-1]
                _snapshot_frame(py_frame, prev_lineno, 'line', stack_override=_stack, fp_dict=_prev_fp_stack[-1], next_lineno=py_frame.f_lineno)
            if _pending_stack:
                _pending_stack[-1] = py_frame.f_lineno
            return _tracer
        if event == 'return':
            if _pending_stack and _pending_stack[-1] is not None:
                prev_lineno = _pending_stack[-1]
                _pending_stack[-1] = None
                _snapshot_frame(py_frame, prev_lineno, 'line', stack_override=_stack, fp_dict=_prev_fp_stack[-1])
            if _stack and _stack[-1]['fnName'] != '<module>':
                _snapshot_frame(py_frame, py_frame.f_lineno, 'return', stack_override=_stack, fp_dict=_prev_fp_stack[-1], ret_val=arg)
            if _stack:
                _stack.pop()
            if len(_prev_fp_stack) > 1:
                _prev_fp_stack.pop()
            if _pending_stack:
                _pending_stack.pop()
            return _tracer
        return _tracer

    # Execute user code in an isolated helper frame with zero reference to _SENTINEL or _frames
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
        finally:
            _sys.settrace(None)
            _sys.stdout = _orig_stdout
    except Exception as _ex:
        _exec_ok = False
        _err_msg = f"{type(_ex).__name__}: {_ex}"
        if not _truncated[0]:
            _status = 'failed'
            _frames.append({
                'stepIndex': len(_frames),
                'label': 'Python runtime error',
                'detail': _trunc(_err_msg, 240),
                'eventKind': 'error',
                'locals': _frames[-1]['locals'] if _frames else [],
                'callStack': list(_stack[:_MAX_DEPTH]) if _stack else [{'fnName': '<module>', 'depth': 0, 'argsPreview': ''}],
            })
    finally:
        if _tampered[0]:
            _status = 'tampered'
            _truncated_reason[0] = 'Execution tracer was disabled or modified during run.'
        elif _truncated[0]:
            _status = 'truncated'
        _trace = {
            'schemaVersion': 1,
            'executionSessionId': _SESSION_ID,
            'language': 'python',
            'sourceRevisionHash': _SRC_HASH,
            'inputRevisionHash': _IN_HASH,
            'timingSemantics': 'after-line',
            'status': _status,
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
            _trace['status'] = 'truncated'
            _trace['truncatedReason'] = f"Trace payload exceeded 512 KiB limit ({_MAX_BYTES} bytes)."
            _trace['frames'] = _frames[:20] + [{
                'stepIndex': min(len(_frames), 20),
                'label': 'Trace truncated',
                'detail': _trace['truncatedReason'],
                'eventKind': 'truncated',
                'locals': [],
                'callStack': [{'fnName': '<module>', 'depth': 0, 'argsPreview': ''}],
            }]
            _envelope = {'execOk': _exec_ok, 'execError': _err_msg, 'trace': _trace}
            _serialized = _json.dumps(_envelope, separators=(',', ':'))
        _orig_stdout.write(f"\\n{_SENTINEL}{_serialized}{_SENTINEL}\\n")
        _orig_stdout.flush()

_gam_vex_entry()
del _gam_vex_entry
`;
}

/**
 * Extracts and strictly validates the sandbox-emitted `VisualExecutionTrace` + real `execOk`/`execError`.
 * Always strips EVERY occurrence of `sentinel` from learner output so raw JSON NEVER leaks (B7/DB5).
 */
export function extractPythonVisualTrace(
  rawOutput: string,
  sentinel: string,
  meta: {
    ok: boolean;
    error?: string;
    timedOut?: boolean;
    stoppedByUser?: boolean;
    source: string;
    stdin?: string;
    executionSessionId: string;
    sourceRevisionHash: string;
    inputRevisionHash: string;
  },
): { cleanOutput: string; ok: boolean; error?: string; visualTrace: VisualExecutionTrace } {
  // Always read the LAST sentinel pair (emitted by our wrapper's finally: block) and strip all sentinel blocks
  const endIdx = rawOutput.lastIndexOf(sentinel);
  const startIdx = endIdx > 0 ? rawOutput.lastIndexOf(sentinel, endIdx - 1) : -1;

  // Strip any sentinel-delimited JSON blocks from learner-visible output unconditionally
  let cleanOutput = rawOutput;
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const before = rawOutput.slice(0, startIdx).replace(/\n$/, '');
    const after = rawOutput.slice(endIdx + sentinel.length).replace(/^\n/, '');
    cleanOutput = before && after ? `${before}\n${after}` : before || after;
  }
  // Defensive strip if learner code printed an earlier sentinel forgery attempt
  const firstIdx = cleanOutput.indexOf(sentinel);
  if (firstIdx !== -1) {
    cleanOutput = cleanOutput.split(sentinel).filter((_, idx) => idx % 2 === 0).join('').trimEnd();
  }

  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const jsonStr = rawOutput.slice(startIdx + sentinel.length, endIdx);
    try {
      const parsed = JSON.parse(jsonStr);
      // Support both new sealed envelope { execOk, execError, trace } and legacy raw trace object
      const isEnvelope = parsed && typeof parsed === 'object' && 'trace' in parsed && 'execOk' in parsed;
      const rawTrace = isEnvelope ? parsed.trace : parsed;
      const execOk = isEnvelope ? parsed.execOk === true : meta.ok;
      const execError = isEnvelope
        ? (typeof parsed.execError === 'string' ? parsed.execError : meta.error)
        : meta.error;
      // Detect learner forgery if an earlier sentinel appeared in rawOutput before the wrapper's own block
      const learnerPrintedSentinel = rawOutput.indexOf(sentinel) < startIdx;
      const validated = sanitizeVisualExecutionTrace(rawTrace);
      if (validated.ok) {
        if (learnerPrintedSentinel) {
          const tamperedTrace: VisualExecutionTrace = {
            ...validated.trace,
            status: 'tampered',
            truncatedReason: 'Detected learner attempt to emit trace sentinel.',
          };
          return { cleanOutput, ok: execOk, error: execError, visualTrace: tamperedTrace };
        }
        return { cleanOutput, ok: execOk, error: execError, visualTrace: validated.trace };
      }
    } catch {
      // Fall through to safe fallback trace
    }
  }

  const fallbackStatus: VisualExecutionStatus = meta.timedOut
    ? 'timed-out'
    : meta.stoppedByUser
      ? 'cancelled'
      : 'failed';
  const fallbackTrace: VisualExecutionTrace = {
    schemaVersion: 1,
    executionSessionId: meta.executionSessionId,
    language: 'python',
    sourceRevisionHash: meta.sourceRevisionHash,
    inputRevisionHash: meta.inputRevisionHash,
    timingSemantics: 'after-line',
    status: fallbackStatus,
    byteSize: 0,
    frames: [
      {
        stepIndex: 0,
        label: `Python execution ${fallbackStatus}`,
        detail: meta.error ?? `Execution ended with status "${fallbackStatus}".`,
        eventKind: 'error',
        locals: [],
        callStack: [{ fnName: '<module>', depth: 0, argsPreview: '' }],
      },
    ],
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
  return { sourceRevisionHash, inputRevisionHash, executionSessionId, sentinel };
}
