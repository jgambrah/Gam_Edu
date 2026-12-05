import { generateBooleanPuzzle } from '../../../../src/components/academics/arcade-games';
import { fisherYatesShuffle, buildDistinctOptions } from '../../../../src/lib/game-zone/offline-trivia-helpers';
function generateOfflineTriviaQuiz(category: string, targetGroup: string): any[] {
  const questions: any[] = [];
  const isHard = targetGroup.includes('Scholar') || targetGroup.includes('Master');

  // Unbiased Fisher-Yates shuffle (P2A-020: the old sort-comparator shuffle favoured the first and last slots)
  const shuffle = <T,>(array: T[]): T[] => fisherYatesShuffle(array);

  if (category === 'Python Programming') {
    // 1. String index slicing
    const strWord = ["Python", "JavaScript", "HTML", "Coding", "Arcade", "Boolean"][Math.floor(Math.random() * 6)];
    const index = Math.floor(Math.random() * strWord.length);
    const correctChar = strWord[index];
    const incorrect1 = strWord[(index + 1) % strWord.length];
    const incorrect2 = strWord[(index + 2) % strWord.length];
    // P2A-020: always exactly 4 distinct options, correct answer exactly once (repeated letters used to collapse the list)
    const options1 = buildDistinctOptions(correctChar, [incorrect1, incorrect2, "Error"], ["None", "0", "1", "True"]);
    questions.push({
      question: `What is the output of print('${strWord}'[${index}]) in Python?`,
      options: shuffle(options1),
      correctAnswer: correctChar,
      explanation: `Strings in Python are 0-indexed, meaning index ${index} refers to the character at position ${index + 1} which is '${correctChar}'.`
    });

    // 2. Floor division / modulo
    const xVal = [7, 8, 9, 10, 11, 12, 13, 15][Math.floor(Math.random() * 8)];
    const yVal = [2, 3, 4][Math.floor(Math.random() * 3)];
    const isFloorDiv = Math.random() > 0.5;
    if (isFloorDiv) {
      const ans = Math.floor(xVal / yVal);
      const floatAns = (xVal / yVal).toFixed(3);
      const modAns = xVal % yVal;
      const options2 = buildDistinctOptions(ans.toString(), [floatAns, modAns.toString(), (xVal + yVal).toString()], ["0", "1", "2", "3", "4", "5"]);
      questions.push({
        question: `What is the output of print(${xVal} // ${yVal}) in Python?`,
        options: shuffle(options2),
        correctAnswer: ans.toString(),
        explanation: `The '//' operator performs floor division, returning the largest mathematical integer less than or equal to the division result. ${xVal} // ${yVal} is ${ans}.`
      });
    } else {
      const ans = xVal % yVal;
      const floorAns = Math.floor(xVal / yVal);
      const floatAns = (xVal / yVal).toFixed(3);
      const options2 = buildDistinctOptions(ans.toString(), [floorAns.toString(), floatAns, (xVal - yVal).toString()], ["0", "1", "2", "3", "4", "5"]);
      questions.push({
        question: `What is the output of print(${xVal} % ${yVal}) in Python?`,
        options: shuffle(options2),
        correctAnswer: ans.toString(),
        explanation: `The '%' operator returns the remainder of the division. ${xVal} divided by ${yVal} leaves a remainder of ${ans}.`
      });
    }

    // 3. Functions
    questions.push({
      question: "Which keyword is used to start defining a function in Python?",
      options: shuffle(["def", "function", "func", "define"]),
      correctAnswer: "def",
      explanation: "In Python, the `def` keyword is used to define functions (short for 'define')."
    });

    // 4. Variables and operations
    const varA = Math.floor(Math.random() * 5) + 2;
    const varB = Math.floor(Math.random() * 4) + 1;
    const isMult = Math.random() > 0.5;
    const ans4 = isMult ? varA * varB : varA + varB;
    const incorrectOps = [varA - varB, varA * varB + 1, varA + varB + 2, varA * varB * 2];
    const options4 = buildDistinctOptions(ans4.toString(), incorrectOps.map(v => v.toString()), ["1", "2", "3", "4"]);
    questions.push({
      question: `Consider the code:\nx = ${varA}\ny = ${varB}\nprint(x ${isMult ? '*' : '+'} y)\nWhat is the output?`,
      options: shuffle(options4),
      correctAnswer: ans4.toString(),
      explanation: `x is assigned ${varA} and y is assigned ${varB}. Evaluating x ${isMult ? '*' : '+'} y gives ${varA} ${isMult ? '*' : '+'} ${varB} = ${ans4}.`
    });

    // 5. Data structures
    const listMut = [
      { q: "Which of the following data structures in Python is ordered and immutable (cannot be changed)?", ans: "Tuple", options: ["List", "Tuple", "Set", "Dictionary"], exp: "A Tuple in Python is ordered and immutable (defined with parentheses `()`). Lists are mutable, sets are unordered, and dictionaries map keys to values." },
      { q: "Which data structure stores unique elements with no fixed order?", ans: "Set", options: ["List", "Tuple", "Set", "Dictionary"], exp: "A Set in Python stores unique elements with no guaranteed order (defined with curly braces `{}`)." }
    ];
    const choice = Math.random() > 0.5 ? listMut[0] : listMut[1];
    questions.push({
      question: choice.q,
      options: shuffle([...choice.options]),
      correctAnswer: choice.ans,
      explanation: choice.exp
    });

  } else if (category === 'Boolean Logic Gates') {
    for (let i = 0; i < 5; i++) {
      const pzIsHard = isHard ? true : (i >= 3);
      const puzzle = generateBooleanPuzzle(pzIsHard);
      questions.push({
        question: `What does the expression evaluate to?\n\nExpression: ${puzzle.expression}`,
        options: ["True", "False"],
        correctAnswer: puzzle.correctAnswer ? "True" : "False",
        explanation: puzzle.explanation
      });
    }

  } else if (category === 'Math Riddles') {
    // 1. Discount Price
    const basePrice = [20, 40, 50, 80, 100, 120][Math.floor(Math.random() * 6)];
    const discount = [10, 20, 25, 50][Math.floor(Math.random() * 4)];
    const priceAns = basePrice - (basePrice * discount) / 100;
    const incorrectPrices = [basePrice - discount, priceAns + 5, priceAns - 5, basePrice * (discount / 100)];
    // P2A-020: 4 distinct options (e.g. 50% off GHâ‚µ100 made GHâ‚µ50 appear twice); cedis for a Ghanaian school
    const options1 = buildDistinctOptions(
      `GHâ‚µ${priceAns}`,
      incorrectPrices.map(p => `GHâ‚µ${Math.abs(p)}`),
      [`GHâ‚µ${priceAns + 10}`, `GHâ‚µ${priceAns + 15}`, `GHâ‚µ${priceAns + 20}`],
    );
    questions.push({
      question: `A coding book is originally priced at GHâ‚µ${basePrice}. If it is on a ${discount}% sale, what is the final price?`,
      options: shuffle(options1),
      correctAnswer: `GHâ‚µ${priceAns}`,
      explanation: `Discount amount is GHâ‚µ${basePrice} * ${discount}% = GHâ‚µ${(basePrice * discount) / 100}. Subtracting this from the original price gives GHâ‚µ${priceAns}.`
    });

    // 2. Logic sequence
    const startNum = Math.floor(Math.random() * 10) + 1;
    const diff = Math.floor(Math.random() * 5) + 3;
    const seq = [startNum, startNum + diff, startNum + 2 * diff, startNum + 3 * diff];
    const seqAns = startNum + 4 * diff;
    const options2 = [seqAns.toString(), (seqAns + diff).toString(), (seqAns - 1).toString(), (seqAns + 2).toString()];
    questions.push({
      question: `Find the next number in the sequence: ${seq.join(', ')}, ...?`,
      options: shuffle(options2),
      correctAnswer: seqAns.toString(),
      explanation: `Each term increases by ${diff}. The next number is ${seq[3]} + ${diff} = ${seqAns}.`
    });

    // 3. Simple algebra
    const aCoeff = Math.floor(Math.random() * 4) + 2;
    const xAns = Math.floor(Math.random() * 5) + 1;
    const bConst = Math.floor(Math.random() * 10) + 1;
    const cVal = aCoeff * xAns + bConst;
    const options3 = [xAns.toString(), (xAns + 1).toString(), (xAns - 1).toString(), (xAns + 2).toString()];
    questions.push({
      question: `Solve for x: ${aCoeff}x + ${bConst} = ${cVal}`,
      options: shuffle(options3),
      correctAnswer: xAns.toString(),
      explanation: `Subtract ${bConst} from both sides: ${aCoeff}x = ${cVal - bConst}. Divide by ${aCoeff}: x = ${xAns}.`
    });

    // 4. Speed
    const speed = [40, 50, 60, 80][Math.floor(Math.random() * 4)];
    const time = [2, 3, 4, 5][Math.floor(Math.random() * 4)];
    const distance = speed * time;
    const options4 = [`${distance} cm`, `${distance - 20} cm`, `${distance + 40} cm`, `${speed + time} cm`];
    questions.push({
      question: `A micro-robot travels at a speed of ${speed} cm/s. How far does it travel in ${time} seconds?`,
      options: shuffle(options4),
      correctAnswer: `${distance} cm`,
      explanation: `Distance = Speed * Time. So, ${speed} cm/s * ${time} s = ${distance} cm.`
    });

    // 5. Rope Cut
    const ropeLen = [6, 8, 10, 12][Math.floor(Math.random() * 4)];
    const cutAns = ropeLen - 1;
    const options5 = [`${cutAns} mins`, `${ropeLen} mins`, `${cutAns + 2} mins`, `${ropeLen / 2} mins`];
    questions.push({
      question: `If you cut a ${ropeLen}-meter cable into 1-meter pieces, and it takes 1 minute to make one cut, how many minutes will it take to cut the entire cable?`,
      options: shuffle(options5),
      correctAnswer: `${cutAns} mins`,
      explanation: `To get ${ropeLen} pieces, you need to make ${ropeLen - 1} cuts. Thus, it takes ${cutAns} minutes.`
    });

  } else {
    // Deductive Logic
    // 1. Syllogism
    const subjs = ["cats", "dogs", "robots", "laptops", "birds"][Math.floor(Math.random() * 5)];
    questions.push({
      question: `All ${subjs} are entities. All entities require energy. Therefore:`,
      options: shuffle([
        `All ${subjs} require energy`,
        `No ${subjs} require energy`,
        `Only some ${subjs} require energy`,
        "None of the above"
      ]),
      correctAnswer: `All ${subjs} require energy`,
      explanation: "This is a transitive deduction (syllogism): If A implies B, and B implies C, then A implies C."
    });

    // 2. Modus Tollens
    questions.push({
      question: "If it rains, the grass is wet. The grass is NOT wet. What logical conclusion can you draw?",
      options: shuffle([
        "It did not rain",
        "It is raining right now",
        "The sprinkler was on",
        "No logical conclusion can be drawn"
      ]),
      correctAnswer: "It did not rain",
      explanation: "By Modus Tollens, if P implies Q, and Q is false, then P must be false. Therefore, it did not rain."
    });

    // 3. Disjunctive Syllogism
    questions.push({
      question: "The key is either in the drawer or on the table. The key is NOT in the drawer. Where is the key?",
      options: shuffle([
        "On the table",
        "Lost forever",
        "In the drawer",
        "In the pocket"
      ]),
      correctAnswer: "On the table",
      explanation: "By Disjunctive Syllogism, if P or Q is true, and P is false, then Q must be true. Therefore, the key is on the table."
    });

    // 4. Hypothetical Syllogism
    questions.push({
      question: "If study is high, test score is good. If test score is good, reward is granted. What is the logical conclusion?",
      options: shuffle([
        "If study is high, reward is granted",
        "If study is low, reward is granted",
        "Test score is always good",
        "Study does not affect reward"
      ]),
      correctAnswer: "If study is high, reward is granted",
      explanation: "By Hypothetical Syllogism, if A implies B and B implies C, then A implies C."
    });

    // 5. Modus Ponens
    questions.push({
      question: "If a shape is a triangle, it has 3 sides. Shape X is a triangle. What is the conclusion?",
      options: shuffle([
        "Shape X has 3 sides",
        "Shape X has 4 sides",
        "Shape X is a square",
        "No conclusion can be made"
      ]),
      correctAnswer: "Shape X has 3 sides",
      explanation: "By Modus Ponens, if P implies Q, and P is true, then Q must be true. Thus, shape X has 3 sides."
    });
  }

  return questions;
}

// Independent answer oracle: recompute every Python/Math answer from the question text.
let bad=0, checked=0; const fails:string[]=[];
function chk(ok:boolean, q:string, exp:string){ checked++; if(!ok){ bad++; if(fails.length<8) fails.push(q.split('\n')[0].slice(0,80)+' :: '+exp); } }
for(let n=0;n<30000;n++){
  for(const x of generateOfflineTriviaQuiz('Python Programming','Scholar (JHS)')){
    let m=x.question.match(/print\('(\w+)'\[(\d+)\]\)/); if(m){ chk(x.correctAnswer===m[1][Number(m[2])],x.question,'index '+x.correctAnswer); continue; }
    m=x.question.match(/print\((\d+) \/\/ (\d+)\)/); if(m){ chk(x.correctAnswer===String(Math.floor(+m[1]/+m[2])),x.question,x.correctAnswer); continue; }
    m=x.question.match(/print\((\d+) % (\d+)\)/); if(m){ chk(x.correctAnswer===String(+m[1]%+m[2]),x.question,x.correctAnswer); continue; }
    m=x.question.match(/x = (\d+)\ny = (\d+)\nprint\(x ([*+]) y\)/); if(m){ const v=m[3]==='*'?+m[1]*+m[2]:+m[1]+ +m[2]; chk(x.correctAnswer===String(v),x.question,x.correctAnswer); continue; }
  }
  for(const x of generateOfflineTriviaQuiz('Math Riddles','Scholar (JHS)')){
    let m=x.question.match(/priced at GH₵(\d+)\. If it is on a (\d+)% sale/); if(m){ chk(x.correctAnswer==='GH₵'+(+m[1]-(+m[1]*+m[2])/100),x.question,x.correctAnswer); continue; }
    m=x.question.match(/sequence: (\d+), (\d+), (\d+), (\d+), \.\.\./); if(m){ const d=+m[2]-+m[1]; chk(+m[3]-+m[2]===d && +m[4]-+m[3]===d && x.correctAnswer===String(+m[4]+d),x.question,x.correctAnswer); continue; }
    m=x.question.match(/Solve for x: (\d+)x \+ (\d+) = (\d+)/); if(m){ chk(+m[1]*+x.correctAnswer+ +m[2]===+m[3],x.question,x.correctAnswer); continue; }
    m=x.question.match(/speed of (\d+) cm\/s\. How far does it travel in (\d+) seconds/); if(m){ chk(x.correctAnswer===`${+m[1]*+m[2]} cm`,x.question,x.correctAnswer); continue; }
    m=x.question.match(/cut a (\d+)-meter cable/); if(m){ chk(x.correctAnswer===`${+m[1]-1} mins`,x.question,x.correctAnswer); continue; }
  }
}
console.log('ORACLE checked',checked,'wrong answers',bad,fails);
