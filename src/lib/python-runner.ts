/**
 * Runs pupils' Python in the browser (Pyodide) inside a Web Worker.
 *
 * - Free: no AI credits, no server, no Firestore reads.
 * - Real results: the output is what Python actually prints.
 * - Safe for the page: a never-ending loop is stopped after a time limit
 *   (the worker is thrown away and a fresh one is started), so the tab never freezes.
 * - Each run starts with a clean set of variables, so an old run cannot make a new answer "pass".
 */

import {
  buildPythonTraceWrappedCode,
  createPythonTraceSession,
  extractPythonVisualTrace,
  stripPythonTraceSentinels,
} from '@/lib/coding-platform/python-trace-adapter';
import type { VisualExecutionTrace } from '@/lib/coding-platform/visual-execution';

const PYODIDE_VERSION = '0.25.1';
const PYODIDE_BASE = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

export type PythonRunOptions = {
  /** Lines fed to input(), one per call. */
  stdin?: string;
  /**
   * When true, never invent fallback inputs ('18', 'blue', 'quit') when supplied stdin is exhausted,
   * and preserve empty supplied lines (e.g. `""` or `"\n"`). Exhausted input signals EOF (EOFError).
   * Defaults to false to preserve legacy Python Academy missions.
   */
  strictInput?: boolean;
  /** A Python expression checked after the program runs, in the program's own variables. */
  validation?: string;
  /** Folder to start in (os.getcwd()). */
  cwd?: string;
  /** Stop the program after this long (milliseconds), not counting package downloads. */
  timeoutMs?: number;
  /** Maximum time (milliseconds) to wait for package loading / 'started' before aborting (P2A-008). */
  preStartTimeoutMs?: number;
  /** Optional absolute hard deadline for Pyodide initialization (default 120000 ms, P2A-052). */
  bootTimeoutMs?: number;
  /** Optional inactivity deadline between boot progress signals (default 45000 ms, P2A-052). */
  bootInactivityMs?: number;
  /** Synchronous callback receiving this execution's unique runId for scoped cancellation & status tracking (P2A-065). */
  onRunId?: (runId: number) => void;
  /** Phase B: when true, captures a bounded deterministic `VisualExecutionTrace` inside the opaque-origin sandbox. */
  captureTrace?: boolean;
  /** Optional trace step cap (clamped to `VISUAL_EXECUTION_LIMITS.MAX_TRACE_STEPS = 500`). */
  maxTraceSteps?: number;
  /** Internal: partial-trace stream sentinel used by `runPython({ captureTrace: true })`. */
  _tracePartialSentinel?: string;
};

/**
 * Builds a deterministic stdin line reader matching the worker's `py.setStdin` contract.
 * Exported for unit tests (sufficient, exhausted, empty supplied lines, and multiline input).
 */
export function createStdinReader(
  stdin: string | undefined,
  strictInput: boolean,
  code: string
): () => string | undefined {
  if (strictInput) {
    // Preserve intentional empty lines; only undefined means zero supplied lines.
    const lines = stdin === undefined ? [] : stdin.replace(/\r\n/g, '\n').split('\n');
    let next = 0;
    return () => {
      if (next < lines.length) return lines[next++];
      return undefined; // Pyodide treats undefined as EOF -> raises EOFError
    };
  }
  const rawStdin = (stdin || '').trim();
  const inputs = rawStdin ? rawStdin.split('\n') : [];
  let next = 0;
  return () => {
    if (next < inputs.length) return inputs[next++];
    next++;
    if (next > 2 && /'quit'|"quit"/.test(code)) return 'quit';
    if (/int\s*\(\s*input|float\s*\(\s*input|old|age|number|tall|many/i.test(code)) return '18';
    return 'blue';
  };
}

export type PythonTerminationStatus =
  | 'completed'
  | 'exit_zero'
  | 'exit_nonzero'
  | 'error'
  | 'timeout'
  | 'cancelled'
  | 'infra_error';

export type PythonRunResult = {
  ok: boolean;
  /**
   * Standard output (`sys.stdout`) ONLY — used for expected-output grading (`outputMatches`).
   * Separated from `stderr` / warnings so diagnostics never contaminate graded output (P2A-047).
   */
  output: string;
  /** Standard error (`sys.stderr`, including Python warnings), captured via its own UTF-8 decoder (P2A-047). */
  stderr?: string;
  /** Chronological combined transcript (`stdout` + `stderr` interleaved in write order) for learner consoles (P2A-047). */
  consoleOutput?: string;
  /** A short, pupil-friendly error ("NameError: name 'x' is not defined (line 2)"). */
  error?: string;
  /** Structured termination classification (P2A-046). */
  termination?: PythonTerminationStatus;
  /** Process-style exit code when Python terminated normally (0) or via SystemExit (int). */
  exitCode?: number | null;
  /**
   * Non-authoritative practice feedback from `validation` (null when none was given or the program failed).
   * Must NEVER be used as authoritative consequential assessment without server-side grading (P2A-009).
   */
  passed: boolean | null;
  /** PNG (base64) of the current Matplotlib figure, if the program drew one. */
  image: string | null;
  timedOut?: boolean;
  stoppedByUser?: boolean;
  /** Count of fallback inputs invented in legacy non-strict stdin mode (P2A-023). */
  inventedInputCount?: number;
  /** Optional Phase B bounded visual execution trace (present only when `opts.captureTrace === true`). */
  visualTrace?: VisualExecutionTrace;
};

const PYODIDE_BOOTSTRAP = `
import os, sys, json, unittest, importlib.abc as _iabc, importlib.machinery as _imach

os.makedirs('/home/pyodide/text_files', exist_ok=True)
os.makedirs('/home/pyodide/images', exist_ok=True)
if '/home/pyodide' not in sys.path:
    sys.path.insert(0, '/home/pyodide')

# 1. Sample text & JSON files from Python Crash Course Cheat Sheet (7 tiny files, < 1 KB total)
with open('/home/pyodide/siddhartha.txt', 'w') as _f:
    _f.write("The river is everywhere at the same time.\\nSiddhartha listened to the water.\\nWisdom cannot be imparted.\\n")
with open('/home/pyodide/alice.txt', 'w') as _f:
    _f.write("Alice was beginning to get very tired of sitting by her sister on the bank.\\nDown the rabbit-hole she went!\\n")
with open('/home/pyodide/text_files/alice.txt', 'w') as _f:
    _f.write("Alice was beginning to get very tired of sitting by her sister on the bank.\\nDown the rabbit-hole she went!\\n")
with open('/home/pyodide/moby_dick.txt', 'w') as _f:
    _f.write("Call me Ishmael.\\nSome years ago—never mind how long precisely.\\n")
with open('/home/pyodide/little_women.txt', 'w') as _f:
    _f.write("Christmas won't be Christmas without any presents, grumbled Jo.\\n")
with open('/home/pyodide/numbers.json', 'w') as _f:
    json.dump([2, 3, 5, 7, 11, 13], _f)
with open('/home/pyodide/students.csv', 'w') as _f:
    _f.write("name,subject,score\\nAma,Math,92\\nKofi,Science,88\\nEsi,Coding,97\\nYaw,Math,85\\n")

# 2. Patch unittest.main so student TestCase classes in exec globals run cleanly without SystemExit
def _gam_unittest_main(*args, **kwargs):
    caller_globals = sys._getframe(1).f_globals
    suite = unittest.TestSuite()
    loader = unittest.TestLoader()
    for _val in list(caller_globals.values()):
        if isinstance(_val, type) and issubclass(_val, unittest.TestCase) and _val is not unittest.TestCase:
            suite.addTests(loader.loadTestsFromTestCase(_val))
    runner = unittest.TextTestRunner(stream=sys.stdout, verbosity=2)
    result = runner.run(suite)
    return result

unittest.main = _gam_unittest_main

# 3. P2 Lazy Shim Loader via sys.meta_path (zero MEMFS writes on boot, zero fragile regex source sniffing).
# Educational helper modules (pizza, car, full_names, accountant) and lightweight practice shims
# (pygal, pygame, django) are compiled & executed ONLY when actually imported by learner code.
_GAM_LAZY_SHIMS = {
    'pizza': (False, '''def make_pizza(size, *toppings):
    """Make a pizza."""
    print("\\\\nMaking a " + str(size) + " pizza.")
    print("Toppings:")
    for topping in toppings:
        print("- " + str(topping))
'''),
    'car': (False, '''"""Represent gas and electric cars."""
class Car:
    """A simple attempt to model a car."""
    def __init__(self, make, model, year):
        self.make = make
        self.model = model
        self.year = year
        self.fuel_capacity = 15
        self.fuel_level = 0
    def fill_tank(self):
        self.fuel_level = self.fuel_capacity
        print("Fuel tank is full.")
    def drive(self):
        print("The car is moving.")
    def update_fuel_level(self, new_level):
        if new_level <= self.fuel_capacity:
            self.fuel_level = new_level
        else:
            print("The tank can't hold that much!")
    def add_fuel(self, amount):
        if self.fuel_level + amount <= self.fuel_capacity:
            self.fuel_level += amount
            print("Added fuel.")
        else:
            print("The tank won't hold that much.")

class Battery:
    """A battery for an electric car."""
    def __init__(self, size=70):
        self.size = size
        self.charge_level = 0
    def get_range(self):
        if self.size == 70:
            return 240
        elif self.size == 85:
            return 270
        return 200

class ElectricCar(Car):
    """A simple model of an electric car."""
    def __init__(self, make, model, year):
        super().__init__(make, model, year)
        self.battery = Battery()
    def charge(self):
        self.battery.charge_level = 100
        print("The vehicle is fully charged.")
    def fill_tank(self):
        print("This car has no fuel tank!")
'''),
    'full_names': (False, '''def get_full_name(first, last, middle=''):
    """Return a full name."""
    if middle:
        full_name = "{0} {1} {2}".format(first, middle, last)
    else:
        full_name = "{0} {1}".format(first, last)
    return full_name.title()
'''),
    'accountant': (False, '''class Accountant:
    """Manage a bank account."""
    def __init__(self, balance=0):
        self.balance = balance
    def deposit(self, amount):
        self.balance += amount
    def withdraw(self, amount):
        self.balance -= amount
'''),
    'pygal': (True, '''class Config:
    def __init__(self, **kw):
        self.show_y_guides = True
        self.width = 800
        self.dots_size = 3
        for k, v in kw.items():
            setattr(self, k, v)

class _BaseChart:
    def __init__(self, *args, **kwargs):
        self.title = kwargs.get('title', '')
        self.x_labels = kwargs.get('x_labels', None)
        self.x_title = kwargs.get('x_title', '')
        self.y_title = kwargs.get('y_title', '')
        self.force_uri_protocol = 'http'
        self.series = []
        self.kind = 'line'
    def add(self, label, values, **kwargs):
        if isinstance(values, dict):
            vals = list(values.values())
            if not self.x_labels:
                self.x_labels = [str(k) for k in values.keys()]
        else:
            vals = list(values)
        self.series.append((label, vals, kwargs))
    def render_to_file(self, filename='chart.svg'):
        with open(filename, 'w') as f:
            f.write('<svg xmlns="http://www.w3.org/2000/svg"><title>' + str(self.title) + '</title></svg>')
        try:
            import matplotlib
            matplotlib.use('Agg')
            import matplotlib.pyplot as plt
            plt.figure(figsize=(7, 4.2))
            for label, vals, _kw in self.series:
                clean = [v['value'] if isinstance(v, dict) and 'value' in v else v for v in vals]
                if self.kind == 'bar':
                    xs = [str(x) for x in (self.x_labels or range(len(clean)))]
                    plt.bar(xs[:len(clean)], clean, label=label)
                elif self.kind == 'xy' and clean and isinstance(clean[0], (tuple, list)):
                    plt.scatter([p[0] for p in clean], [p[1] for p in clean], label=label)
                else:
                    xs = list(self.x_labels) if self.x_labels and len(list(self.x_labels)) == len(clean) else list(range(len(clean)))
                    plt.plot(xs, clean, marker='o', label=label)
            if self.title: plt.title(self.title)
            if self.x_title: plt.xlabel(self.x_title)
            if self.y_title: plt.ylabel(self.y_title)
            if self.series: plt.legend()
        except Exception:
            pass
        print("Rendered chart to " + str(filename))

class Line(_BaseChart):
    def __init__(self, *a, **kw):
        super().__init__(*a, **kw)
        self.kind = 'line'

class Bar(_BaseChart):
    def __init__(self, *a, **kw):
        super().__init__(*a, **kw)
        self.kind = 'bar'

class XY(_BaseChart):
    def __init__(self, *a, **kw):
        super().__init__(*a, **kw)
        self.kind = 'xy'
'''),
    'pygal.style': (False, '''class Style:
    def __init__(self, **kw):
        self.colors = []
        self.plot_background = '#ffffff'
        self.major_label_font_size = 14
        self.label_font_size = 12
class LightGreenStyle(Style): pass
class LightenStyle(Style):
    def __init__(self, color='#336688', **kw):
        super().__init__(**kw)
        self.base_color = color
'''),
    'pygal.maps': (True, ''''''),
    'pygal.maps.world': (False, '''from pygal import _BaseChart
COUNTRIES = {'ca': 'Canada', 'mx': 'Mexico', 'us': 'United States', 'gh': 'Ghana', 'ng': 'Nigeria', 'gb': 'United Kingdom', 'fr': 'France', 'de': 'Germany'}
class World(_BaseChart):
    def __init__(self, *a, **kw):
        super().__init__(*a, **kw)
        self.kind = 'bar'
    def add(self, label, data, **kw):
        if isinstance(data, list):
            super().add(label, {c: 1 for c in data}, **kw)
        else:
            super().add(label, data, **kw)
'''),
    'pygame': (True, '''QUIT = 256
KEYDOWN = 768
KEYUP = 769
MOUSEBUTTONDOWN = 1025
K_RIGHT = 1073741903
K_LEFT = 1073741904
K_SPACE = 32
K_q = 113

class Rect:
    def __init__(self, left, top, width, height):
        self.x = int(left)
        self.y = int(top)
        self.width = int(width)
        self.height = int(height)
    @property
    def left(self): return self.x
    @left.setter
    def left(self, v): self.x = int(v)
    @property
    def right(self): return self.x + self.width
    @property
    def top(self): return self.y
    @top.setter
    def top(self, v): self.y = int(v)
    @property
    def bottom(self): return self.y + self.height
    @property
    def centerx(self): return self.x + self.width // 2
    @centerx.setter
    def centerx(self, v): self.x = int(v) - self.width // 2
    @property
    def centery(self): return self.y + self.height // 2
    @centery.setter
    def centery(self, v): self.y = int(v) - self.height // 2
    @property
    def center(self): return (self.centerx, self.centery)
    @center.setter
    def center(self, pt):
        self.centerx, self.centery = pt[0], pt[1]
    @property
    def size(self): return (self.width, self.height)
    @property
    def midbottom(self): return (self.centerx, self.bottom)
    @midbottom.setter
    def midbottom(self, pt):
        self.centerx = pt[0]
        self.y = int(pt[1]) - self.height
    def collidepoint(self, pt):
        px, py = pt[0], pt[1]
        return self.left <= px <= self.right and self.top <= py <= self.bottom
    def colliderect(self, other):
        return not (self.right < other.left or self.left > other.right or self.bottom < other.top or self.top > other.bottom)

class Surface:
    def __init__(self, size=(1200, 800)):
        self._size = size
        self.bg_color = (230, 230, 230)
        self.drawn = []
    def get_rect(self):
        return Rect(0, 0, self._size[0], self._size[1])
    def fill(self, color):
        self.bg_color = color
    def blit(self, img, rect):
        r = rect if isinstance(rect, Rect) else img.get_rect()
        self.drawn.append(('blit', r, getattr(img, 'label', 'sprite')))

_active_screen = Surface((1200, 800))
_caption = "Pygame Window"

def init():
    return (6, 0)

class display:
    @staticmethod
    def set_mode(size=(1200, 800)):
        global _active_screen
        _active_screen = Surface(size)
        return _active_screen
    @staticmethod
    def set_caption(title):
        global _caption
        _caption = str(title)
    @staticmethod
    def flip():
        pass

class draw:
    @staticmethod
    def rect(surface, color, rect):
        surface.drawn.append(('rect', rect, color))

class image:
    @staticmethod
    def load(path):
        s = Surface((60, 48))
        s.label = path
        return s

class _Event:
    def __init__(self, t, key=None):
        self.type = t
        self.key = key

_event_calls = 0
class event:
    @staticmethod
    def get():
        global _event_calls
        _event_calls += 1
        if _event_calls == 1:
            return [_Event(KEYDOWN, K_RIGHT)]
        return [_Event(QUIT)]

class mouse:
    @staticmethod
    def get_pos():
        return (600, 400)
    @staticmethod
    def set_visible(flag):
        pass

class font:
    class SysFont:
        def __init__(self, name, size):
            self.size = size
        def render(self, text, antialias, color, bg=None):
            s = Surface((len(str(text)) * 12, self.size))
            s.label = str(text)
            return s

class _SpriteMod:
    class Sprite:
        def __init__(self):
            self.rect = Rect(0, 0, 16, 16)
        def update(self, *a, **kw):
            pass
    class Group:
        def __init__(self):
            self._items = []
        def add(self, item):
            if item not in self._items:
                self._items.append(item)
        def remove(self, item):
            if item in self._items:
                self._items.remove(item)
        def sprites(self):
            return list(self._items)
        def update(self, *a, **kw):
            for s in list(self._items):
                s.update(*a, **kw)
        def __iter__(self):
            return iter(self._items)
        def __len__(self):
            return len(self._items)
    @staticmethod
    def spritecollideany(sprite, group):
        for g in group:
            if hasattr(sprite, 'rect') and hasattr(g, 'rect') and sprite.rect.colliderect(g.rect):
                return g
        return None
    @staticmethod
    def groupcollide(group1, group2, dokill1, dokill2):
        hits = {}
        for s1 in list(group1):
            for s2 in list(group2):
                if hasattr(s1, 'rect') and hasattr(s2, 'rect') and s1.rect.colliderect(s2.rect):
                    hits.setdefault(s1, []).append(s2)
                    if dokill1: group1.remove(s1)
                    if dokill2: group2.remove(s2)
        return hits

sprite = _SpriteMod()
'''),
    'pygame.sprite': (False, '''from pygame import sprite as _s
Sprite = _s.Sprite
Group = _s.Group
spritecollideany = _s.spritecollideany
groupcollide = _s.groupcollide
'''),
    'django': (True, ''''''),
    'django.db': (True, '''class _Field:
    def __init__(self, *a, **kw):
        self.args = a
        self.kwargs = kw
class _QuerySet(list):
    def order_by(self, field):
        rev = str(field).startswith('-')
        key = str(field).lstrip('-')
        return _QuerySet(sorted(self, key=lambda x: getattr(x, key, ''), reverse=rev))
    def filter(self, **kw):
        return _QuerySet([x for x in self if all(getattr(x, k, None) == v for k, v in kw.items())])
class _Manager:
    def __init__(self, cls):
        self.cls = cls
        self._rows = []
    def all(self):
        return _QuerySet(self._rows)
    def get(self, **kw):
        for r in self._rows:
            if all(getattr(r, k, None) == v for k, v in kw.items()):
                return r
        if self._rows:
            return self._rows[0]
        obj = self.cls(id=kw.get('id', 1), text='Chess')
        self._rows.append(obj)
        return obj
    def filter(self, **kw):
        return _QuerySet([r for r in self._rows if all(getattr(r, k, None) == v for k, v in kw.items())])
    def create(self, **kw):
        obj = self.cls(**kw)
        self._rows.append(obj)
        return obj
class _ModelMeta(type):
    def __new__(mcs, name, bases, attrs):
        cls = super().__new__(mcs, name, bases, attrs)
        cls.objects = _Manager(cls)
        return cls
class models:
    CharField = _Field
    TextField = _Field
    DateTimeField = _Field
    ForeignKey = _Field
    class Model(metaclass=_ModelMeta):
        def __init__(self, **kw):
            self.id = kw.get('id', len(self.__class__.objects._rows) + 1)
            for k, v in kw.items():
                setattr(self, k, v)
        def save(self):
            if self not in self.__class__.objects._rows:
                self.__class__.objects._rows.append(self)
        def __repr__(self):
            return f"<{self.__class__.__name__}: {self.__str__()}>"
'''),
    'django.shortcuts': (False, '''def render(request, template_name, context=None):
    return {'template': template_name, 'context': context or {}}
'''),
    'django.http': (False, '''class Http404(Exception): pass
class HttpResponseRedirect(dict):
    def __init__(self, url):
        super().__init__(redirect=url)
'''),
    'django.conf': (True, ''''''),
    'django.conf.urls': (False, '''def url(pattern, view, kwargs=None, name=None):
    return {'pattern': pattern, 'view': view, 'name': name}
def include(arg, namespace=None):
    return {'include': arg, 'namespace': namespace}
'''),
    'django.contrib': (True, ''''''),
    'django.contrib.admin': (False, '''class _AdminSite:
    def __init__(self):
        self.registered = []
        self.urls = []
    def register(self, model):
        self.registered.append(model)
site = _AdminSite()
'''),
    'django.contrib.auth': (True, '''def login(request, user): return True
def logout(request): return True
def authenticate(username=None, password=None): return {'username': username}
'''),
    'django.contrib.auth.models': (False, '''from django.db import models
class User(models.Model):
    pass
'''),
    'django.contrib.auth.decorators': (False, '''def login_required(fn):
    fn._login_required = True
    return fn
'''),
}

class _GamLazyLoader(_iabc.Loader):
    def __init__(self, src):
        self._src = src
    def create_module(self, spec):
        return None
    def exec_module(self, module):
        exec(compile(self._src, '<gam_shim:' + module.__name__ + '>', 'exec'), module.__dict__)

class _GamLazyFinder(_iabc.MetaPathFinder):
    def find_spec(self, fullname, path, target=None):
        entry = _GAM_LAZY_SHIMS.get(fullname)
        if entry is None:
            return None
        is_pkg, src = entry
        return _imach.ModuleSpec(fullname, _GamLazyLoader(src), is_package=is_pkg)

sys.meta_path.append(_GamLazyFinder())
`;

/**
 * Hard limits applied to learner code and to everything the sandbox sends back.
 * The sandbox is untrusted: pupils can edit and run arbitrary Python, and pasted snippets can come from anywhere.
 */
export const PYTHON_SANDBOX_LIMITS = {
  maxCodeChars: 100_000,
  maxStdinChars: 50_000,
  maxValidationChars: 20_000,
  /** Stdout+stderr kept inside the sandbox; anything beyond is dropped and flagged. */
  maxOutputChars: 200_000,
  maxErrorChars: 2_000,
  maxImageBase64Chars: 8_000_000,
  /**
   * P2A-062: Hard WebAssembly linear-memory ceiling (64 KiB pages).
   * 4096 pages = 256 MiB, enforced at the browser WebAssembly.Memory level on env.memory import
   * so single-run allocations like bytearray(1_800_000_000) fail cleanly with MemoryError.
   */
  maxWasmMemoryPages: 4096,
} as const;

/**
 * Content-Security-Policy applied INSIDE the sandbox iframe (the worker inherits it):
 *  - connect-src only the Pyodide CDN path => learner code cannot fetch/XHR/WebSocket anywhere else
 *    (no school API, no attacker server, no PyPI).
 *  - script-src only the Pyodide CDN path + blob: (the worker bootstrap) + eval/wasm that Pyodide itself needs.
 *  - worker-src blob: only; everything else default-src 'none'.
 */
export const PYTHON_SANDBOX_CSP = [
  "default-src 'none'",
  `script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net/pyodide/`,
  `connect-src https://cdn.jsdelivr.net/pyodide/`,
  "worker-src blob:",
  "img-src data: blob:",
  "style-src 'unsafe-inline'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

const WORKER_SOURCE = `
// Fail closed: the runtime only starts inside a sandbox with an opaque origin. If this worker ever runs with a real
// origin (same-origin as the school app) it could reach cookies, IndexedDB and authenticated APIs, so refuse to start.
if (self.origin !== 'null') {
  postMessage({ type: 'failed', error: 'Python is disabled because the safe sandbox could not be established.' });
  throw new Error('sandbox isolation check failed');
}
(function () {
  // Capture pristine channel & object intrinsics inside a private closure BEFORE Pyodide or learner code executes (P2A-009, P2A-033).
  // Learner code (import js) can only inspect properties of self/globalThis; it cannot reach _port, _portPost, or _sessionToken.
  // Using _objCreate(null) + _defProp prevents Object.prototype.sessionToken setters from ever being invoked (P2A-033 E7).
  const _portPost = MessagePort.prototype.postMessage;
  const _objCreate = Object.create;
  const _objKeys = Object.keys;
  const _defProp = Object.defineProperty;
  const _getOwnDesc = Object.getOwnPropertyDescriptor;
  const _arrJoin = Array.prototype.join;
  const _arrPush = Array.prototype.push;
  const _strSplit = String.prototype.split;
  const _strSlice = String.prototype.slice;
  const _strTrimEnd = String.prototype.trimEnd;
  const _strMatch = String.prototype.match;
  const _regTest = RegExp.prototype.test;
  const _jsonStringify = JSON.stringify;
  const _TextDecoder = TextDecoder;
  const _tdDecode = TextDecoder.prototype.decode;
  const _streamOpt = _objCreate(null);
  _defProp(_streamOpt, 'stream', { value: true, enumerable: true, writable: false, configurable: false });
  let _port = null;
  let _sessionToken = null;
  let _jsAccessed = false;
  let py = null;
  let _gamExecFn = null;
  let bootState = 'waiting'; // 'waiting' | 'ready' | 'failed'
  let bootErr = '';

  function sendPriv(payload) {
    if (!_port) return;
    const clean = _objCreate(null);
    const keys = _objKeys(payload);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      _defProp(clean, k, { value: payload[k], enumerable: true, writable: true, configurable: true });
    }
    _defProp(clean, 'sessionToken', { value: _sessionToken, enumerable: true, writable: true, configurable: true });
    _portPost.call(_port, clean);
  }

  function isJsRealmTainted() {
    if (_jsAccessed) return true;
    try {
      if (
        Array.prototype.join !== _arrJoin ||
        Array.prototype.push !== _arrPush ||
        String.prototype.split !== _strSplit ||
        RegExp.prototype.test !== _regTest ||
        Object.keys !== _objKeys ||
        JSON.stringify !== _jsonStringify
      ) return true;
      if (_getOwnDesc(Object.prototype, 'sessionToken') !== undefined) return true;
      if (py && py.runPython("'js' in __import__('sys').modules")) return true;
    } catch (_) {
      return true;
    }
    return false;
  }

  importScripts('${PYODIDE_BASE}pyodide.js');
  sendPriv({ type: 'boot_progress', stage: 'pyodide_script_loaded', bytesLoaded: 0 });
  // P2A-052: Wrap self.fetch ONLY during loadPyodide() to report genuine streaming download byte progress
  // so the host inactivity timer tracks real transfer activity on slower links (e.g. 0.8 Mbps).
  // Restored immediately after loadPyodide() settles, before any learner code executes.
  const _origFetch = typeof self.fetch === 'function' ? self.fetch.bind(self) : null;
  let _bootBytesLoaded = 0;
  let _lastProgressAt = 0;
  if (_origFetch && typeof ReadableStream === 'function' && typeof Response === 'function') {
    self.fetch = function (input, init) {
      return _origFetch(input, init).then(function (resp) {
        if (!resp || !resp.ok || !resp.body || typeof resp.body.getReader !== 'function') return resp;
        const reader = resp.body.getReader();
        const stream = new ReadableStream({
          pull: function (controller) {
            return reader.read().then(function (chunk) {
              if (chunk.done) {
                controller.close();
                return;
              }
              if (chunk.value && chunk.value.byteLength) {
                _bootBytesLoaded += chunk.value.byteLength;
                const now = Date.now();
                if (now - _lastProgressAt >= 1200) {
                  _lastProgressAt = now;
                  sendPriv({ type: 'boot_progress', stage: 'downloading', bytesLoaded: _bootBytesLoaded });
                }
              }
              controller.enqueue(chunk.value);
            });
          },
          cancel: function (reason) {
            try { return reader.cancel(reason); } catch (_) {}
          },
        });
        return new Response(stream, { status: resp.status, statusText: resp.statusText, headers: resp.headers });
      });
    };
  }
  // P2A-062 & P2A-074 (Hybrid Defense):
  // Layer 1 (Python-to-JS Bridge Capability Restriction): During learner code execution, direct and indirect
  //   access to js / pyodide_js / _pyodide_core / pyodide.ffi (via import, __import__, importlib, or sys.modules)
  //   is blocked at the Python boundary while preserving Pyodide bootstrap, NumPy, Matplotlib, and stdlib.
  // Layer 2 (Aggregate JS & WebAssembly Allocation Accounting — Defense-in-Depth):
  //   - Aggregate WebAssembly.Memory accounting across ALL instances + WebAssembly.Memory.prototype.grow()
  //     enforces a single 256 MiB (4096-page) worker-wide linear memory ceiling.
  //   - ArrayBuffer (initial + maxByteLength + .resize() + .transfer() + .transferToFixedLength()),
  //     SharedArrayBuffer (.grow()), and all TypedArray constructors + .prototype.constructor are permanently
  //     sealed against > 64 MiB single / > 128 MiB cumulative learner allocations.
  // Residual browser limit (explicitly documented): Plain JS heap objects/strings have no browser RLIMIT_AS
  //   and remain bounded by capability restriction, timeoutMs, unconditional worker recycling, and process limits.
  const _OrigWasmMemory = typeof WebAssembly !== 'undefined' && typeof WebAssembly.Memory === 'function' ? WebAssembly.Memory : null;
  const _MAX_WASM_PAGES = ${PYTHON_SANDBOX_LIMITS.maxWasmMemoryPages};
  let _totalWasmPages = 0;
  let _learnerExecActive = false;
  let _learnerJsAllocBytes = 0;
  const _MAX_JS_SINGLE_BYTES = 64 * 1024 * 1024;
  const _MAX_JS_CUMULATIVE_BYTES = 128 * 1024 * 1024;
  if (_OrigWasmMemory) {
    const _origWasmGrow = typeof _OrigWasmMemory.prototype.grow === 'function' ? _OrigWasmMemory.prototype.grow : null;
    const _ClampedWasmMemory = function (desc) {
      const d = desc && typeof desc === 'object' ? Object.assign({}, desc) : {};
      const init = typeof d.initial === 'number' && d.initial > 0 ? Math.floor(d.initial) : 256;
      if (init > _MAX_WASM_PAGES || (_totalWasmPages + init) > _MAX_WASM_PAGES) {
        throw new RangeError('Aggregate WebAssembly.Memory allocation exceeds the 256 MiB sandbox ceiling.');
      }
      const remaining = _MAX_WASM_PAGES - _totalWasmPages;
      const reqMax = typeof d.maximum === 'number' && d.maximum > 0 ? Math.floor(d.maximum) : remaining;
      d.maximum = Math.max(init, Math.min(reqMax, remaining));
      const mem = new _OrigWasmMemory(d);
      _totalWasmPages += init;
      return mem;
    };
    _ClampedWasmMemory.prototype = _OrigWasmMemory.prototype;
    if (_origWasmGrow) {
      const _guardedWasmGrow = function (delta) {
        const inc = Number(delta);
        if (!Number.isFinite(inc) || inc < 0 || (_totalWasmPages + inc) > _MAX_WASM_PAGES) {
          throw new RangeError('Aggregate WebAssembly.Memory growth exceeds the 256 MiB sandbox ceiling.');
        }
        const prev = _origWasmGrow.call(this, delta);
        _totalWasmPages += inc;
        return prev;
      };
      try {
        _defProp(_OrigWasmMemory.prototype, 'grow', {
          value: _guardedWasmGrow,
          writable: false,
          configurable: false,
        });
      } catch (_) {}
    }
    try {
      _defProp(WebAssembly, 'Memory', {
        value: _ClampedWasmMemory,
        writable: false,
        configurable: false,
        enumerable: true,
      });
      _defProp(_OrigWasmMemory.prototype, 'constructor', {
        value: _ClampedWasmMemory,
        writable: false,
        configurable: false,
      });
    } catch (_) {
      WebAssembly.Memory = _ClampedWasmMemory;
    }
  }
  function installJsBufferGuards() {
    if (typeof Proxy !== 'function') return;
    const checkBytes = (bytes) => {
      if (!_learnerExecActive) return;
      if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return;
      if (bytes > _MAX_JS_SINGLE_BYTES || (_learnerJsAllocBytes + bytes) > _MAX_JS_CUMULATIVE_BYTES) {
        throw new RangeError('JavaScript buffer allocation exceeds the sandbox memory limit.');
      }
      _learnerJsAllocBytes += bytes;
    };
    const guardProtoMethod = (proto, methodName, computeBytes) => {
      if (!proto || typeof proto[methodName] !== 'function') return;
      const orig = proto[methodName];
      const wrapped = function (...args) {
        if (_learnerExecActive) {
          const bytes = computeBytes.call(this, args);
          checkBytes(bytes);
        }
        return orig.apply(this, args);
      };
      try {
        _defProp(proto, methodName, { value: wrapped, writable: false, configurable: false });
      } catch (_) {}
    };
    const guardCtor = (name, bpe) => {
      const Orig = self[name];
      if (typeof Orig !== 'function') return;
      const Guarded = new Proxy(Orig, {
        construct(target, args, newTarget) {
          if (args && args.length > 0 && typeof args[0] === 'number') {
            checkBytes(args[0] * bpe);
          } else if (args && args.length > 0 && args[0] && typeof args[0] === 'object' && typeof args[0].length === 'number' && !(args[0] instanceof ArrayBuffer) && !ArrayBuffer.isView(args[0])) {
            checkBytes(args[0].length * bpe);
          }
          if ((name === 'ArrayBuffer' || name === 'SharedArrayBuffer') && args && args.length > 1 && args[1] && typeof args[1] === 'object' && typeof args[1].maxByteLength === 'number') {
            if (_learnerExecActive && args[1].maxByteLength > _MAX_JS_SINGLE_BYTES) {
              throw new RangeError('Resizable buffer maxByteLength exceeds the sandbox memory limit.');
            }
          }
          return Reflect.construct(target, args, newTarget === Guarded ? target : newTarget);
        },
        apply(target, thisArg, args) {
          if (args && args.length > 0 && typeof args[0] === 'number') {
            checkBytes(args[0] * bpe);
          }
          return Reflect.apply(target, thisArg, args);
        },
      });
      try {
        _defProp(self, name, { value: Guarded, writable: false, configurable: false, enumerable: false });
      } catch (_) {}
      try {
        if (Orig.prototype) {
          _defProp(Orig.prototype, 'constructor', { value: Guarded, writable: false, configurable: false });
        }
      } catch (_) {}
    };
    guardProtoMethod(ArrayBuffer.prototype, 'resize', function (args) {
      const target = args && args.length > 0 ? Number(args[0]) : 0;
      if (target > _MAX_JS_SINGLE_BYTES) return target;
      return Math.max(0, target - (this.byteLength || 0));
    });
    guardProtoMethod(ArrayBuffer.prototype, 'transfer', function (args) {
      return args && args.length > 0 && args[0] !== undefined ? Number(args[0]) : (this.byteLength || 0);
    });
    guardProtoMethod(ArrayBuffer.prototype, 'transferToFixedLength', function (args) {
      return args && args.length > 0 && args[0] !== undefined ? Number(args[0]) : (this.byteLength || 0);
    });
    if (typeof self.SharedArrayBuffer === 'function' && self.SharedArrayBuffer.prototype) {
      guardProtoMethod(self.SharedArrayBuffer.prototype, 'grow', function (args) {
        const target = args && args.length > 0 ? Number(args[0]) : 0;
        if (target > _MAX_JS_SINGLE_BYTES) return target;
        return Math.max(0, target - (this.byteLength || 0));
      });
    }
    guardCtor('ArrayBuffer', 1);
    if (typeof self.SharedArrayBuffer === 'function') guardCtor('SharedArrayBuffer', 1);
    guardCtor('Int8Array', 1);
    guardCtor('Uint8Array', 1);
    guardCtor('Uint8ClampedArray', 1);
    guardCtor('Int16Array', 2);
    guardCtor('Uint16Array', 2);
    guardCtor('Int32Array', 4);
    guardCtor('Uint32Array', 4);
    guardCtor('Float32Array', 4);
    guardCtor('Float64Array', 8);
    guardCtor('BigInt64Array', 8);
    guardCtor('BigUint64Array', 8);
  }
  // P2A-097: Permanently neutralize nested execution-realm constructors on self and its prototype chain
  // so untrusted code cannot spawn a fresh JS Worker/SharedWorker realm that bypasses memory/bridge guards.
  function lockDownExecutionRealms(extraNames) {
    const names = extraNames || ['Worker', 'SharedWorker', 'ServiceWorker', 'BroadcastChannel'];
    for (let i = 0; i < names.length; i++) {
      const name = names[i];
      try {
        if (name in self) {
          _defProp(self, name, { value: undefined, writable: false, configurable: false, enumerable: false });
        }
      } catch (_) {}
      try {
        let proto = Object.getPrototypeOf(self);
        while (proto && proto !== Object.prototype) {
          const desc = _getOwnDesc(proto, name);
          if (desc && desc.configurable) {
            _defProp(proto, name, { value: undefined, writable: false, configurable: false, enumerable: false });
          }
          proto = Object.getPrototypeOf(proto);
        }
      } catch (_) {}
    }
  }
  const ready = loadPyodide({ indexURL: '${PYODIDE_BASE}' }).then(async p => {
    if (_origFetch) self.fetch = _origFetch;
    installJsBufferGuards();
    lockDownExecutionRealms();
    py = p;
    sendPriv({ type: 'boot_progress', stage: 'pyodide_loaded', bytesLoaded: _bootBytesLoaded });
    await py.runPythonAsync(${JSON.stringify(PYODIDE_BOOTSTRAP)});
    // P2A-046 & P2A-093 (G5 hardened): Defence-in-depth Python execution wrapper + native-JS bridge guard.
    // - Both the sys.meta_path[0] finder and sys.addaudithook callback are native JS functions/objects
    //   (Pyodide JsProxy) with ZERO Python __closure__ cells and ZERO writable Python attributes.
    // - The block-active boolean (_learnerExecActive) and blocked prefix check live strictly in the
    //   private JS worker IIFE closure; Python code cannot rebind _is_bridge_mod or flip any closure cell.
    // - Bridge modules are stashed in JS (never in Python frame locals) before learner code executes.
    // - P2A-101: _run executes via pure CPython compile/exec (standard Python; top-level await is not supported).
    const _GUARD_PREFIXES = ['js', 'pyodide_js', '_pyodide_core', 'pyodide.ffi'];
    const _isGuardedBridge = (m) => {
      const s = String(m || '');
      for (let i = 0; i < _GUARD_PREFIXES.length; i++) {
        const pre = _GUARD_PREFIXES[i];
        if (s === pre || s.startsWith(pre + '.')) return true;
      }
      return false;
    };
    const _pyRaiseBridgeImportError = py.runPython(
      "(lambda m: (_ for _ in ()).throw(ImportError(\\\"JavaScript bridge module '\\\" + str(m) + \\\"' is disabled in the GAM EDU Python sandbox.\\\")))"
    );
    const _jsAuditHook = (ev, args) => {
      if (ev === 'import' && args && args.length > 0) {
        const m = String(args[0]);
        if (_isGuardedBridge(m)) {
          _jsAccessed = true;
          if (_learnerExecActive) {
            _pyRaiseBridgeImportError(m);
          }
        }
      }
    };
    const _jsMetaPathFinder = Object.freeze({
      find_spec(fullname) {
        const m = String(fullname || '');
        if (_learnerExecActive && _isGuardedBridge(m)) {
          _jsAccessed = true;
          _pyRaiseBridgeImportError(m);
        }
        return undefined;
      },
    });
    const _sysForGuard = py.pyimport('sys');
    _sysForGuard.addaudithook(_jsAuditHook);
    _sysForGuard.meta_path.insert(0, _jsMetaPathFinder);
    if (_sysForGuard && typeof _sysForGuard.destroy === 'function') _sysForGuard.destroy();
    await py.runPythonAsync(
      "def _gam_install_runner():\\n" +
      "    import sys as _sys\\n" +
      "    def _run(_src, _ns):\\n" +
      "        try:\\n" +
      "            exec(compile(_src, '<exec>', 'exec'), _ns)\\n" +
      "            return [True, 0, None, 'completed']\\n" +
      "        except SystemExit as _se:\\n" +
      "            _c = _se.code\\n" +
      "            if _c is None or _c == 0:\\n" +
      "                return [True, 0, None, 'exit_zero']\\n" +
      "            if isinstance(_c, bool):\\n" +
      "                _code_int = 1 if _c else 0\\n" +
      "                if _code_int == 0:\\n" +
      "                    return [True, 0, None, 'exit_zero']\\n" +
      "                return [False, 1, 'Program exited with status 1.', 'exit_nonzero']\\n" +
      "            if isinstance(_c, int):\\n" +
      "                return [False, int(_c), 'Program exited with status ' + str(int(_c)) + '.', 'exit_nonzero']\\n" +
      "            _msg = str(_c)\\n" +
      "            try:\\n" +
      "                _sys.stderr.write(_msg + '\\\\n')\\n" +
      "            except Exception:\\n" +
      "                pass\\n" +
      "            return [False, 1, _msg, 'exit_nonzero']\\n" +
      "    return _run\\n" +
      "_gam_run_user_code = _gam_install_runner()\\n" +
      "del _gam_install_runner\\n"
    );
    _gamExecFn = py.globals.get('_gam_run_user_code');
    py.globals.delete('_gam_run_user_code');
    _jsAccessed = false;
    bootState = 'ready';
    sendPriv({ type: 'boot_progress', stage: 'bootstrap_complete' });
    sendPriv({ type: 'ready' });
  }).catch(e => {
    if (_origFetch) self.fetch = _origFetch;
    bootState = 'failed';
    bootErr = String(e && e.message || e);
    sendPriv({ type: 'failed', error: bootErr });
  });

  function friendlyError(msg) {
    const text = String(msg || '');
    const rawLines = _strSplit.call(text, '\\n');
    const lines = [];
    for (let i = 0; i < rawLines.length; i++) {
      const trimmed = _strTrimEnd.call(rawLines[i]);
      if (trimmed) _arrPush.call(lines, trimmed);
    }
    let lineNo = null;
    for (let i = 0; i < lines.length; i++) {
      const m = _strMatch.call(lines[i], /File "<exec>", line (\\d+)/);
      if (m) lineNo = m[1];
    }
    const last = lines.length ? lines[lines.length - 1] : text;
    const formatted = lineNo ? last + ' (line ' + lineNo + ')' : last;
    if (_regTest.call(/['"]await['"] outside (?:async )?function/i, formatted)) {
      return formatted + " — Top-level 'await' is not supported in this synchronous GAM EDU Python sandbox. Use standard synchronous Python functions here (in desktop Python 3.7+, place 'await' inside an 'async def' function and run it with asyncio.run()).";
    }
    if (_regTest.call(/asyncio\\.run\\(\\) cannot be called from a running event loop/i, formatted)) {
      return formatted + " — asyncio.run() is not supported inside this synchronous browser Python sandbox (Pyodide runs inside the browser event loop). Use standard synchronous Python functions for GAM EDU lessons; async execution support is planned on the Coding Platform roadmap.";
    }
    return formatted;
  }

  async function handleRun(msg) {
    const { id, runToken, code, stdin, strictInput, validation, cwd, tracePartialSentinel } = msg;
    const partialMarker = typeof tracePartialSentinel === 'string' && tracePartialSentinel.length > 0 ? tracePartialSentinel : '';
    await ready;
    if (!py) {
      sendPriv({ type: 'result', id, runToken, ok: false, output: '', error: 'Python could not start. Check your internet connection and reload.', passed: null, image: null, inventedInputCount: 0 });
      return;
    }
    // P2A-045 & P2A-047: Byte-stream stdout/stderr capture with independent streaming UTF-8 decoders.
    // - stdout is accumulated in stdoutBuf (returned as result.output for expected-output grading).
    // - stderr (including Python warnings) is accumulated separately in stderrBuf (result.stderr)
    //   so diagnostics never contaminate graded stdout.
    // - consoleBuf records chronological interleaved stdout + stderr (result.consoleOutput) for UI consoles.
    // - All three buffers are independently bounded at MAX_OUT so memory remains strictly capped.
    const MAX_OUT = ${PYTHON_SANDBOX_LIMITS.maxOutputChars};
    const makeStreamBuf = () => ({ chunks: [], len: 0, truncated: false });
    const stdoutBuf = makeStreamBuf();
    const stderrBuf = makeStreamBuf();
    const consoleBuf = makeStreamBuf();
    let captureEnabled = true;
    const stdoutDec = new _TextDecoder('utf-8');
    const stderrDec = new _TextDecoder('utf-8');
    const appendTo = (b, text) => {
      if (!captureEnabled || b.truncated || !text || text.length === 0) return;
      if (b.len + text.length >= MAX_OUT) {
        const remaining = MAX_OUT - b.len;
        if (remaining > 0) _arrPush.call(b.chunks, _strSlice.call(text, 0, remaining));
        _arrPush.call(b.chunks, '\\n[output truncated: too much text]');
        b.len = MAX_OUT;
        b.truncated = true;
      } else {
        _arrPush.call(b.chunks, text);
        b.len += text.length;
      }
    };
    let partialPending = '';
    const routeStdoutText = (text) => {
      if (!partialMarker) {
        appendTo(stdoutBuf, text);
        appendTo(consoleBuf, text);
        return;
      }
      partialPending += text;
      while (true) {
        const sIdx = partialPending.indexOf(partialMarker);
        if (sIdx === -1) {
          // Keep tail up to marker length in case a marker spans two UTF-8 chunks
          const keep = Math.max(0, partialPending.length - (partialMarker.length - 1));
          if (keep > 0) {
            const safeChunk = _strSlice.call(partialPending, 0, keep);
            appendTo(stdoutBuf, safeChunk);
            appendTo(consoleBuf, safeChunk);
            partialPending = _strSlice.call(partialPending, keep);
          }
          break;
        }
        if (sIdx > 0) {
          const before = _strSlice.call(partialPending, 0, sIdx).replace(/\\n$/, '');
          if (before) {
            appendTo(stdoutBuf, before);
            appendTo(consoleBuf, before);
          }
          partialPending = _strSlice.call(partialPending, sIdx);
        }
        const eIdx = partialPending.indexOf(partialMarker, partialMarker.length);
        if (eIdx === -1) {
          // Wait for closing partial marker in next chunk (cap guard: 120 KB)
          if (partialPending.length > 130000) partialPending = '';
          break;
        }
        const jsonPayload = _strSlice.call(partialPending, partialMarker.length, eIdx);
        sendPriv({ type: 'trace_partial', id, runToken, json: jsonPayload });
        partialPending = _strSlice.call(partialPending, eIdx + partialMarker.length).replace(/^\\n/, '');
      }
    };
    const makeByteWriter = (dec, targetBuf) => (buf) => {
      const isStdout = targetBuf === stdoutBuf;
      const n = buf ? buf.length : 0;
      if (captureEnabled && (!targetBuf.truncated || !consoleBuf.truncated || (isStdout && partialMarker)) && n > 0) {
        const text = _tdDecode.call(dec, buf, _streamOpt);
        if (isStdout && partialMarker) {
          routeStdoutText(text);
        } else {
          appendTo(targetBuf, text);
          appendTo(consoleBuf, text);
        }
      }
      // Always report all bytes consumed so Emscripten never retries or raises OSError after truncation.
      return n;
    };
    py.setStdout({ write: makeByteWriter(stdoutDec, stdoutBuf) });
    py.setStderr({ write: makeByteWriter(stderrDec, stderrBuf) });
    let inventedInputCount = 0;
    if (strictInput) {
      const lines = stdin === undefined ? [] : String(stdin).replace(/\\r\\n/g, '\\n').split('\\n');
      let next = 0;
      py.setStdin({ stdin: () => (next < lines.length ? lines[next++] : undefined) });
    } else {
      const rawStdin = (stdin || '').trim();
      const inputs = rawStdin ? rawStdin.split('\\n') : [];
      let next = 0;
      py.setStdin({ stdin: () => {
        if (next < inputs.length) return inputs[next++];
        next++;
        inventedInputCount++;
        if (next > 2 && /'quit'|"quit"/.test(code)) return 'quit';
        if (/int\\s*\\(\\s*input|float\\s*\\(\\s*input|old|age|number|tall|many/i.test(code)) return '18';
        return 'blue';
      } });
    }
    let ns = null;
    let _pyBuiltins = null;
    let _origLen = null;
    let _pySys = null;
    let traceEnvelopeJson = null;
    let flushed = false;
    const flushAndStopCapture = () => {
      if (flushed) return;
      flushed = true;
      try {
        // Restore pristine builtins.len before flushing so CTX2 (builtins.len = lambda *a: 999) cannot hang TextIOWrapper.
        if (_pyBuiltins && _origLen && _pyBuiltins.len !== _origLen) _pyBuiltins.len = _origLen;
        if (_pySys) {
          _pySys.stdout.flush();
          _pySys.stderr.flush();
        }
      } catch (_) {}
      // Flush any trailing bytes held in the streaming UTF-8 decoders, then disable capture
      // so teacher validation expressions or matplotlib export cannot pollute learner output.
      try {
        const t = _tdDecode.call(stdoutDec);
        if (partialMarker) {
          if (t) routeStdoutText(t);
          if (partialPending) {
            appendTo(stdoutBuf, partialPending);
            appendTo(consoleBuf, partialPending);
            partialPending = '';
          }
        } else {
          appendTo(stdoutBuf, t);
          appendTo(consoleBuf, t);
        }
      } catch (_) {}
      try { const t = _tdDecode.call(stderrDec); appendTo(stderrBuf, t); appendTo(consoleBuf, t); } catch (_) {}
      captureEnabled = false;
    };
    try {
      await py.loadPackagesFromImports(code);
      const usesPlot = _regTest.call(/matplotlib|pygal/, code);
      if (usesPlot) await py.loadPackage('matplotlib');
      if (validation) await py.loadPackagesFromImports(validation);
      sendPriv({ type: 'started', id, runToken });
      _pyBuiltins = py.pyimport('builtins');
      _origLen = _pyBuiltins.len;
      _pySys = py.pyimport('sys');
      ns = py.globals.get('dict')();
      // H-04 (C13-03): Set __name__ = '__main__' so ordinary if __name__ == "__main__": programs
      // behave identically in plain Run and traced Run, matching standard CPython script semantics.
      py.runPython("__name__ = '__main__'", { globals: ns });
      if (usesPlot) await py.runPythonAsync("import matplotlib\\nmatplotlib.use('Agg')\\nimport matplotlib.pyplot as plt\\nplt.close('all')\\nplt.show = lambda *a, **k: None", { globals: ns });
      py.runPython('import os, sys\\nif "pygame" in sys.modules:\\n    sys.modules["pygame"]._event_calls = 0\\ntry:\\n    os.chdir(' + _jsonStringify(cwd || '/home/pyodide') + ')\\nexcept Exception:\\n    pass', { globals: ns });
      if (strictInput) {
        py.runPython('import sys\\ndef input(prompt=""):\\n    line = sys.stdin.readline()\\n    if line == "":\\n        raise EOFError("EOF when reading a line")\\n    return line.rstrip("\\\\r\\\\n")\\n', { globals: ns });
      }
      let execOk = true;
      let exitCode = 0;
      let execError = undefined;
      let termination = 'completed';
      // P2A-097: Neutralize importScripts after trusted package loading completes and before learner execution.
      lockDownExecutionRealms(['importScripts']);
      // P2A-093: Stash bridge modules in a private JS array (NOT in Python frame locals) before learner code runs.
      const _bridgePrefixes = ['js', 'pyodide_js', '_pyodide_core', 'pyodide.ffi'];
      const _isBridgeName = (m) => {
        for (let i = 0; i < _bridgePrefixes.length; i++) {
          const p = _bridgePrefixes[i];
          if (m === p || m.startsWith(p + '.')) return true;
        }
        return false;
      };
      const _jsStashedMods = [];
      let _pyodidePkgMod = null;
      let _pyodideFfiAttr = null;
      let _hadPyodideFfiAttr = false;
      try {
        const _sysMods = _pySys.modules;
        const _modKeysProxy = _pyBuiltins.list(_sysMods.keys());
        const _modKeys = _modKeysProxy.toJs ? _modKeysProxy.toJs() : [];
        if (_modKeysProxy && _modKeysProxy.destroy) _modKeysProxy.destroy();
        for (let i = 0; i < _modKeys.length; i++) {
          const k = String(_modKeys[i]);
          if (_isBridgeName(k)) {
            const v = _sysMods.pop(k, undefined);
            if (v !== undefined) _arrPush.call(_jsStashedMods, [k, v]);
          }
        }
        _pyodidePkgMod = _sysMods.get('pyodide', undefined);
        if (_pyodidePkgMod) {
          const _hasFfi = _pyBuiltins.hasattr(_pyodidePkgMod, 'ffi');
          if (_hasFfi) {
            _pyodideFfiAttr = _pyBuiltins.getattr(_pyodidePkgMod, 'ffi');
            _pyBuiltins.delattr(_pyodidePkgMod, 'ffi');
            _hadPyodideFfiAttr = true;
          }
        }
      } catch (_) {}
      _learnerJsAllocBytes = 0;
      _learnerExecActive = true;
      let outcomeProxy = null;
      try {
        outcomeProxy = _gamExecFn(code, ns);
      } finally {
        _learnerExecActive = false;
        try {
          const _sysMods = _pySys.modules;
          for (let i = 0; i < _jsStashedMods.length; i++) {
            const pair = _jsStashedMods[i];
            _sysMods.set(pair[0], pair[1]);
            if (pair[1] && typeof pair[1].destroy === 'function') pair[1].destroy();
          }
          if (_hadPyodideFfiAttr && _pyodidePkgMod) {
            _pyBuiltins.setattr(_pyodidePkgMod, 'ffi', _pyodideFfiAttr);
          }
          if (_pyodideFfiAttr && typeof _pyodideFfiAttr.destroy === 'function') _pyodideFfiAttr.destroy();
          if (_pyodidePkgMod && typeof _pyodidePkgMod.destroy === 'function') _pyodidePkgMod.destroy();
        } catch (_) {}
      }
      const outcome = outcomeProxy && outcomeProxy.toJs ? outcomeProxy.toJs() : outcomeProxy;
      if (outcomeProxy && outcomeProxy.destroy) outcomeProxy.destroy();
      if (Array.isArray(outcome)) {
        execOk = outcome[0] === true;
        exitCode = typeof outcome[1] === 'number' ? outcome[1] : null;
        execError = outcome[2] ? String(outcome[2]) : undefined;
        termination = typeof outcome[3] === 'string' ? outcome[3] : (execOk ? 'completed' : 'exit_nonzero');
      }
      flushAndStopCapture();
      // CX03-06: Extract out-of-band visual trace envelope from ns (never touches stdoutBuf/consoleBuf)
      if (partialMarker) {
        try {
          if (ns && typeof ns.pop === 'function') {
            const envVal = ns.pop('__gam_vex_envelope_json__', undefined);
            if (typeof envVal === 'string' && envVal.length > 0 && envVal.length <= 600000) {
              traceEnvelopeJson = envVal;
            }
            if (envVal && typeof envVal === 'object' && typeof envVal.destroy === 'function') envVal.destroy();
          }
        } catch (_) {}
      }
      let passed = null;
      // Only run teacher validation when execution succeeded (exit 0 / normal completion, P2A-046).
      if (execOk && validation) {
        try {
          // Restore clean builtins before evaluating validation so learner code cannot override bool/True/False.
          py.runPython('import builtins as _gam_b\\n__builtins__ = _gam_b\\n', { globals: ns });
          const r = py.runPython(validation, { globals: ns });
          passed = !!(r && typeof r === 'object' && r.toJs ? r.toJs() : r);
          if (r && typeof r === 'object' && r.destroy) r.destroy();
        } catch (ve) { passed = false; }
      }
      let image = null;
      if (execOk && usesPlot) {
        image = py.runPython("import io, base64\\nimport matplotlib.pyplot as plt\\n_gam_buf = io.BytesIO()\\nif plt.get_fignums():\\n    plt.savefig(_gam_buf, format='png', bbox_inches='tight')\\nbase64.b64encode(_gam_buf.getvalue()).decode() if _gam_buf.getvalue() else ''", { globals: ns }) || null;
      }
      // Host unconditionally recycles the sandbox on every result (P2A-033).
      sendPriv({
        type: 'result',
        id,
        runToken,
        ok: execOk,
        output: _arrJoin.call(stdoutBuf.chunks, ''),
        stderr: _arrJoin.call(stderrBuf.chunks, ''),
        consoleOutput: _arrJoin.call(consoleBuf.chunks, ''),
        error: execError,
        termination,
        exitCode,
        passed,
        image,
        inventedInputCount,
        traceEnvelopeJson,
        recycleWorker: true,
      });
    } catch (err) {
      flushAndStopCapture();
      sendPriv({
        type: 'result',
        id,
        runToken,
        ok: false,
        output: _arrJoin.call(stdoutBuf.chunks, ''),
        stderr: _arrJoin.call(stderrBuf.chunks, ''),
        consoleOutput: _arrJoin.call(consoleBuf.chunks, ''),
        error: friendlyError(err && err.message || err),
        termination: 'error',
        exitCode: null,
        passed: null,
        image: null,
        inventedInputCount,
        traceEnvelopeJson,
        recycleWorker: true,
      });
    } finally {
      try { if (_origLen && _origLen.destroy) _origLen.destroy(); } catch (_) {}
      try { if (_pyBuiltins && _pyBuiltins.destroy) _pyBuiltins.destroy(); } catch (_) {}
      try { if (_pySys && _pySys.destroy) _pySys.destroy(); } catch (_) {}
      try { if (ns) ns.destroy(); } catch (_) {}
    }
  }

  // One-time bootstrap handshake to receive the private MessagePort. Immediately detaches self.onmessage.
  self.onmessage = function (e) {
    const msg = e.data || {};
    if (msg.type !== 'init' || !e.ports || !e.ports[0] || typeof msg.sessionToken !== 'string') return;
    _port = e.ports[0];
    _sessionToken = msg.sessionToken;
    self.onmessage = null;
    _port.onmessage = function (ev) {
      const d = ev.data || {};
      if (d.type === 'run' && d.sessionToken === _sessionToken) {
        handleRun(d);
      }
    };
    if (bootState === 'ready') sendPriv({ type: 'ready' });
    else if (bootState === 'failed') sendPriv({ type: 'failed', error: bootErr });
  };
})();
`;

type ActiveRun = {
  id: number;
  runToken: string;
  state: 'starting' | 'running';
  timeoutMs: number;
  timer: ReturnType<typeof setTimeout> | null;
  resolve: (r: PythonRunResult) => void;
};

type QueuedRun = {
  id: number;
  code: string;
  opts: PythonRunOptions;
  resolve: (r: PythonRunResult) => void;
};

/**
 * The Python runtime lives in a SANDBOXED IFRAME (sandbox="allow-scripts", never allow-same-origin) whose document
 * carries a restrictive CSP and which starts the Pyodide worker. Because the frame has an opaque origin, learner code
 * cannot read the school app's cookies, IndexedDB (Firebase Auth), Cache Storage or call authenticated same-origin
 * APIs, and the CSP stops it contacting any host except the Pyodide CDN.
 *
 * Result Integrity (P2A-009):
 * - The iframe and worker communicate exclusively over a transferred private MessageChannel port stored inside a
 *   sealed worker IIFE closure; w.onmessage is intentionally unattached so learner js.postMessage() calls are dropped.
 * - Every sandbox session has an unguessable 128-bit sessionToken and every run has an unguessable 128-bit runToken.
 * - Runs are strictly serialized through a single-run FIFO queue (P2A-010): a timeout or cancellation on Run A
 *   destroys the sandbox for Run A ONLY and cleanly boots a fresh sandbox for queued Run B.
 */
let frame: HTMLIFrameElement | null = null;
let activeSessionToken: string | null = null;
let messageListener: ((e: MessageEvent) => void) | null = null;
let readyPromise: Promise<void> | null = null;
let readyListeners: ((ok: boolean) => void)[] = [];
let runSeq = 0;
let activeRun: ActiveRun | null = null;
let bootingRun: { id: number; resolve: (r: PythonRunResult) => void; cancelled: boolean } | null = null;
const runQueue: QueuedRun[] = [];
const partialTraceByRunId = new Map<number, string>();
const traceEnvelopeByRunId = new Map<number, string>();
let draining = false;

// P1: Single-slot clean standby sandbox state (never reused after learner execution; opt-in after explicit coding-route use).
let standbyFrame: HTMLIFrameElement | null = null;
let standbySessionToken: string | null = null;
let standbyMessageListener: ((e: MessageEvent) => void) | null = null;
let standbyReadyPromise: Promise<void> | null = null;
let standbyAbortBoot: (() => void) | null = null;
let standbyReady = false;
let standbyDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let standbyIdleTimer: ReturnType<typeof setTimeout> | null = null;
let standbyPrewarmEnabled = true;
let standbyLifecycleAttached = false;
const STANDBY_DEBOUNCE_MS = 250;
const STANDBY_IDLE_TTL_MS = 300_000;

/**
 * Controls whether single-slot clean standby pre-warming is enabled (P1).
 * Disabling tears down any idle standby immediately.
 */
export function setStandbyPrewarmEnabled(enabled: boolean): void {
  standbyPrewarmEnabled = enabled;
  if (!enabled) destroyStandbySandbox();
}

/**
 * Returns true when the current browser/device context is eligible for single-slot standby pre-warming:
 * - Explicitly enabled (`standbyPrewarmEnabled`).
 * - Real sandboxed browser context (`canRunPythonSafely()`).
 * - Visible tab (`document.visibilityState !== 'hidden'`).
 * - Not a low-memory device (`navigator.deviceMemory <= 2`) and not in Save-Data mode (`connection.saveData`).
 */
export function isStandbyPrewarmEligible(): boolean {
  if (!standbyPrewarmEnabled) return false;
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (!canRunPythonSafely()) return false;
  if (document.visibilityState === 'hidden') return false;
  const nav = typeof navigator !== 'undefined' ? (navigator as unknown as {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  }) : undefined;
  if (typeof nav?.deviceMemory === 'number' && nav.deviceMemory <= 2) return false;
  if (nav?.connection?.saveData === true) return false;
  return true;
}

function attachStandbyLifecycleListeners(): void {
  if (standbyLifecycleAttached || typeof window === 'undefined' || typeof document === 'undefined') return;
  standbyLifecycleAttached = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') destroyStandbySandbox();
  });
  window.addEventListener('pagehide', () => {
    destroyStandbySandbox();
  });
}

function destroyStandbySandbox(): void {
  if (standbyDebounceTimer) {
    clearTimeout(standbyDebounceTimer);
    standbyDebounceTimer = null;
  }
  if (standbyIdleTimer) {
    clearTimeout(standbyIdleTimer);
    standbyIdleTimer = null;
  }
  if (standbyMessageListener && typeof window !== 'undefined') {
    window.removeEventListener('message', standbyMessageListener);
  }
  standbyMessageListener = null;
  try { standbyFrame?.remove(); } catch {}
  standbyFrame = null;
  standbySessionToken = null;
  standbyReadyPromise = null;
  standbyReady = false;
  const abort = standbyAbortBoot;
  standbyAbortBoot = null;
  if (abort) abort();
}

function promoteStandbyToActive(): boolean {
  if (!standbyFrame || !standbySessionToken || !standbyReadyPromise) return false;
  if (standbyIdleTimer) {
    clearTimeout(standbyIdleTimer);
    standbyIdleTimer = null;
  }
  frame = standbyFrame;
  activeSessionToken = standbySessionToken;
  messageListener = standbyMessageListener;
  readyPromise = standbyReadyPromise;
  abortPendingBoot = standbyAbortBoot;
  const wasReady = standbyReady;
  standbyFrame = null;
  standbySessionToken = null;
  standbyMessageListener = null;
  standbyReadyPromise = null;
  standbyAbortBoot = null;
  standbyReady = false;
  if (wasReady) {
    emitStatus({ phase: 'ready', attempt: currentBootAttempt, runId: currentBootRunId, message: 'Python ready.' });
  }
  return true;
}

function scheduleStandbyPrewarm(): void {
  if (!isStandbyPrewarmEligible()) return;
  if (standbyFrame || frame || activeRun || bootingRun || runQueue.length > 0) return;
  if (standbyDebounceTimer) clearTimeout(standbyDebounceTimer);
  standbyDebounceTimer = setTimeout(() => {
    standbyDebounceTimer = null;
    if (!isStandbyPrewarmEligible()) return;
    if (standbyFrame || frame || activeRun || bootingRun || runQueue.length > 0) return;
    attachStandbyLifecycleListeners();
    startSandbox(DEFAULT_BOOT_HARD_MS, DEFAULT_BOOT_INACTIVITY_MS, true);
  }, STANDBY_DEBOUNCE_MS);
}

const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;

function generateToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(16)}_${Math.random().toString(16).slice(2)}_${Math.random().toString(16).slice(2)}`;
}

function buildSandboxDocument(sessionToken: string): string {
  // "<" is escaped so the embedded worker source can never close the inline script element early.
  const embedded = JSON.stringify(WORKER_SOURCE).replace(/</g, '\\u003c');
  const tokenJson = JSON.stringify(sessionToken);
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${PYTHON_SANDBOX_CSP}"></head><body><script>
(function () {
  var SESSION = ${tokenJson};
  var w = new Worker(URL.createObjectURL(new Blob([${embedded}], { type: 'application/javascript' })));
  var ch = new MessageChannel();
  // Privileged channel only: w.onmessage is deliberately NOT attached so learner js.postMessage() cannot forge results.
  ch.port1.onmessage = function (e) {
    var d = e.data;
    if (!d || typeof d !== 'object' || d.sessionToken !== SESSION) return;
    parent.postMessage(d, '*');
  };
  w.onerror = function (ev) {
    if (ev && ev.preventDefault) ev.preventDefault();
    parent.postMessage({ type: 'crashed', sessionToken: SESSION }, '*');
  };
  w.postMessage({ type: 'init', sessionToken: SESSION }, [ch.port2]);
  addEventListener('message', function (e) {
    if (e.source === parent && e.data && e.data.sessionToken === SESSION) {
      ch.port1.postMessage(e.data);
    }
  });
})();
</script></body></html>`;
}

/** True when this browser can run Python in a real sandbox. If not, Python is disabled rather than run unsafely. */
export function canRunPythonSafely(): boolean {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false;
  const probe = document.createElement('iframe');
  return 'sandbox' in probe && 'srcdoc' in probe && typeof Worker !== 'undefined';
}

/** Test hooks: the exact worker bootstrap text and the ability to discard the sandbox between tests. */
export const PYTHON_WORKER_SOURCE_FOR_TESTS = WORKER_SOURCE;
export function resetPythonSandbox() {
  failActiveAndQueued('Stopped.');
  destroySandbox();
  destroyStandbySandbox();
}

let abortPendingBoot: (() => void) | null = null;

function destroySandbox() {
  if (messageListener) window.removeEventListener('message', messageListener);
  messageListener = null;
  try { frame?.remove(); } catch {}
  frame = null;
  activeSessionToken = null;
  readyPromise = null;
  const abort = abortPendingBoot;
  abortPendingBoot = null;
  if (abort) abort();
}

const VALID_TERMINATIONS = new Set<PythonTerminationStatus>([
  'completed',
  'exit_zero',
  'exit_nonzero',
  'error',
  'timeout',
  'cancelled',
  'infra_error',
]);

/** Normalise anything the sandbox sends back: it is untrusted data, never trusted markup. */
function cleanResult(m: any): PythonRunResult {
  const limits = PYTHON_SANDBOX_LIMITS;
  const output = typeof m.output === 'string' ? m.output.slice(0, limits.maxOutputChars + 100) : '';
  const stderr = typeof m.stderr === 'string' && m.stderr.length > 0 ? m.stderr.slice(0, limits.maxOutputChars + 100) : undefined;
  const consoleOutput =
    typeof m.consoleOutput === 'string' ? m.consoleOutput.slice(0, limits.maxOutputChars + 100) : undefined;
  const error = typeof m.error === 'string' ? m.error.slice(0, limits.maxErrorChars) : undefined;
  const image =
    typeof m.image === 'string' && m.image.length <= limits.maxImageBase64Chars && BASE64_RE.test(m.image)
      ? m.image
      : null;
  const inventedInputCount =
    typeof m.inventedInputCount === 'number' && Number.isFinite(m.inventedInputCount) && m.inventedInputCount > 0
      ? Math.floor(m.inventedInputCount)
      : undefined;
  const termination: PythonTerminationStatus =
    typeof m.termination === 'string' && VALID_TERMINATIONS.has(m.termination as PythonTerminationStatus)
      ? (m.termination as PythonTerminationStatus)
      : m.ok === true
        ? 'completed'
        : 'error';
  const exitCode = typeof m.exitCode === 'number' && Number.isFinite(m.exitCode) ? Math.trunc(m.exitCode) : null;
  return {
    ok: m.ok === true,
    output,
    ...(stderr !== undefined ? { stderr } : {}),
    ...(consoleOutput !== undefined ? { consoleOutput } : {}),
    error,
    termination,
    exitCode,
    passed: typeof m.passed === 'boolean' ? m.passed : null,
    image,
    ...(inventedInputCount ? { inventedInputCount } : {}),
  };
}

function failActiveAndQueued(message: string, stoppedByUser = false) {
  if (bootingRun) {
    const curBoot = bootingRun;
    bootingRun = null;
    curBoot.cancelled = true;
    curBoot.resolve({
      ok: false,
      output: '',
      passed: null,
      image: null,
      timedOut: false,
      ...(stoppedByUser ? { stoppedByUser: true } : {}),
      error: message,
    });
  }
  if (activeRun) {
    const cur = activeRun;
    activeRun = null;
    if (cur.timer) clearTimeout(cur.timer);
    cur.resolve({
      ok: false,
      output: '',
      passed: null,
      image: null,
      timedOut: false,
      ...(stoppedByUser ? { stoppedByUser: true } : {}),
      error: message,
    });
  }
  while (runQueue.length > 0) {
    const q = runQueue.shift()!;
    q.resolve({
      ok: false,
      output: '',
      passed: null,
      image: null,
      timedOut: false,
      ...(stoppedByUser ? { stoppedByUser: true } : {}),
      error: message,
    });
  }
}

const DEFAULT_BOOT_HARD_MS = 120_000;
const DEFAULT_BOOT_INACTIVITY_MS = 45_000;

export type PythonStatusEvent = {
  phase: 'downloading' | 'initializing' | 'retrying' | 'ready' | 'failed';
  bytesLoaded?: number;
  attempt: number;
  /** Unique run identifier that triggered this status event (undefined for background preparePython warmup, P2A-065). */
  runId?: number;
  message: string;
};

let statusListeners: Array<(ev: PythonStatusEvent) => void> = [];
let currentBootAttempt = 1;
let currentBootRunId: number | undefined = undefined;

function emitStatus(ev: PythonStatusEvent) {
  statusListeners.forEach((fn) => {
    try { fn(ev); } catch {}
  });
}

/** Subscribe to loading/initialization progress updates (P2A-052). */
export function onPythonStatus(fn: (ev: PythonStatusEvent) => void) {
  statusListeners.push(fn);
  return () => { statusListeners = statusListeners.filter((f) => f !== fn); };
}

function startSandbox(
  bootHardMs = DEFAULT_BOOT_HARD_MS,
  bootInactivityMs = DEFAULT_BOOT_INACTIVITY_MS,
  asStandby = false,
) {
  const sessionToken = generateToken();
  const iframe = document.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-scripts'); // deliberately WITHOUT allow-same-origin
  iframe.setAttribute('referrerpolicy', 'no-referrer');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.setAttribute('tabindex', '-1');
  iframe.setAttribute('title', asStandby ? 'Python sandbox (standby)' : 'Python sandbox');
  iframe.style.cssText = 'position:absolute;width:0;height:0;border:0;visibility:hidden;pointer-events:none';
  iframe.srcdoc = buildSandboxDocument(sessionToken);

  if (!asStandby) {
    emitStatus({
      phase: 'downloading',
      bytesLoaded: 0,
      attempt: currentBootAttempt,
      runId: currentBootRunId,
      message: 'Loading Python runtime...',
    });
  }

  let localAbort: (() => void) | null = null;
  let localListener: ((e: MessageEvent) => void) | null = null;
  const bootPromise = new Promise<void>((resolve, reject) => {
    let settled = false;
    let inactivityTimer: ReturnType<typeof setTimeout> | null = null;
    const isActiveSlot = () => frame === iframe;
    const isStandbySlot = () => standbyFrame === iframe;
    const clearBootTimers = () => {
      clearTimeout(hardTimer);
      if (inactivityTimer) clearTimeout(inactivityTimer);
      inactivityTimer = null;
    };
    const failBoot = (errMsg: string) => {
      if (settled) return;
      settled = true;
      clearBootTimers();
      if (isActiveSlot()) {
        destroySandbox();
        emitStatus({ phase: 'failed', attempt: currentBootAttempt, runId: currentBootRunId, message: errMsg });
        readyListeners.forEach(f => f(false));
      } else if (isStandbySlot()) {
        destroyStandbySandbox();
      }
      reject(new Error(errMsg));
    };
    // P2A-052: Genuine progress-aware initialization policy.
    // Resets the bounded inactivity timer on real streaming fetch byte-progress heartbeats from inside
    // the sandbox worker, capped by a strict absolute hard deadline.
    const armInactivity = () => {
      if (settled) return;
      if (inactivityTimer) clearTimeout(inactivityTimer);
      inactivityTimer = setTimeout(() => {
        failBoot('Python runtime stalled while loading. Check your internet connection and try again.');
      }, Math.max(5_000, Math.min(bootInactivityMs, bootHardMs)));
    };
    const hardTimer = setTimeout(() => {
      failBoot('Python runtime took too long to load. Check your internet connection and try again.');
    }, Math.max(5_000, bootHardMs));
    armInactivity();
    localAbort = () => {
      if (settled) return;
      settled = true;
      clearBootTimers();
      reject(new Error('Python sandbox reset during boot.'));
    };

    const listener = (e: MessageEvent) => {
      // Only accept messages from OUR sandbox frame (active or standby) and matching sessionToken (P2A-009).
      const inActive = isActiveSlot();
      const inStandby = isStandbySlot();
      if ((!inActive && !inStandby) || e.source !== iframe.contentWindow) return;
      const m = e.data;
      if (!m || typeof m !== 'object' || typeof m.type !== 'string') return;
      if (m.sessionToken !== sessionToken) return;
      if (m.type === 'boot_progress') {
        armInactivity();
        if (inActive) {
          const bytes = typeof m.bytesLoaded === 'number' && Number.isFinite(m.bytesLoaded) ? m.bytesLoaded : undefined;
          const mb = bytes && bytes > 0 ? ` (${(bytes / (1024 * 1024)).toFixed(1)} MB)` : '';
          emitStatus({
            phase: m.stage === 'downloading' ? 'downloading' : 'initializing',
            bytesLoaded: bytes,
            attempt: currentBootAttempt,
            runId: currentBootRunId,
            message: m.stage === 'downloading' ? `Downloading Python runtime${mb}...` : 'Initializing Python environment...',
          });
        }
        return;
      }
      if (m.type === 'ready') {
        if (!settled) {
          settled = true;
          clearBootTimers();
          if (inStandby) {
            standbyReady = true;
            if (standbyIdleTimer) clearTimeout(standbyIdleTimer);
            standbyIdleTimer = setTimeout(() => destroyStandbySandbox(), STANDBY_IDLE_TTL_MS);
          } else if (inActive) {
            emitStatus({ phase: 'ready', attempt: currentBootAttempt, runId: currentBootRunId, message: 'Python ready.' });
            readyListeners.forEach(f => f(true));
          }
          resolve();
        }
        return;
      }
      if (m.type === 'failed') {
        failBoot(typeof m.error === 'string' ? m.error.slice(0, 300) : 'Python runtime failed to initialize.');
        return;
      }
      if (m.type === 'crashed') {
        if (inStandby) {
          destroyStandbySandbox();
          return;
        }
        // The worker died (for example it ran out of memory): resolve ONLY the active run, destroy sandbox, and continue queue.
        const cur = activeRun;
        activeRun = null;
        if (cur) {
          if (cur.timer) clearTimeout(cur.timer);
          cur.resolve({
            ok: false,
            output: '',
            passed: null,
            image: null,
            error: 'Your program stopped unexpectedly (it may have used too much memory).',
          });
        }
        if (!settled) failBoot('Python worker failed to load.');
        else destroySandbox();
        void drainQueue();
        return;
      }
      if (!inActive || !activeRun) return;
      if (m.id !== activeRun.id || m.runToken !== activeRun.runToken) return;
      if (m.type === 'started') {
        if (activeRun.state !== 'starting') return; // Enforce one-way lifecycle transition
        activeRun.state = 'running';
        if (activeRun.timer) clearTimeout(activeRun.timer);
        const runId = activeRun.id;
        activeRun.timer = setTimeout(() => stopActiveRunOnTimeout(runId, 'execution'), activeRun.timeoutMs);
        return;
      }
      if (m.type === 'trace_partial') {
        if (typeof m.json === 'string' && m.json.length <= 120_000) {
          partialTraceByRunId.set(activeRun.id, m.json);
        }
        return;
      }
      if (m.type === 'result') {
        const cur = activeRun;
        activeRun = null;
        if (cur.timer) clearTimeout(cur.timer);
        if (typeof m.traceEnvelopeJson === 'string' && m.traceEnvelopeJson.length <= 600_000) {
          traceEnvelopeByRunId.set(cur.id, m.traceEnvelopeJson);
        }
        // P2A-033 Architectural Fix: Unconditionally recycle the sandboxed iframe/worker after EVERY completed
        // run so NO Python builtins tampering (CTX2), cached pyodide_js escape (V22/V23), audit-hook bypass (V24),
        // or JS prototype mutation can EVER persist into a subsequent run.
        destroySandbox();
        cur.resolve(cleanResult(m));
        if (runQueue.length > 0) {
          void drainQueue();
        } else {
          // P1: Proactively warm a single clean standby sandbox in the background while the learner edits code.
          scheduleStandbyPrewarm();
        }
      }
    };
    localListener = listener;
    window.addEventListener('message', listener);
  });
  bootPromise.catch(() => {});
  if (asStandby) {
    standbyFrame = iframe;
    standbySessionToken = sessionToken;
    standbyMessageListener = localListener;
    standbyReadyPromise = bootPromise;
    standbyAbortBoot = localAbort;
    standbyReady = false;
  } else {
    frame = iframe;
    activeSessionToken = sessionToken;
    messageListener = localListener;
    readyPromise = bootPromise;
    abortPendingBoot = localAbort;
  }
  document.body.appendChild(iframe);
}

function stopActiveRunOnTimeout(id: number, phase: 'prestart' | 'execution') {
  if (!activeRun || activeRun.id !== id) return;
  const cur = activeRun;
  activeRun = null;
  if (cur.timer) clearTimeout(cur.timer);
  // Destroy the sandbox for THIS timed-out run ONLY; queued runs will boot a fresh sandbox in drainQueue() (P2A-010).
  destroySandbox();
  cur.resolve({
    ok: false,
    output: '',
    passed: null,
    image: null,
    timedOut: true,
    termination: 'timeout',
    exitCode: null,
    error:
      phase === 'prestart'
        ? 'Python took too long to load packages and was stopped. Please try again.'
        : 'Your program ran for too long and was stopped. Is there a loop that never ends?',
  });
  void drainQueue();
}

async function drainQueue(): Promise<void> {
  if (draining || activeRun || runQueue.length === 0) return;
  draining = true;
  try {
    while (!activeRun && runQueue.length > 0) {
      const next = runQueue.shift()!;
      const curBoot = { id: next.id, resolve: next.resolve, cancelled: false };
      bootingRun = curBoot;
      // P2A-052: Allow at most ONE controlled automatic retry for eligible transient boot failures
      // (never retries if cancelled by user or disabled by browser capability check).
      let bootErr: unknown = null;
      let bootSucceeded = false;
      currentBootRunId = next.id;
      for (let attempt = 1; attempt <= 2; attempt++) {
        currentBootAttempt = attempt;
        try {
          if (attempt === 2) {
            emitStatus({
              phase: 'retrying',
              attempt: 2,
              runId: next.id,
              message: 'Retrying Python startup (using cached assets)...',
            });
            destroySandbox();
          }
          await preparePython({ bootTimeoutMs: next.opts.bootTimeoutMs, bootInactivityMs: next.opts.bootInactivityMs });
          bootSucceeded = true;
          break;
        } catch (e) {
          bootErr = e;
          if (curBoot.cancelled) break;
          if (e instanceof Error && /disabled/i.test(e.message)) break;
        }
      }
      currentBootAttempt = 1;
      currentBootRunId = undefined;
      if (bootingRun === curBoot) bootingRun = null;
      if (curBoot.cancelled) continue;
      if (!bootSucceeded) {
        const msg = bootErr instanceof Error && /disabled/i.test(bootErr.message)
          ? bootErr.message
          : 'Python could not start. Check your internet connection and reload the page.';
        next.resolve({ ok: false, output: '', passed: null, image: null, termination: 'infra_error', exitCode: null, error: msg });
        continue;
      }
      if (!frame || !frame.contentWindow || !activeSessionToken) {
        next.resolve({
          ok: false,
          output: '',
          passed: null,
          image: null,
          error: 'Python sandbox was unavailable. Please try again.',
        });
        continue;
      }
      const runToken = generateToken();
      const preStartMs = next.opts.preStartTimeoutMs ?? 25000;
      const runId = next.id;
      const preStartTimer = setTimeout(() => stopActiveRunOnTimeout(runId, 'prestart'), preStartMs);
      activeRun = {
        id: runId,
        runToken,
        state: 'starting',
        timeoutMs: next.opts.timeoutMs ?? 8000,
        timer: preStartTimer,
        resolve: next.resolve,
      };
      frame.contentWindow.postMessage(
        {
          type: 'run',
          id: runId,
          runToken,
          sessionToken: activeSessionToken,
          code: next.code,
          stdin: next.opts.strictInput ? next.opts.stdin : (next.opts.stdin ?? ''),
          strictInput: Boolean(next.opts.strictInput),
          validation: next.opts.validation,
          cwd: next.opts.cwd,
          ...(next.opts._tracePartialSentinel ? { tracePartialSentinel: next.opts._tracePartialSentinel } : {}),
        },
        '*',
      );
      // Wait for activeRun to settle via message/timeout/stop before looping to next queued job.
      break;
    }
  } finally {
    draining = false;
  }
}

/** Start loading Python in the background. Resolves when ready; rejects if it cannot load. */
export function preparePython(opts?: { bootTimeoutMs?: number; bootInactivityMs?: number }): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Python needs a browser'));
  if (!canRunPythonSafely()) {
    return Promise.reject(new Error('Python is disabled on this browser because it cannot be run safely.'));
  }
  if (!frame || !readyPromise) {
    if (!promoteStandbyToActive()) {
      startSandbox(opts?.bootTimeoutMs, opts?.bootInactivityMs, false);
    }
  }
  return readyPromise!;
}

/** Called with true/false each time a (re)started Python finishes loading. */
export function onPythonReady(fn: (ok: boolean) => void) {
  readyListeners.push(fn);
  return () => { readyListeners = readyListeners.filter(f => f !== fn); };
}

export async function runPython(code: string, opts: PythonRunOptions = {}): Promise<PythonRunResult> {
  if (opts.captureTrace) {
    const session = createPythonTraceSession(code, opts.stdin ?? '');
    const wrapped = buildPythonTraceWrappedCode(code, {
      sentinel: session.sentinel,
      partialSentinel: session.partialSentinel,
      executionSessionId: session.executionSessionId,
      sourceRevisionHash: session.sourceRevisionHash,
      inputRevisionHash: session.inputRevisionHash,
      maxSteps: opts.maxTraceSteps,
    });
    let innerRunId: number | undefined;
    const innerRes = await runPython(wrapped, {
      ...opts,
      captureTrace: false,
      _tracePartialSentinel: session.partialSentinel,
      onRunId: (id) => {
        innerRunId = id;
        if (typeof opts.onRunId === 'function') opts.onRunId(id);
      },
    });
    const partialTraceJson = innerRunId !== undefined ? (partialTraceByRunId.get(innerRunId) ?? null) : null;
    if (innerRunId !== undefined) partialTraceByRunId.delete(innerRunId);
    const traceEnvelopeJson = innerRunId !== undefined ? (traceEnvelopeByRunId.get(innerRunId) ?? null) : null;
    if (innerRunId !== undefined) traceEnvelopeByRunId.delete(innerRunId);
    const extracted = extractPythonVisualTrace(innerRes.output, session.sentinel, {
      ok: innerRes.ok,
      error: innerRes.error,
      timedOut: innerRes.timedOut,
      stoppedByUser: innerRes.stoppedByUser,
      traceEnvelopeJson,
      partialTraceJson,
      partialSentinel: session.partialSentinel,
      source: code,
      stdin: opts.stdin,
      executionSessionId: session.executionSessionId,
      sourceRevisionHash: session.sourceRevisionHash,
      inputRevisionHash: session.inputRevisionHash,
    });
    const cleanConsoleOutput =
      typeof innerRes.consoleOutput === 'string'
        ? stripPythonTraceSentinels(innerRes.consoleOutput, session.sentinel, session.partialSentinel)
        : innerRes.consoleOutput;
    return {
      ...innerRes,
      ok: extracted.ok,
      passed: extracted.ok ? innerRes.passed : null,
      ...(extracted.error ? { error: extracted.error } : {}),
      output: extracted.cleanOutput,
      ...(cleanConsoleOutput !== undefined ? { consoleOutput: cleanConsoleOutput } : {}),
      visualTrace: extracted.visualTrace,
    };
  }

  const limits = PYTHON_SANDBOX_LIMITS;
  if (
    typeof code !== 'string' || code.length > limits.maxCodeChars ||
    (opts.stdin !== undefined && String(opts.stdin).length > limits.maxStdinChars) ||
    (opts.validation !== undefined && String(opts.validation).length > limits.maxValidationChars)
  ) {
    return { ok: false, output: '', passed: null, image: null, error: 'Your program is too long to run here. Please shorten it.' };
  }
  if (typeof window === 'undefined' || !canRunPythonSafely()) {
    return {
      ok: false,
      output: '',
      passed: null,
      image: null,
      error: 'Python is disabled on this browser because it cannot be run safely.',
    };
  }
  if (runQueue.length >= 20) {
    return {
      ok: false,
      output: '',
      passed: null,
      image: null,
      error: 'Too many Python runs are already queued. Please wait for the current run to finish or click Stop.',
    };
  }
  const id = ++runSeq;
  if (typeof opts.onRunId === 'function') {
    try { opts.onRunId(id); } catch {}
  }
  return new Promise<PythonRunResult>((resolve) => {
    runQueue.push({ id, code, opts, resolve });
    void drainQueue();
  });
}

/**
 * Explicitly stops the currently executing Python run (and clears queued runs unless a specific runId is given)
 * by terminating and recycling the sandboxed iframe/worker. Safe to call when idle (no-op).
 */
export function stopPython(runId?: number): void {
  if (typeof runId === 'number') {
    const qIdx = runQueue.findIndex((q) => q.id === runId);
    if (qIdx >= 0) {
      const [q] = runQueue.splice(qIdx, 1);
      q.resolve({
        ok: false,
        output: '',
        passed: null,
        image: null,
        timedOut: false,
        stoppedByUser: true,
        error: 'Program stopped by user.',
      });
      return;
    }
    if (bootingRun && bootingRun.id === runId) {
      const curBoot = bootingRun;
      bootingRun = null;
      curBoot.cancelled = true;
      destroySandbox();
      curBoot.resolve({
        ok: false,
        output: '',
        passed: null,
        image: null,
        timedOut: false,
        stoppedByUser: true,
        error: 'Program stopped by user.',
      });
      void drainQueue();
      return;
    }
    if (activeRun && activeRun.id === runId) {
      const cur = activeRun;
      activeRun = null;
      if (cur.timer) clearTimeout(cur.timer);
      destroySandbox();
      cur.resolve({
        ok: false,
        output: '',
        passed: null,
        image: null,
        timedOut: false,
        stoppedByUser: true,
        error: 'Program stopped by user.',
      });
      void drainQueue();
    }
    return;
  }
  if (!activeRun && !bootingRun && runQueue.length === 0) {
    destroyStandbySandbox();
    return;
  }
  failActiveAndQueued('Program stopped by user.', true);
  destroySandbox();
  destroyStandbySandbox();
}

export type OutputMatchPolicy =
  | 'line'
  | 'exact'
  | 'token'
  | { mode: 'numeric'; tolerance?: number };

/**
 * Backward-compatible output comparison with explicit policies (P2A-051):
 * - `'line'` (default): compares line-by-line after normalizing `\r\n`, stripping trailing spaces per line,
 *   trimming outer blank lines, and normalizing horizontal spacing (`[ \t]+` -> `' '`) WITHIN each line only.
 *   Preserves line boundaries so `"1 2 3"` NEVER matches `"1\n2\n3"`.
 * - `'exact'`: exact string equality after `\r\n` -> `\n` normalization only.
 * - `'token'`: whitespace-delimited token sequence equality (for exercises where layout is irrelevant).
 * - `{ mode: 'numeric', tolerance }`: compares numeric values line-by-line within `tolerance` (default 1e-6).
 */
export function outputMatches(
  actual: string,
  expected: string,
  policy: OutputMatchPolicy = 'line',
): boolean {
  const normCr = (s: string) => s.replace(/\r\n/g, '\n').replace(/\r/g, '');
  if (policy === 'exact') {
    return normCr(actual) === normCr(expected);
  }
  if (policy === 'token') {
    const aTok = normCr(actual).trim().split(/\s+/).filter(Boolean);
    const eTok = normCr(expected).trim().split(/\s+/).filter(Boolean);
    return aTok.length === eTok.length && aTok.every((t, i) => t === eTok[i]);
  }
  const toLines = (s: string) => {
    const raw = normCr(s).split('\n').map((l) => l.trimEnd());
    let start = 0;
    let end = raw.length;
    while (start < end && raw[start].trim() === '') start++;
    while (end > start && raw[end - 1].trim() === '') end--;
    return raw.slice(start, end);
  };
  const aLines = toLines(actual);
  const eLines = toLines(expected);
  if (aLines.length !== eLines.length) return false;
  if (typeof policy === 'object' && policy.mode === 'numeric') {
    const tol = typeof policy.tolerance === 'number' && Number.isFinite(policy.tolerance) && policy.tolerance >= 0
      ? policy.tolerance
      : 1e-6;
    return aLines.every((al, i) => {
      const aNums = al.trim().split(/\s+/).filter(Boolean);
      const eNums = eLines[i].trim().split(/\s+/).filter(Boolean);
      if (aNums.length !== eNums.length) return false;
      return aNums.every((tok, j) => {
        const av = Number(tok);
        const ev = Number(eNums[j]);
        if (Number.isFinite(av) && Number.isFinite(ev)) {
          return Math.abs(av - ev) <= tol;
        }
        return tok === eNums[j];
      });
    });
  }
  // Default 'line' policy: compare each line individually, forgiving only horizontal multi-space differences within a line.
  return aLines.every((al, i) => al.replace(/[ \t]+/g, ' ').trim() === eLines[i].replace(/[ \t]+/g, ' ').trim());
}
