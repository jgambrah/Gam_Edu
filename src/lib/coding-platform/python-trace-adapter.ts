/**
 * Phase B — Python Sandbox Visual Execution Trace Adapter.
 *
 * Runs strictly inside the existing isolated opaque-origin Pyodide sandbox (`src/lib/python-runner.ts`).
 * - NEVER invokes user-defined `__repr__` (uses exact built-in type checks only, preventing `__repr__` side effects/recursion).
 * - NEVER leaks raw Python memory addresses (`id()` / `0x...`).
 * - Assigns deterministic session-local sequential reference aliases (`ref#1`, `ref#2`, ...) to built-in `list`/`dict`.
 * - Enforces all hard caps (`500` steps, `16` call-stack depth, `24` locals, `32` collection items, `120` char preview, `512 KiB` UTF-8 bytes)
 *   and emits an explicit terminal `truncated` marker frame (never silent).
 * - Host strictly validates the parsed payload through `sanitizeVisualExecutionTrace()`.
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

/**
 * Generates self-contained Python instrumentation code that executes `userCode` inside the sandbox
 * with `sys.settrace` and emits a canonical JSON `VisualExecutionTrace` wrapped in a per-run sentinel.
 */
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
    import sys as _sys, json as _json, math as _math
    _USER_CODE = ${codeJson}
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
    _prev_locals = {}
    _truncated = [False]
    _truncated_reason = [None]
    _nondet = set()
    _call_depth = [0]
    _stack = []
    _pending_line = [None]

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
            keys = sorted(val.keys(), key=lambda k: str(k))
            parts = [f"{_safe_preview(k, depth + 1)[1]}: {_safe_preview(val[k], depth + 1)[1]}" for k in keys[:_MAX_COL]]
            if len(keys) > _MAX_COL:
                parts.append('…')
            return ('dict', _trunc('{' + ', '.join(parts) + '}'), _get_ref(val))
        if t is set:
            items = sorted([_safe_preview(x, depth + 1)[1] for x in val])[:_MAX_COL]
            if len(val) > _MAX_COL:
                items.append('…')
            return ('set', _trunc('{' + ', '.join(items) + '}'), None)
        return ('other', _trunc(f"<{t.__name__} object>"), None)

    def _snapshot_frame(py_frame, event_kind, ret_val=None):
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

        loc_items = []
        col_views = []
        cur_map = {}
        raw_locals = py_frame.f_locals or {}
        names = [k for k in raw_locals.keys() if isinstance(k, str) and not k.startswith('__') and not k.startswith('_gam_')]
        for name in names[:_MAX_LOCALS]:
            v = raw_locals[name]
            tag, prev, ref_id = _safe_preview(v)
            cur_map[name] = prev
            entry = {
                'name': name,
                'typeTag': tag,
                'valuePreview': prev,
                'changed': _prev_locals.get(name) != prev,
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
                d_keys = sorted(v.keys(), key=lambda k: str(k))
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

        _prev_locals.clear()
        _prev_locals.update(cur_map)

        stack_copy = [dict(s) for s in _stack[:_MAX_DEPTH]]
        if event_kind == 'return' and stack_copy:
            stack_copy[-1]['returnPreview'] = _safe_preview(ret_val)[1]

        frame_obj = {
            'stepIndex': len(_frames),
            'line': int(py_frame.f_lineno),
            'label': f"Line {py_frame.f_lineno} ({event_kind})",
            'eventKind': event_kind,
            'locals': loc_items,
            'callStack': stack_copy if stack_copy else [{'fnName': '<module>', 'depth': 0, 'argsPreview': ''}],
        }
        if col_views:
            frame_obj['collectionViews'] = col_views
        _frames.append(frame_obj)

    def _tracer(py_frame, event, arg):
        if py_frame.f_code.co_filename != '<user_code>':
            return None
        if _truncated[0]:
            return None
        if event == 'call':
            fn_name = py_frame.f_code.co_name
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
            if fn_name != '<module>':
                _snapshot_frame(py_frame, 'call')
            return _tracer
        if event == 'line':
            if _pending_line[0] is not None:
                _snapshot_frame(_pending_line[0], 'line')
            _pending_line[0] = py_frame
            return _tracer
        if event == 'return':
            if _pending_line[0] is not None:
                _snapshot_frame(_pending_line[0], 'line')
                _pending_line[0] = None
            if _stack and _stack[-1]['fnName'] != '<module>':
                _snapshot_frame(py_frame, 'return', arg)
            if _stack:
                _stack.pop()
            return _tracer
        return _tracer

    _user_ns = {'__name__': '__main__'}
    _status = 'complete'
    _err_msg = None
    try:
        for _mod in ('random', 'time', 'uuid'):
            if f"import {_mod}" in _USER_CODE or f"from {_mod}" in _USER_CODE:
                _nondet.add(_mod)
        _compiled = compile(_USER_CODE, '<user_code>', 'exec')
        _sys.settrace(_tracer)
        try:
            exec(_compiled, _user_ns, _user_ns)
        finally:
            _sys.settrace(None)
    except Exception as _ex:
        _status = 'failed'
        _err_msg = f"{type(_ex).__name__}: {_ex}"
        _frames.append({
            'stepIndex': len(_frames),
            'label': 'Python runtime error',
            'detail': _trunc(_err_msg, 240),
            'eventKind': 'error',
            'locals': _frames[-1]['locals'] if _frames else [],
            'callStack': list(_stack[:_MAX_DEPTH]) if _stack else [{'fnName': '<module>', 'depth': 0, 'argsPreview': ''}],
        })
    finally:
        if _truncated[0]:
            _status = 'truncated'
        _payload = {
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
            _payload['truncatedReason'] = _truncated_reason[0]
        if _nondet:
            _payload['nonDeterministicSources'] = sorted(_nondet)
        _serialized = _json.dumps(_payload, separators=(',', ':'))
        if len(_serialized.encode('utf-8')) > _MAX_BYTES:
            _payload['status'] = 'truncated'
            _payload['truncatedReason'] = f"Trace payload exceeded 512 KiB limit ({_MAX_BYTES} bytes)."
            _payload['frames'] = _frames[:20] + [{
                'stepIndex': min(len(_frames), 20),
                'label': 'Trace truncated',
                'detail': _payload['truncatedReason'],
                'eventKind': 'truncated',
                'locals': [],
                'callStack': [{'fnName': '<module>', 'depth': 0, 'argsPreview': ''}],
            }]
            _serialized = _json.dumps(_payload, separators=(',', ':'))
        _sys.stdout.write(f"\\n{_SENTINEL}{_serialized}{_SENTINEL}\\n")
        _sys.stdout.flush()

_gam_vex_entry()
del _gam_vex_entry
`;
}

/**
 * Extracts and strictly validates the sandbox-emitted `VisualExecutionTrace` from raw stdout.
 * Always falls back cleanly to a failed/timed-out/cancelled trace if the sentinel is absent or invalid.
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
): { cleanOutput: string; visualTrace: VisualExecutionTrace } {
  const startIdx = rawOutput.indexOf(sentinel);
  const endIdx = startIdx !== -1 ? rawOutput.indexOf(sentinel, startIdx + sentinel.length) : -1;

  if (startIdx !== -1 && endIdx !== -1) {
    const jsonStr = rawOutput.slice(startIdx + sentinel.length, endIdx);
    const before = rawOutput.slice(0, startIdx).replace(/\n$/, '');
    const after = rawOutput.slice(endIdx + sentinel.length).replace(/^\n/, '');
    const cleanOutput = before && after ? `${before}\n${after}` : before || after;
    try {
      const parsed = JSON.parse(jsonStr);
      const validated = sanitizeVisualExecutionTrace(parsed);
      if (validated.ok) {
        return { cleanOutput, visualTrace: validated.trace };
      }
    } catch {
      // Fall through to safe fallback trace below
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
    cleanOutput: rawOutput,
    visualTrace: { ...fallbackTrace, byteSize: measureUtf8Bytes(fallbackTrace) },
  };
}

export function createPythonTraceSession(source: string, stdin = '', seq = 0) {
  const sourceRevisionHash = computeRevisionHash(source);
  const inputRevisionHash = computeRevisionHash(stdin);
  const executionSessionId = createExecutionSessionId('python', sourceRevisionHash, inputRevisionHash, seq);
  const randHex =
    typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function'
      ? Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('')
      : `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 10)}`;
  const sentinel = `__GAM_VEX_${randHex}__`;
  return { sourceRevisionHash, inputRevisionHash, executionSessionId, sentinel };
}
