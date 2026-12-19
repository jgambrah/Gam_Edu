
export interface Mission {
  id: number;
  section: string;
  title: string;
  category: string;
  theory: string; // Markdown supported
  task: string;
  expectedOutput: string;
  hint: string;
  availableBlocks: string[];
  /** Pieces the answer must use, so printing the answer directly does not count (e.g. ['while']). */
  mustUse?: string[];
  /** Folder the program starts in (for os.getcwd()). */
  cwd?: string;
}

export const CURRICULUM: Mission[] = [
  // --- MISSION 1: INTRODUCTION ---
  {
    id: 0,
    section: "Mission 1: Introduction",
    title: "Variables & Literals",
    category: "Basics",
    theory: "### Variables\nA variable is a named storage for data. In Python, we assign values using `=`.\n\n`score = 100`",
    task: "Assign 'SuperBot' to a variable named 'hero' and print it.",
    expectedOutput: "SuperBot",
    hint: "Connect the variable name, equals sign, and value.",
    availableBlocks: [
      "hero", "villain", "score", "=", "==", 
      "'SuperBot'", "'MegaTron'", "100", "0", 
      "print(", "input(", ")", "# Comment"
    ]
  },
  {
    id: 1,
    section: "Mission 1: Introduction",
    title: "Input and Output",
    category: "Basics",
    theory: "### Input & Output\n`print()` shows data to the user.\n`input()` gets data from the user.",
    task: "Print the exact phrase 'Hello Python'.",
    expectedOutput: "Hello Python",
    hint: "Use print with the string literal.",
    availableBlocks: [
      "print(", "printf(", "echo", 
      "'Hello Python'", "'Hello World'", "'User'", 
      ")", ";", "input(", "name ="
    ]
  },
  {
    id: 2,
    section: "Mission 1: Introduction",
    title: "Type Conversion",
    category: "Data Types",
    theory: "### Types\nPython has types like Integer (`int`), Float (`float`), and String (`str`).\nYou can convert strings to numbers: `int('5')`.",
    task: "Convert the string '10' to an integer, add 5 to it, and print the result.",
    expectedOutput: "15",
    hint: "Wrap the string in int(), then add 5.",
    mustUse: ["int("],
    availableBlocks: [
      "print(", "int(", "str(", "float(", 
      "'10'", "10", "'5'", "5", 
      "+", "-", "*", ")", "="
    ]
  },
  {
    id: 3,
    section: "Mission 1: Introduction",
    title: "Operations",
    category: "Math",
    theory: "### Math\nStandard operators:\n`+` (Add)\n`-` (Subtract)\n`*` (Multiply)\n`/` (Divide)\n`%` (Modulus/Remainder)",
    task: "Calculate 10 multiplied by 5 and print the result.",
    expectedOutput: "50",
    hint: "Use the asterisk * for multiplication.",
    mustUse: ["*"],
    availableBlocks: [
      "print(", "x", "y", "result =", 
      "10", "5", "2", "50", 
      "+", "-", "*", "/", "%", "**", 
      ")", "="
    ]
  },
  {
    id: 4,
    section: "Mission 1: Introduction",
    title: "Mission 1 Quiz",
    category: "Quiz",
    theory: "### Quiz Time!\nCombine what you learned. Create a variable `age`, set it to `12`, and print `age + 1`.",
    task: "Create variable age = 12, then print age + 1.",
    expectedOutput: "13",
    hint: "Two lines of code needed.",
    mustUse: ["age", "+"],
    availableBlocks: [
      "age", "year", "num", "=", 
      "12", "1", "13", "'12'", 
      "print(", "input(", ")", 
      "+", "-", "*"
    ]
  },

  // --- MISSION 2: DECISION MAKING & LOOPS ---
  {
    id: 5,
    section: "Mission 2: Decision Making",
    title: "Boolean Expressions",
    category: "Logic",
    theory: "### Booleans\nValues are either `True` or `False`. Comparison operators: `==`, `!=`, `>`, `<`.",
    task: "Print True if 5 is less than 10.",
    expectedOutput: "True",
    hint: "Use the < operator.",
    mustUse: ["<"],
    availableBlocks: [
      "print(", "if", "True", "False", 
      "5", "10", "0", 
      "<", ">", "==", "!=", "<=", ">=", 
      ")", "and", "or"
    ]
  },
  {
    id: 6,
    section: "Mission 2: Decision Making",
    title: "If Else Statement",
    category: "Logic",
    theory: "### If/Else\nMake decisions based on conditions.\n\n```python\nif x > 5:\n  print('Big')\nelse:\n  print('Small')\n```",
    task: "Write an if/else decision: if 10 > 5 print 'Bigger', else print 'Smaller'.",
    expectedOutput: "Bigger",
    hint: "Use if 10 > 5: (Enter, Tab) print('Bigger'), then else: (Enter, Tab) print('Smaller').",
    mustUse: ["if", "else"],
    availableBlocks: [
      "if", "else:", "elif", 
      "10", "5", "0", 
      ">", "<", "==", ":", 
      "print(", "'Bigger'", "'Smaller'", ")"
    ]
  },
  {
    id: 7,
    section: "Mission 2: Decision Making",
    title: "While Loops",
    category: "Loops",
    theory: "### While Loops\nRepeats code while a condition is true.\n\n`while x < 5:`",
    task: "Set x = 1. While x < 3, print x, then increment x by 1.",
    expectedOutput: "1\n2",
    hint: "Initialize, Condition, Action, Update.",
    mustUse: ["while"],
    availableBlocks: [
      "x = 1", "x = 0", "i = 0", 
      "while", "for", "if", 
      "x", "<", ">", "3", "5", ":", 
      "print(x)", "print(i)", 
      "x = x + 1", "x += 1", "break"
    ]
  },
  {
    id: 8,
    section: "Mission 2: Decision Making",
    title: "For Loops",
    category: "Loops",
    theory: "### For Loops\nIterates over a sequence. `range(3)` creates [0, 1, 2].",
    task: "Use a for loop with range(3) to print numbers 0, 1, 2.",
    expectedOutput: "0\n1\n2",
    hint: "for i in range(...)",
    mustUse: ["for"],
    availableBlocks: [
      "for", "while", "if", 
      "i", "x", "num", 
      "in", "of", "range(3)", "range(5)", "range(1, 4)", 
      ":", "print(i)", "print(x)"
    ]
  },
  {
    id: 9,
    section: "Mission 2: Decision Making",
    title: "Break and Continue",
    category: "Loops",
    theory: "### Control\n`break`: Stops the loop.\n`continue`: Skips to next iteration.",
    task: "Loop range(5). If i == 3, break. Else print i.",
    expectedOutput: "0\n1\n2",
    hint: "Combine loop with if/break.",
    mustUse: ["break"],
    availableBlocks: [
      "for", "i", "in", "range(5)", ":", 
      "if", "i", "==", "3", "5", ":", 
      "break", "continue", "pass", 
      "print(i)", "else:"
    ]
  },
  {
    id: 10,
    section: "Mission 2: Decision Making",
    title: "Pass",
    category: "Logic",
    theory: "### Pass\n`pass` does nothing. It is a placeholder for empty code blocks.",
    task: "If 5 > 2, pass. Else print 'No'. (Output should be empty/nothing).",
    expectedOutput: "",
    hint: "Just use pass in the if block.",
    mustUse: ["if", "pass"],
    availableBlocks: [
      "if", "5", ">", "2", ":", 
      "pass", "break", "continue", 
      "else:", "print('No')", "print('Yes')"
    ]
  },
  {
    id: 11,
    section: "Mission 2: Decision Making",
    title: "Control Flow Example",
    category: "Logic",
    theory: "### Putting it together\nCombining If, Elif, and Else.",
    task: "Set score = 80. If score > 90 print 'A', elif score > 70 print 'B'.",
    expectedOutput: "B",
    hint: "Use elif for the second condition.",
    mustUse: ["elif"],
    availableBlocks: [
      "score = 80", "score = 50", 
      "if", "elif", "else:", 
      "score", ">", "<", "90", "70", "50", ":", 
      "print('A')", "print('B')", "print('C')"
    ]
  },
  {
    id: 12,
    section: "Mission 2: Decision Making",
    title: "Mission 2 Quiz",
    category: "Quiz",
    theory: "### Quiz\nTest your knowledge of loops and conditions.",
    task: "Print 'Go' 2 times using a for loop and range(2).",
    expectedOutput: "Go\nGo",
    hint: "for loop with range(2)",
    mustUse: ["for"],
    availableBlocks: [
      "for", "while", "x", "in", 
      "range(2)", "range(5)", ":", 
      "print('Go')", "print('Stop')", "if x > 1:"
    ]
  },

  // --- MISSION 3: FUNCTIONS ---
  {
    id: 13,
    section: "Mission 3: Functions",
    title: "Local Variables in Functions",
    category: "Functions",
    theory: "### Local Variables\nVariables created inside a function live inside that function's local scope.",
    task: "Define a function that sets local variable x = 5 and prints x. Call it.",
    expectedOutput: "5",
    hint: "Define, indent content, then call.",
    mustUse: ["def"],
    availableBlocks: [
      "def", "my_func():", "main():", 
      "x = 5", "global x", 
      "print(x)", "return x", 
      "my_func()", "call my_func"
    ]
  },
  {
    id: 14,
    section: "Mission 3: Functions",
    title: "Function Arguments",
    category: "Functions",
    theory: "### Arguments\nYou can pass data into functions. `def add(a, b):`",
    task: "Define function `greet(name)` that prints 'Hello ' + name. Call `greet('Sam')`.",
    expectedOutput: "Hello Sam",
    hint: "Use the parameter inside the print.",
    mustUse: ["def"],
    availableBlocks: [
      "def", "greet(name):", "hello():", 
      "print(", "'Hello '", "+", "name", ")", 
      "greet('Sam')", "greet()", "return name"
    ]
  },
  {
    id: 15,
    section: "Mission 3: Functions",
    title: "Anonymous Function",
    category: "Functions",
    theory: "### Lambda\nA short, one-line function. `lambda x: x + 1`",
    task: "Create a lambda `add = lambda x: x + 5`. Print `add(10)`.",
    expectedOutput: "15",
    hint: "Assign lambda to a variable then call it.",
    mustUse: ["lambda"],
    availableBlocks: [
      "add =", "func =", 
      "lambda x:", "def x:", 
      "x + 5", "return x + 5", 
      "print(", "add(10)", "add(5)", ")"
    ]
  },
  {
    id: 16,
    section: "Mission 3: Functions",
    title: "Defining & Calling a Helper Function",
    category: "Functions",
    theory: "### Helper Functions\nDefine a reusable function with `def`, then call it by name.",
    task: "Define a function `rec()` that prints 'A', then call `rec()`.",
    expectedOutput: "A",
    hint: "Define `def rec():`, indent `print('A')`, then call `rec()` on a new unindented line.",
    mustUse: ["def"],
    availableBlocks: [
      "def", "rec():", 
      "print('A')", "return", 
      "rec()", "if True:"
    ]
  },
  {
    id: 17,
    section: "Mission 3: Functions",
    title: "Mission 3 Quiz",
    category: "Quiz",
    theory: "### Quiz\nCombine functions and arguments.",
    task: "Define `square(n)` that prints `n * n`. Call `square(4)`.",
    expectedOutput: "16",
    hint: "Math inside the function.",
    mustUse: ["def"],
    availableBlocks: [
      "def", "square(n):", "double(n):", 
      "print(", "n * n", "n + n", ")", 
      "square(4)", "square(2)", "return"
    ]
  },

  // --- MISSION 4: COLLECTIONS ---
  {
    id: 18,
    section: "Mission 4: Collection Data Type",
    title: "Lists",
    category: "Collections",
    theory: "### Lists\nOrdered collection. `[1, 2, 3]`",
    task: "Create a list `nums = [1, 2]`. Print `nums[0]`.",
    expectedOutput: "1",
    hint: "Index 0 is the first item.",
    mustUse: ["nums ="],
    availableBlocks: [
      "nums =", "list =", 
      "[1, 2]", "(1, 2)", "{1, 2}", 
      "print(", "nums[0]", "nums[1]", "nums(0)", ")"
    ]
  },
  {
    id: 19,
    section: "Mission 4: Collection Data Type",
    title: "Tuples",
    category: "Collections",
    theory: "### Tuples\nLike lists but unchangeable (immutable). Uses `()`.",
    task: "Create `tup = (10, 20)`. Print `tup[1]`.",
    expectedOutput: "20",
    hint: "Use parentheses.",
    mustUse: ["tup ="],
    availableBlocks: [
      "tup =", "list =", 
      "(10, 20)", "[10, 20]", 
      "print(", "tup[1]", "tup[0]", ")"
    ]
  },
  {
    id: 20,
    section: "Mission 4: Collection Data Type",
    title: "String Indexing",
    category: "Collections",
    theory: "### String Indexing\nStrings are ordered sequences of characters. Index `0` accesses the first character.",
    task: "Print the first letter of 'Python' using index 0.",
    expectedOutput: "P",
    hint: "Assign 'Python' to a variable and print index [0], or index 'Python'[0] directly.",
    mustUse: ["[0]"],
    availableBlocks: [
      "text =", "'Python'", 
      "print(", "text[0]", "text[1]", "text[-1]", ")"
    ]
  },
  {
    id: 21,
    section: "Mission 4: Collection Data Type",
    title: "Sets",
    category: "Collections",
    theory: "### Sets\nUnordered, unique items. `{1, 2}`.",
    task: "Create a set `s = {1, 1, 2}`. Print `s`. (Note duplicates are removed).",
    expectedOutput: "{1, 2}",
    hint: "Use curly braces.",
    mustUse: ["s ="],
    availableBlocks: [
      "s =", "list =", 
      "{1, 1, 2}", "[1, 1, 2]", "(1, 1, 2)", 
      "print(", "s", ")"
    ]
  },
  {
    id: 22,
    section: "Mission 4: Collection Data Type",
    title: "Dictionaries",
    category: "Collections",
    theory: "### Dictionaries\nKey-Value pairs. `{'key': 'value'}`.",
    task: "Create `d = {'a': 1}`. Print `d['a']`.",
    expectedOutput: "1",
    hint: "Access by key.",
    mustUse: ["d ="],
    availableBlocks: [
      "d =", "map =", 
      "{'a': 1}", "['a': 1]", 
      "print(", "d['a']", "d[0]", ")"
    ]
  },
  {
    id: 23,
    section: "Mission 4: Collection Data Type",
    title: "Mission 4 Quiz",
    category: "Quiz",
    theory: "### Quiz\nTest your collection knowledge.",
    task: "Create a list `x = [5, 6]`. Change index 0 to 9. Print x.",
    expectedOutput: "[9, 6]",
    hint: "Assign to the index.",
    mustUse: ["x[0] = 9"],
    availableBlocks: [
      "x =", "[5, 6]", "(5, 6)", 
      "x[0] = 9", "x(0) = 9", 
      "print(x)", "x.append(9)"
    ]
  },

  // --- MISSION 5: MODULES ---
  {
    id: 24,
    section: "Mission 5: Modules and Files",
    title: "Modules",
    category: "Modules",
    theory: "### Modules\nLibraries of code. `import math`.",
    task: "Import math and print `math.sqrt(16)`.",
    expectedOutput: "4.0",
    hint: "Use import first.",
    mustUse: ["import math"],
    availableBlocks: [
      "import math", "include math", 
      "print(", "math.sqrt(16)", "math.pow(4)", ")"
    ]
  },
  {
    id: 25,
    section: "Mission 5: Modules and Files",
    title: "Writing to a File",
    category: "IO",
    theory: "### Files\nUse `open('test.txt', 'w')` to open a file for writing, call `write(...)`, then `close()`.",
    task: "Open 'test.txt' for writing, write 'Hi', close the file, and print 'Writing to file...'.",
    expectedOutput: "Writing to file...",
    hint: "Open with `f = open('test.txt', 'w')`, write `'Hi'`, close `f`, then print 'Writing to file...'.",
    mustUse: ["open("],
    availableBlocks: [
      "f = open('test.txt', 'w')", "f.write('Hi')", "f.close()",
      "print('Writing to file...')", "f.read()"
    ]
  },
  {
    id: 26,
    section: "Mission 5: Modules and Files",
    title: "Directory",
    category: "IO",
    theory: "### OS Module\nUse `os` to interact with directories.",
    task: "Import os, then print the current folder with `print(os.getcwd())`. Your program starts in /home.",
    expectedOutput: "/home",
    hint: "os.getcwd() gives the current folder; wrap it in print( ).",
    cwd: "/home",
    mustUse: ["os.getcwd()"],
    availableBlocks: [
      "import os", "import sys", 
      "print(", "os.getcwd()", "os.listdir()", ")"
    ]
  },
  {
    id: 27,
    section: "Mission 5: Modules and Files",
    title: "Mission 5 Quiz: Random Module",
    category: "Quiz",
    theory: "### Quiz\nImport a standard library module and call one of its functions.",
    task: "Import random, call `random.randint(1,10)`, and print 'Random Number'.",
    expectedOutput: "Random Number",
    hint: "Import random, call random.randint(1,10), then print 'Random Number'.",
    mustUse: ["import random", "randint("],
    availableBlocks: [
      "import random", "import math", 
      "print('Random Number')", "random.randint(1,10)"
    ]
  },

  // --- MISSION 6: EXCEPTION HANDLING ---
  {
    id: 28,
    section: "Mission 6: Exception Handling",
    title: "Exceptions",
    category: "Errors",
    theory: "### Errors\nWhen code fails, it raises an Exception. e.g., Dividing by zero.",
    task: "Inside try:, run 1 / 0. In except:, print 'Error'.",
    expectedOutput: "Error",
    hint: "Simulate the output.",
    mustUse: ["try:", "1 / 0"],
    availableBlocks: [
      "print('Error')", "print('Success')", 
      "1 / 0", "raise Exception", "try:", "except:"
    ]
  },
  {
    id: 29,
    section: "Mission 6: Exception Handling",
    title: "Exception Handling",
    category: "Errors",
    theory: "### Try / Except\nCatch errors gracefully.",
    task: "Try to divide 1/0. Except: print 'Cannot divide'.",
    expectedOutput: "Cannot divide",
    hint: "Use try/except blocks.",
    mustUse: ["try:", "except:"],
    availableBlocks: [
      "try:", "if:", 
      "x = 1 / 0", "x = 1 + 1", 
      "except:", "else:", 
      "print('Cannot divide')", "print(x)"
    ]
  },
  {
    id: 30,
    section: "Mission 6: Exception Handling",
    title: "Raising Built-in Exceptions",
    category: "Errors",
    theory: "### Raising Errors\nYou can trigger your own errors using `raise`.",
    task: "Inside try:, raise ValueError. In except ValueError:, print 'ValueError Raised'.",
    expectedOutput: "ValueError Raised",
    hint: "try: then (Enter, Tab) raise ValueError, then except ValueError: then (Enter, Tab) the print.",
    mustUse: ["raise ValueError"],
    availableBlocks: [
      "print('ValueError Raised')", 
      "raise ValueError", "raise TypeError", 
      "try:", "except ValueError:"
    ]
  },
  {
    id: 31,
    section: "Mission 6: Exception Handling",
    title: "Mission 6 Quiz",
    category: "Quiz",
    theory: "### Quiz\nHandle an error.",
    task: "Try printing variable 'y' (undefined). Except: print 'Not Found'.",
    expectedOutput: "Not Found",
    hint: "try/except structure.",
    mustUse: ["try:", "print(y)"],
    availableBlocks: [
      "try:", "except:", 
      "print(y)", "print('y')", 
      "print('Not Found')", "pass"
    ]
  },

  // --- MISSION 7: OOP ---
  {
    id: 32,
    section: "Mission 7: Object-Oriented Programming",
    title: "Class and Objects",
    category: "OOP",
    theory: "### Classes\nA blueprint for objects. `class Dog:`",
    task: "Define class Dog with a pass. Print 'Dog class created'.",
    expectedOutput: "Dog class created",
    hint: "Define class then print.",
    mustUse: ["class Dog:"],
    availableBlocks: [
      "class Dog:", "def Dog():", 
      "pass", "return", 
      "print('Dog class created')"
    ]
  },
  {
    id: 33,
    section: "Mission 7: Object-Oriented Programming",
    title: "Constructors",
    category: "OOP",
    theory: "### __init__\nThe constructor method initializes the object.",
    task: "Define class with `__init__` that prints 'Init'. Create object.",
    expectedOutput: "Init",
    hint: "Define class, init, then instantiate.",
    mustUse: ["__init__"],
    availableBlocks: [
      "class A:", "class B:", 
      "def __init__(self):", "def init():", 
      "print('Init')", "a = A()", "a.init()"
    ]
  },
  {
    id: 34,
    section: "Mission 7: Object-Oriented Programming",
    title: "Inheritance",
    category: "OOP",
    theory: "### Inheritance\nChild classes inherit from Parent classes.",
    task: "Class B inherits from A. A has method `hi()`. Call `B().hi()`.",
    expectedOutput: "Hi",
    hint: "Class B(A):",
    mustUse: ["class B(A):"],
    availableBlocks: [
      "class A:", "class B(A):", "class B:", 
      "def hi(self): print('Hi')", "pass", 
      "b = B()", "b.hi()", "b.hello()"
    ]
  },
  {
    id: 35,
    section: "Mission 7: Object-Oriented Programming",
    title: "Namespaces",
    category: "OOP",
    theory: "### Namespaces\nScope of variables within classes.",
    task: "Set class variable `x=1`. Print `MyClass.x`.",
    expectedOutput: "1",
    hint: "Access variable via class name.",
    mustUse: ["class MyClass:"],
    availableBlocks: [
      "class MyClass:", "class Obj:", 
      "x = 1", "self.x = 1", 
      "print(MyClass.x)", "print(x)"
    ]
  },
  {
    id: 36,
    section: "Mission 7: Object-Oriented Programming",
    title: "Mission 7 Quiz",
    category: "Quiz",
    theory: "### Quiz\nOOP Concepts.",
    task: "Create object `p = Person()`. Print 'Person created'.",
    expectedOutput: "Person created",
    hint: "Simulate object creation output.",
    mustUse: ["p = Person()"],
    availableBlocks: [
      "class Person: pass", "def Person:", 
      "p = Person()", "p = new Person()", 
      "print('Person created')"
    ]
  },

  // --- MISSION 8: ADVANCED ---
  {
    id: 37,
    section: "Mission 8: Advanced Topics",
    title: "Iterators",
    category: "Advanced",
    theory: "### Iterators\nObjects that can be looped over using `next()`.",
    task: "Create iterator for list [1, 2]. Print next(it).",
    expectedOutput: "1",
    hint: "Use iter() then next().",
    mustUse: ["iter("],
    availableBlocks: [
      "it = iter([1, 2])", "it = [1, 2]", 
      "print(next(it))", "print(it[0])"
    ]
  },
  {
    id: 38,
    section: "Mission 8: Advanced Topics",
    title: "Generators",
    category: "Advanced",
    theory: "### Generators\nFunctions that `yield` values one by one.",
    task: "Define gen that yields 5. Print next(gen()).",
    expectedOutput: "5",
    hint: "Use yield keyword.",
    mustUse: ["yield"],
    availableBlocks: [
      "def gen():", "class gen:", 
      "yield 5", "return 5", 
      "print(next(gen()))", "print(gen())"
    ]
  },
  {
    id: 39,
    section: "Mission 8: Advanced Topics",
    title: "Closures",
    category: "Advanced",
    theory: "### Closures\nA nested function that remembers outside variables.",
    task: "Define outer function returning inner function that prints 'Secret'. Call it.",
    expectedOutput: "Secret",
    hint: "Nested def.",
    mustUse: ["return inner"],
    availableBlocks: [
      "def outer():", "def inner(): print('Secret')", 
      "return inner", "return print", 
      "fn = outer()", "fn()"
    ]
  },
  {
    id: 40,
    section: "Mission 8: Advanced Topics",
    title: "Decorators",
    category: "Advanced",
    theory: "### Decorators\nWrappers that modify function behavior. `@my_decorator`.",
    task: "Write `dec(f)` that prints 'Decorated' and returns f. Put @dec on the line above `def func(): pass`.",
    expectedOutput: "Decorated",
    hint: "A decorator runs when the function below it is defined.",
    mustUse: ["@dec"],
    availableBlocks: [
      "def dec(f):", "print('Decorated')", "return f",
      "@dec", "#dec", 
      "def func(): pass"
    ]
  },
  {
    id: 41,
    section: "Mission 8: Advanced Topics",
    title: "Python @property",
    category: "Advanced",
    theory: "### @property\nTreats a method like a variable.",
    task: "Define class with @property name returning 'Bob'. Print obj.name.",
    expectedOutput: "Bob",
    hint: "Use @property decorator.",
    mustUse: ["@property"],
    availableBlocks: [
      "class P:", "@property", 
      "def name(self): return 'Bob'", "def name():", 
      "obj = P()", "print(obj.name)", "print(obj.name())"
    ]
  },
  {
    id: 42,
    section: "Mission 8: Advanced Topics",
    title: "Mission 8 Quiz",
    category: "Quiz",
    theory: "### Quiz\nAdvanced Final.",
    task: "Create a generator that yields 'End'. Print it.",
    expectedOutput: "End",
    hint: "yield + next.",
    mustUse: ["yield"],
    availableBlocks: [
      "def g(): yield 'End'", "def g(): return 'End'", 
      "print(next(g()))", "print(g())"
    ]
  }
];

/** Turn workspace blocks into Python. A line's indent = the Tab blocks at its start; a line right after one
 *  ending in ':' that has no Tab is indented one step for the pupil (the most common slip). */
export function blocksToPython(blocks: string[]): string {
  const lines: { tabs: number; parts: string[] }[] = [{ tabs: 0, parts: [] }];
  for (const b of blocks) {
    const cur = lines[lines.length - 1];
    if (b === '[NEWLINE]') { lines.push({ tabs: 0, parts: [] }); continue; }
    if (b === '    ') { if (cur.parts.length === 0) cur.tabs++; continue; }
    cur.parts.push(b);
  }
  const out: string[] = [];
  let prevIndent = 0;
  let prevHeader = false;
  for (const l of lines) {
    if (!l.parts.length) continue;
    const text = l.parts.join(' ').replace(/\s+/g, ' ').trim();
    let indent = l.tabs;
    if (indent === 0 && prevHeader && !/^(else|elif|except|finally)\b/.test(text)) indent = prevIndent + 1;
    out.push('    '.repeat(indent) + text);
    prevIndent = indent;
    prevHeader = /:$/.test(text) && !text.startsWith('#');
  }
  return out.join('\n');
}
