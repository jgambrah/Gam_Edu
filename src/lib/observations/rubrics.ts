import type { ObservationRubric, ObservationRubricDomain, RubricLevelPreset } from './types';

export const RATING_ANCHORS: Record<number, { label: string; short: string; guidance: string }> = {
  1: {
    label: 'Requires significant support',
    short: '1 — Support Needed',
    guidance: 'Key practices are missing or ineffective; immediate coaching and structured support required.',
  },
  2: {
    label: 'Developing',
    short: '2 — Developing',
    guidance: 'Emerging practice with inconsistent execution; targeted mentoring recommended.',
  },
  3: {
    label: 'Meets expected standard',
    short: '3 — Meets Standard',
    guidance: 'Consistent, effective classroom practice meeting school and professional expectations.',
  },
  4: {
    label: 'Highly effective',
    short: '4 — Highly Effective',
    guidance: 'Strong, responsive teaching that actively deepens understanding and engagement.',
  },
  5: {
    label: 'Exemplary practice',
    short: '5 — Exemplary',
    guidance: 'Outstanding model practice suitable for peer learning and demonstration lessons.',
  },
};

export const SUPPORT_TYPES = [
  'Mentoring / Instructional Coaching',
  'Demonstration Lesson',
  'Teaching & Learning Resources',
  'Targeted Workshop / INSET',
  'Peer Observation & Learning',
  'Curriculum / Subject Support',
] as const;

const EARLY_YEARS_DOMAINS: ObservationRubricDomain[] = [
  {
    id: 'lesson_preparation',
    name: 'Play-based activity preparation',
    weight: 10,
    ntsReference: 'NTS 3a; 2b–2c',
    description: 'Developmentally appropriate learning intentions, prepared play stations, stories, songs, and safe materials.',
    indicators: [
      'Age-appropriate learning intentions focused on whole-child development',
      'Well-prepared play corners, concrete manipulatives, and storytelling props',
      'Balanced sequence of active play, group circle time, and quiet exploration',
      'Anticipation of young learners\' attention spans and support needs',
    ],
  },
  {
    id: 'subject_knowledge',
    name: 'Foundational literacy, numeracy & language development',
    weight: 15,
    ntsReference: 'NTS 2b–2d; 3i; 3m',
    description: 'Beginning reading, phonics, early numeracy concepts, and rich oral language using Ghanaian language/familiar medium where appropriate (NTS 2d).',
    indicators: [
      'Builds phonological awareness, early reading, and print-rich talk',
      'Develops counting, sorting, patterning, and concrete number sense',
      'Uses Ghanaian language / learners\' familiar language effectively alongside English (NTS 2d)',
      'Models clear pronunciation, rich vocabulary, and gentle misconception correction',
    ],
  },
  {
    id: 'teaching_methodology',
    name: 'Play-based & child-centred pedagogy',
    weight: 15,
    ntsReference: 'NTS 3e; 3g; 3i',
    description: 'Guided play, songs, rhymes, hands-on exploration, and responsive scaffolding.',
    indicators: [
      'Uses structured play, songs, movement, and storytelling to teach concepts',
      'Demonstrates activities clearly with concrete objects before independent play',
      'Scaffolds learners gently through modelling and guided prompts',
      'Adapts pace and activity transitions to learners\' energy and readiness',
    ],
  },
  {
    id: 'learner_engagement',
    name: 'Child-centred engagement & active exploration',
    weight: 15,
    ntsReference: 'NTS 3e; 3f; 3h',
    description: 'Joyful, hands-on participation, peer interaction, and learner choice.',
    indicators: [
      'Children actively touch, build, draw, sing, and talk throughout the session',
      'Meaningful opportunities for pair and small-group play',
      'Encourages curiosity, self-expression, and independent self-help skills',
      'Monitors every child\'s participation across learning centres',
    ],
  },
  {
    id: 'classroom_management',
    name: 'Safe, nurturing environment & routines',
    weight: 10,
    ntsReference: 'NTS 3c; 3d',
    description: 'Warm emotional climate, predictable routines, child wellbeing, and gentle positive guidance.',
    indicators: [
      'Warm, emotionally safe, and physically secure Early Years environment',
      'Consistent, gentle routines for transitions, hygiene, and tidy-up',
      'Positive behavioural redirection without harsh punishment',
      'Attentiveness to learner wellbeing, comfort, and safety',
    ],
  },
  {
    id: 'critical_thinking',
    name: 'Curiosity, creativity & early problem-solving',
    weight: 10,
    ntsReference: 'NTS 3e; 3h',
    description: 'Open-ended "what if / why" prompts, imaginative play, careful observation, and creative expression.',
    indicators: [
      'Asks open-ended prompts ("Why do you think...?", "What happens if...?")',
      'Encourages creativity through drawing, role-play, and open-ended building',
      'Guides careful observation, sorting, and pattern discovery',
      'Treats mistakes warmly as natural steps in discovery',
    ],
  },
  {
    id: 'assessment_for_learning',
    name: 'Observational assessment & supportive feedback',
    weight: 10,
    ntsReference: 'NTS 3k; 3l; 3m',
    description: 'Ongoing informal observation of play, oral check-ins, and encouraging developmental feedback.',
    indicators: [
      'Observes children during play to gauge emerging literacy/numeracy skills',
      'Uses oral questions and show-and-tell rather than age-inappropriate testing',
      'Gives warm, specific praise and immediate gentle guidance',
      'Adjusts support immediately when a child struggles with a task',
    ],
  },
  {
    id: 'inclusive_education',
    name: 'Inclusive care & developmental differentiation',
    weight: 5,
    ntsReference: 'NTS 2e–2f; 3f; 3g',
    description: 'Respect for varied developmental stages, language backgrounds, and special educational needs.',
    indicators: [
      'Adjusts tasks for varied fine-motor, language, and developmental stages',
      'Ensures shy, neurodivergent, and younger learners are warmly included',
      'Equitable participation across boys and girls',
    ],
  },
  {
    id: 'teaching_resources_ict',
    name: 'Concrete TLMs & sensory resources (ICT optional)',
    weight: 5,
    ntsReference: 'NTS 3j',
    description: 'Effective use of locally made manipulatives, picture books, and sensory aids; screen/ICT use is optional.',
    nonPenalisationNote: 'Early Years lessons rarely require digital ICT; never penalise absence of screens or technology. Mark Not Applicable if appropriate.',
    indicators: [
      'Uses safe, durable, locally sourced manipulatives and picture books',
      'Displays child-accessible visual charts and learners\' own work',
      'Uses audio/visual aids only when age-appropriate and beneficial',
    ],
  },
  {
    id: 'professional_conduct',
    name: 'Professional conduct & child safeguarding',
    weight: 5,
    ntsReference: 'NTS 1d; 1f',
    description: 'Warm, respectful communication, child-protection awareness, and positive relationships.',
    indicators: [
      'Speaks calmly and respectfully at children\'s eye level',
      'Maintains high safeguarding, hygiene, and supervision standards',
      'Models kindness, fairness, and patience',
    ],
  },
];

const PRIMARY_DOMAINS: ObservationRubricDomain[] = [
  {
    id: 'lesson_preparation',
    name: 'Lesson preparation',
    weight: 10,
    ntsReference: 'NTS 3a; 2b–2c',
    description: 'Clear NaCCA primary objectives, concrete-to-abstract sequencing, and prepared TLMs.',
    indicators: [
      'Clear, measurable primary learning objectives linked to curriculum indicators',
      'Logical progression from concrete examples to guided and independent practice',
      'Prepared charts, flashcards, or manipulatives ready before class',
      'Anticipation of common primary-level misconceptions',
    ],
  },
  {
    id: 'subject_knowledge',
    name: 'Subject knowledge, literacy & numeracy foundations',
    weight: 15,
    ntsReference: 'NTS 2b–2d; 3i; 3m',
    description: 'Accurate explanations, strong reading/writing/numeracy support, and Ghanaian-language bridging where helpful (NTS 2d).',
    indicators: [
      'Accurate explanations and worked examples at primary depth',
      'Reinforces reading comprehension, vocabulary, and foundational numeracy',
      'Uses familiar/Ghanaian language judiciously to bridge difficult concepts (NTS 2d)',
      'Identifies and corrects learner misconceptions promptly',
    ],
  },
  {
    id: 'teaching_methodology',
    name: 'Teaching methodology',
    weight: 15,
    ntsReference: 'NTS 3e; 3g; 3i',
    description: 'Clear modelling ("I do, We do, You do"), visual demonstrations, and adaptive pacing.',
    indicators: [
      'Clear step-by-step demonstrations and worked examples',
      'Structured transition from guided practice to independent tasks',
      'Uses collaborative pair/group work purposefully',
      'Adapts explanation when learners show confusion',
    ],
  },
  {
    id: 'learner_engagement',
    name: 'Learner engagement',
    weight: 15,
    ntsReference: 'NTS 3e; 3f; 3h',
    description: 'Active hands-on participation across the whole class, not just a few hands.',
    indicators: [
      'High proportion of pupils actively reading, writing, solving, or discussing',
      'Varied participation strategies (think-pair-share, mini-boards, cold-calling kindly)',
      'Meaningful tasks tailored to primary learners\' attention span',
      'Opportunities for pupils to demonstrate understanding aloud or on the board',
    ],
  },
  {
    id: 'classroom_management',
    name: 'Classroom management',
    weight: 10,
    ntsReference: 'NTS 3c; 3d',
    description: 'Positive, encouraging primary classroom routines, respectful discipline, and smooth transitions.',
    indicators: [
      'Supportive, orderly learning environment with clear routines',
      'Respectful, non-punitive behavioural management',
      'Effective pacing and minimal wasted transition time',
      'Clear, age-appropriate instructions checked for understanding',
    ],
  },
  {
    id: 'critical_thinking',
    name: 'Critical thinking, creativity & problem-solving',
    weight: 10,
    ntsReference: 'NTS 3e; 3h',
    description: 'Open-ended questions, reasoning, creative expression, and learning from mistakes.',
    indicators: [
      'Asks open-ended "why" and "how" questions with adequate thinking time',
      'Encourages pupils to explain their reasoning and compare strategies',
      'Includes creative application tasks (stories, drawings, real-life word problems)',
      'Uses mistakes constructively to deepen whole-class understanding',
    ],
  },
  {
    id: 'assessment_for_learning',
    name: 'Assessment for learning',
    weight: 10,
    ntsReference: 'NTS 3k; 3l; 3m',
    description: 'Frequent checks for understanding, circulating during classwork, and immediate constructive feedback.',
    indicators: [
      'Checks understanding across multiple pupils before moving on',
      'Circulates to inspect exercise books and diagnose errors live',
      'Provides specific, encouraging feedback that guides next steps',
      'Adjusts instruction based on formative checks',
    ],
  },
  {
    id: 'inclusive_education',
    name: 'Inclusive education and differentiation',
    weight: 5,
    ntsReference: 'NTS 2e–2f; 3f; 3g',
    description: 'Targeted scaffolding for struggling readers/learners and extension for fast finishers.',
    indicators: [
      'Provides extra scaffolding for struggling learners and challenge for rapid learners',
      'Equitable calling on girls, boys, and learners seated at the back',
      'Accessible board work and clear verbal explanations',
    ],
  },
  {
    id: 'teaching_resources_ict',
    name: 'Teaching resources and appropriate ICT use',
    weight: 5,
    ntsReference: 'NTS 3j',
    description: 'Effective use of textbooks, manipulatives, charts, and beneficial ICT where available.',
    nonPenalisationNote: 'Do not penalise a teacher when technology is unavailable or unnecessary; mark Not Applicable with a brief reason.',
    indicators: [
      'Effective use of available textbooks, flashcards, and visual aids',
      'Locally improvised teaching aids enhance concrete understanding',
      'Purposeful ICT integration where available and educationally beneficial',
    ],
  },
  {
    id: 'professional_conduct',
    name: 'Professional conduct',
    weight: 5,
    ntsReference: 'NTS 1d; 1f',
    description: 'Respectful communication, warmth, fairness, and professional role-modelling.',
    indicators: [
      'Respectful, encouraging tone and positive rapport with pupils',
      'Fair, consistent treatment of all learners',
      'Punctual, prepared, and professionally presented',
    ],
  },
];

const JHS_DOMAINS: ObservationRubricDomain[] = [
  {
    id: 'lesson_preparation',
    name: 'Lesson preparation',
    weight: 10,
    ntsReference: 'NTS 3a; 2b–2c',
    description: 'NaCCA JHS indicator alignment, structured inquiry sequence, and anticipation of conceptual misconceptions.',
    indicators: [
      'Clear objectives aligned to JHS curriculum standards/indicators',
      'Logical sequence from prior knowledge retrieval to applied practice',
      'Prepared worksheets, worked examples, or lab/practical materials',
      'Anticipation of common adolescent misconceptions and difficulties',
    ],
  },
  {
    id: 'subject_knowledge',
    name: 'Subject knowledge and accuracy',
    weight: 15,
    ntsReference: 'NTS 2b–2c; 3i; 3m',
    description: 'Precise disciplinary terminology, accurate explanations, and systematic misconception correction.',
    indicators: [
      'Accurate, confident subject explanations at JHS cognitive depth',
      'Consistent use of correct disciplinary terminology and notation',
      'Well-chosen real-world and BECE-relevant examples',
      'Diagnoses and resolves conceptual misconceptions accurately',
    ],
  },
  {
    id: 'teaching_methodology',
    name: 'Teaching methodology',
    weight: 15,
    ntsReference: 'NTS 3e; 3g; 3i',
    description: 'Inquiry-based demonstrations, scaffolded problem-solving, and responsive re-teaching.',
    indicators: [
      'Clear explanations supported by worked demonstrations or experiments',
      'Effective balance of guided inquiry and independent problem-solving',
      'Connects concepts across topics and everyday Ghanaian contexts',
      'Adapts explanation or method based on live learner responses',
    ],
  },
  {
    id: 'learner_engagement',
    name: 'Learner engagement',
    weight: 15,
    ntsReference: 'NTS 3e; 3f; 3h',
    description: 'Active intellectual participation, structured peer discussion, and independent accountability.',
    indicators: [
      'Students actively analyse, discuss, write, and solve problems',
      'Structured collaborative tasks with clear individual accountability',
      'Encourages quieter adolescents to contribute respectfully',
      'Opportunities for independent learning and self-checking',
    ],
  },
  {
    id: 'classroom_management',
    name: 'Classroom management',
    weight: 10,
    ntsReference: 'NTS 3c; 3d',
    description: 'Respectful adolescent classroom culture, purposeful pacing, and clear expectations.',
    indicators: [
      'Positive, respectful climate encouraging intellectual risk-taking',
      'Calm, fair, consistent classroom discipline',
      'Effective use of instructional time and crisp transitions',
      'Clear task instructions and organised seating/materials',
    ],
  },
  {
    id: 'critical_thinking',
    name: 'Critical thinking, creativity & problem-solving',
    weight: 10,
    ntsReference: 'NTS 3e; 3h',
    description: 'Open-ended inquiry, multi-method problem-solving, creativity, pattern recognition, and reasoning.',
    indicators: [
      'Asks probing open-ended questions with sufficient wait time',
      'Requires students to justify reasoning and evaluate alternative approaches',
      'Promotes careful observation, pattern recognition, and creative solutions',
      'Applies concepts to unfamiliar situations and uses mistakes constructively',
    ],
  },
  {
    id: 'assessment_for_learning',
    name: 'Assessment for learning',
    weight: 10,
    ntsReference: 'NTS 3k; 3l; 3m',
    description: 'Targeted diagnostic questioning, formative checks, peer/self-assessment, and actionable feedback.',
    indicators: [
      'Uses targeted checks for understanding throughout the lesson',
      'Identifies conceptual gaps before assigning independent work',
      'Gives specific, actionable feedback guiding improvement',
      'Adjusts pacing or re-teaches based on formative evidence',
    ],
  },
  {
    id: 'inclusive_education',
    name: 'Inclusive education and differentiation',
    weight: 5,
    ntsReference: 'NTS 2e–2f; 3f; 3g',
    description: 'Differentiated scaffolding/extension and gender-equitable participation across mixed-ability JHS classes.',
    indicators: [
      'Differentiates questioning and task complexity for mixed-ability learners',
      'Ensures gender-equitable participation, including in STEM/Computing',
      'Respects individual learning needs and supports struggling students discreetly',
    ],
  },
  {
    id: 'teaching_resources_ict',
    name: 'Teaching resources and appropriate ICT use',
    weight: 5,
    ntsReference: 'NTS 3j',
    description: 'Purposeful use of diagrams, lab apparatus, textbooks, and digital tools where available.',
    nonPenalisationNote: 'Do not penalise a teacher when ICT/lab equipment is unavailable or unnecessary for the lesson; mark Not Applicable with a brief reason.',
    indicators: [
      'Uses visual models, apparatus, or structured handouts effectively',
      'Integrates ICT/digital simulations meaningfully where available',
      'Ensures resources directly deepen conceptual understanding',
    ],
  },
  {
    id: 'professional_conduct',
    name: 'Professional conduct',
    weight: 5,
    ntsReference: 'NTS 1d; 1f',
    description: 'Respectful, ethical adolescent mentorship and fair professional standards.',
    indicators: [
      'Respectful, dignified communication with adolescent learners',
      'Fair, unbiased, and supportive classroom practices',
      'Models professionalism, punctuality, and enthusiasm for learning',
    ],
  },
];

const SHS_DOMAINS: ObservationRubricDomain[] = [
  {
    id: 'lesson_preparation',
    name: 'Lesson preparation',
    weight: 10,
    ntsReference: 'NTS 3a; 2b–2c',
    description: 'Rigorous SHS syllabus alignment, analytical task design, and prepared disciplinary resources.',
    indicators: [
      'Clear, challenging objectives aligned to SHS curriculum/WASSCE depth',
      'Well-sequenced synthesis of prior knowledge, new theory, and application',
      'Prepared case studies, data sets, lab apparatus, or problem sets',
      'Anticipation of advanced conceptual misconceptions',
    ],
  },
  {
    id: 'subject_knowledge',
    name: 'Subject mastery and disciplinary accuracy',
    weight: 15,
    ntsReference: 'NTS 2b–2c; 3i; 3m',
    description: 'Deep, accurate command of SHS content, rigorous terminology, and nuanced misconception resolution.',
    indicators: [
      'Authoritative, accurate explanations at SHS/pre-tertiary depth',
      'Rigorous disciplinary vocabulary, notation, and academic precision',
      'Connects theory to authentic real-world, scientific, or civic applications',
      'Addresses complex student questions and misconceptions accurately',
    ],
  },
  {
    id: 'teaching_methodology',
    name: 'Teaching methodology',
    weight: 15,
    ntsReference: 'NTS 3e; 3g; 3i',
    description: 'Active seminar/inquiry methods beyond passive lecturing, modelling analytical workflows.',
    indicators: [
      'Moves beyond pure lecture into structured inquiry, discussion, or lab work',
      'Models analytical, essay, mathematical, or experimental workflows clearly',
      'Provides calibrated scaffolding tapering toward student independence',
      'Adapts instruction dynamically to student questions and evidence',
    ],
  },
  {
    id: 'learner_engagement',
    name: 'Learner engagement & intellectual ownership',
    weight: 15,
    ntsReference: 'NTS 3e; 3f; 3h',
    description: 'High cognitive engagement, student-led discourse, and independent academic responsibility.',
    indicators: [
      'Students actively debate, critique, model, or solve challenging problems',
      'Meaningful seminar/group work requiring evidence-based contributions',
      'Encourages self-directed study habits and academic initiative',
      'Broad participation across the cohort, not only vocal top performers',
    ],
  },
  {
    id: 'classroom_management',
    name: 'Classroom management',
    weight: 10,
    ntsReference: 'NTS 3c; 3d',
    description: 'Mature academic atmosphere, disciplined time use, and respectful discourse norms.',
    indicators: [
      'Focused, mature academic climate conducive to deep concentration',
      'Respectful, dignified management of senior students',
      'Purposeful pacing maximising high-value instructional time',
      'Clear expectations for collaborative and practical work',
    ],
  },
  {
    id: 'critical_thinking',
    name: 'Critical thinking, creativity & independent inquiry',
    weight: 10,
    ntsReference: 'NTS 3e; 3h',
    description: 'Higher-order analysis, synthesis, creative problem-solving, and evaluation of competing approaches.',
    indicators: [
      'Poses high-order analytical and evaluative questions with thinking time',
      'Requires evidence-backed argumentation and evaluation of multiple methods',
      'Encourages originality, creative synthesis, and transfer to novel problems',
      'Uses errors and counter-examples constructively to sharpen reasoning',
    ],
  },
  {
    id: 'assessment_for_learning',
    name: 'Assessment for learning',
    weight: 10,
    ntsReference: 'NTS 3k; 3l; 3m',
    description: 'Diagnostic questioning, rubric/mark-scheme transparency, peer critique, and targeted feedback.',
    indicators: [
      'Checks deep conceptual understanding, not mere rote recall',
      'Clarifies success criteria / mark-scheme expectations transparently',
      'Uses peer or self-assessment effectively where appropriate',
      'Delivers precise, constructive feedback that moves learning forward',
    ],
  },
  {
    id: 'inclusive_education',
    name: 'Inclusive education and differentiation',
    weight: 5,
    ntsReference: 'NTS 2e–2f; 3f; 3g',
    description: 'Equitable support across varied SHS academic preparedness, gender, and learning needs.',
    indicators: [
      'Scaffolds foundational gaps without lowering core academic expectations',
      'Provides extension challenges for high-attaining students',
      'Ensures equitable participation across gender and learning needs',
    ],
  },
  {
    id: 'teaching_resources_ict',
    name: 'Teaching resources, laboratories & appropriate ICT',
    weight: 5,
    ntsReference: 'NTS 3j',
    description: 'Effective use of primary texts, lab apparatus, data, and beneficial ICT/simulations where available.',
    nonPenalisationNote: 'Do not penalise a teacher when technology or laboratory equipment is unavailable or unnecessary; mark Not Applicable with a brief reason.',
    indicators: [
      'Uses disciplinary texts, data, or practical apparatus purposefully',
      'Integrates ICT/digital tools meaningfully when available and beneficial',
      'Resources actively support higher-order understanding',
    ],
  },
  {
    id: 'professional_conduct',
    name: 'Professional conduct',
    weight: 5,
    ntsReference: 'NTS 1d; 1f',
    description: 'Ethical academic leadership, respectful mentorship, and fair professional conduct.',
    indicators: [
      'Models intellectual integrity, fairness, and respectful discourse',
      'Maintains appropriate professional boundaries and supportive rapport',
      'Demonstrates punctuality, preparedness, and commitment to learners',
    ],
  },
];

const GENERAL_DOMAINS: ObservationRubricDomain[] = [
  {
    id: 'lesson_preparation',
    name: 'Lesson preparation',
    weight: 10,
    ntsReference: 'NTS 3a; 2b–2c',
    description: 'Clarity of objectives, logical sequencing, prepared materials, and anticipation of learner difficulties.',
    indicators: [
      'Clear and appropriate learning objectives',
      'Suitable learning activities',
      'Appropriate preparation of teaching materials',
      'Logical lesson sequencing',
      'Anticipation of learner difficulties',
    ],
  },
  {
    id: 'subject_knowledge',
    name: 'Subject knowledge and accuracy',
    weight: 15,
    ntsReference: 'NTS 2b–2c; 3i; 3m',
    description: 'Accurate explanations, terminology, examples, and misconception correction at the right level.',
    indicators: [
      'Accurate explanations',
      'Appropriate terminology',
      'Correct examples',
      'Identification and correction of misconceptions',
      'Appropriate depth for the learner\'s level',
    ],
  },
  {
    id: 'teaching_methodology',
    name: 'Teaching methodology',
    weight: 15,
    ntsReference: 'NTS 3e; 3g; 3i',
    description: 'Clear explanations, demonstrations, guided/independent practice, and responsive adaptation.',
    indicators: [
      'Clear explanations',
      'Appropriate demonstrations',
      'Effective use of examples',
      'Suitable guided and independent practice',
      'Adaptation of teaching based on learner responses',
    ],
  },
  {
    id: 'learner_engagement',
    name: 'Learner engagement',
    weight: 15,
    ntsReference: 'NTS 3e; 3f; 3h',
    description: 'Active participation, meaningful activities, and opportunities for independent learning.',
    indicators: [
      'Active participation',
      'Opportunities for learners of different abilities',
      'Meaningful classroom activities',
      'Evidence of learner understanding',
      'Appropriate opportunities for independent learning',
    ],
  },
  {
    id: 'classroom_management',
    name: 'Classroom management',
    weight: 10,
    ntsReference: 'NTS 3c; 3d',
    description: 'Positive climate, respectful discipline, effective time use, and smooth transitions.',
    indicators: [
      'Positive learning environment',
      'Respectful discipline',
      'Effective use of lesson time',
      'Clear instructions and transitions',
      'Appropriate classroom organisation',
    ],
  },
  {
    id: 'critical_thinking',
    name: 'Critical thinking, creativity and problem-solving',
    weight: 10,
    ntsReference: 'NTS 3e; 3h',
    description: 'Open-ended questioning, thinking time, reasoning, creativity, pattern recognition, and constructive use of mistakes.',
    indicators: [
      'Open-ended questions',
      'Opportunities to explain reasoning',
      'Sufficient thinking time',
      'Careful observation, creativity, and pattern recognition',
      'Exploration of different approaches & application to unfamiliar situations',
      'Constructive use of mistakes as learning opportunities',
    ],
  },
  {
    id: 'assessment_for_learning',
    name: 'Assessment for learning',
    weight: 10,
    ntsReference: 'NTS 3k; 3l; 3m',
    description: 'Checking understanding throughout the lesson, formative assessment, and constructive feedback.',
    indicators: [
      'Checking understanding throughout the lesson',
      'Appropriate formative assessment',
      'Identification of misconceptions',
      'Constructive feedback',
      'Adjustment of teaching where necessary',
    ],
  },
  {
    id: 'inclusive_education',
    name: 'Inclusive education and differentiation',
    weight: 5,
    ntsReference: 'NTS 2e–2f; 3f; 3g',
    description: 'Differentiation, equitable participation, and respect for individual learning needs.',
    indicators: [
      'Appropriate differentiation',
      'Respect for individual learning needs',
      'Equitable participation',
      'Accessible explanations and activities',
    ],
  },
  {
    id: 'teaching_resources_ict',
    name: 'Teaching resources and appropriate ICT use',
    weight: 5,
    ntsReference: 'NTS 3j',
    description: 'Effective use of available teaching aids and educationally beneficial technology.',
    nonPenalisationNote: 'Do not penalise a teacher when ICT/technology is unavailable or unnecessary for the lesson objective; mark Not Applicable if appropriate.',
    indicators: [
      'Effective use of available resources',
      'Appropriate teaching aids',
      'Meaningful technology use where available and educationally beneficial',
    ],
  },
  {
    id: 'professional_conduct',
    name: 'Professional conduct',
    weight: 5,
    ntsReference: 'NTS 1d; 1f',
    description: 'Respectful communication, positive relationships, and fair, supportive practices.',
    indicators: [
      'Respectful communication',
      'Appropriate professional behaviour',
      'Positive relationships with learners',
      'Fair and supportive classroom practices',
    ],
  },
];

/**
 * Differentiated 10-Domain Formal Classroom Observation Rubrics (100% total weight).
 * Weights and indicator wording are school-specific editable proposals (NOT prescribed NTS weights).
 * NTS citations verified against National Teachers' Standards for Ghana: Guidelines (NTC, pp. 12–15).
 */
export function createDefaultFormalRubric(
  schoolId: string,
  levelPreset: RubricLevelPreset = 'general'
): ObservationRubric {
  const presetMeta: Record<RubricLevelPreset, { name: string; domains: ObservationRubricDomain[] }> = {
    general: { name: 'Standard 10-Domain Teaching Quality Rubric', domains: GENERAL_DOMAINS },
    early_years: { name: 'Early Years (Creche / Nursery / KG) Observation Rubric', domains: EARLY_YEARS_DOMAINS },
    primary: { name: 'Primary School (BS 1–BS 6) Observation Rubric', domains: PRIMARY_DOMAINS },
    jhs: { name: 'Junior High School (BS 7–BS 9) Observation Rubric', domains: JHS_DOMAINS },
    shs: { name: 'Senior High School (SHS 1–3) Observation Rubric', domains: SHS_DOMAINS },
    walkthrough: { name: 'Quick Classroom Walkthrough', domains: GENERAL_DOMAINS },
  };

  const chosen = presetMeta[levelPreset] || presetMeta.general;
  return {
    id: `default-formal-${levelPreset}`,
    schoolId,
    name: chosen.name,
    version: `nts-default-${levelPreset}/2.0`,
    levelPreset,
    isWalkthrough: false,
    minCoveragePercent: 60,
    active: true,
    domains: chosen.domains.map((d) => ({ ...d, indicators: [...d.indicators] })),
  };
}

/**
 * Lightweight 4-indicator Quick Walkthrough Rubric (takes 2–4 minutes in class).
 * Not automatically counted as formal appraisal evidence.
 */
export function createDefaultWalkthroughRubric(schoolId: string): ObservationRubric {
  return {
    id: 'default-walkthrough',
    schoolId,
    name: 'Quick Classroom Walkthrough (4 Indicators)',
    version: 'walkthrough-default/1.0',
    levelPreset: 'walkthrough',
    isWalkthrough: true,
    minCoveragePercent: 50,
    active: true,
    domains: [
      {
        id: 'wt_clarity',
        name: 'Lesson Focus & Clarity',
        weight: 25,
        description: 'Clear learning target visible/communicated and purposeful activity underway.',
        indicators: ['Learning objective clear', 'Activity aligned to objective'],
      },
      {
        id: 'wt_engagement',
        name: 'Learner Engagement & Thinking',
        weight: 25,
        description: 'Learners actively participating, answering open-ended questions, and thinking independently.',
        indicators: ['Active learner participation', 'Checks for understanding observed'],
      },
      {
        id: 'wt_climate',
        name: 'Classroom Climate & Time Use',
        weight: 25,
        description: 'Respectful, safe, organised learning atmosphere with minimal wasted time.',
        indicators: ['Respectful interactions', 'Effective instructional time use'],
      },
      {
        id: 'wt_inclusion',
        name: 'Support & Differentiation',
        weight: 25,
        description: 'Teacher circulates, supports struggling learners, and responds to misconceptions.',
        indicators: ['Teacher checks on varied learners', 'Supportive feedback given'],
      },
    ],
  };
}
