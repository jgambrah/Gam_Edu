import type { ObservationRubric, RubricLevelPreset } from './types';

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

/**
 * Default 10-Domain Formal Classroom Observation Rubric (100% total weight).
 * Editable per school; aligned with Ghana's National Teachers' Standards (NTS) domains:
 *  - Professional Values & Attitudes (NTS 1)
 *  - Professional Knowledge (NTS 2)
 *  - Professional Practice (NTS 3)
 */
export function createDefaultFormalRubric(
  schoolId: string,
  levelPreset: RubricLevelPreset = 'general'
): ObservationRubric {
  const presetLabel: Record<RubricLevelPreset, string> = {
    general: 'Standard 10-Domain Teaching Quality Rubric',
    early_years: 'Early Years (KG / Creche / Nursery) Observation Rubric',
    primary: 'Primary School (BS 1–BS 6) Observation Rubric',
    jhs: 'Junior High School (BS 7–BS 9) Observation Rubric',
    shs: 'Senior High School (SHS 1–3) Observation Rubric',
    walkthrough: 'Quick Classroom Walkthrough',
  };

  return {
    id: `default-formal-${levelPreset}`,
    schoolId,
    name: presetLabel[levelPreset],
    // 1.1: NTS citations corrected against the official NTS Guidelines (audit NTS-AUD-01); weights and indicators unchanged.
    version: `nts-default-${levelPreset}/1.1`,
    levelPreset,
    isWalkthrough: false,
    minCoveragePercent: 60,
    active: true,
    domains: [
      {
        id: 'lesson_preparation',
        name: 'Lesson preparation',
        weight: 10,
        ntsReference: 'NTS 3a (plans and delivers varied, challenging lessons); 2b–2c (curriculum and content knowledge)',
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
        ntsReference: 'NTS 2b–2c (curriculum, content and pedagogical content knowledge); 3i (clear explanations); 3m (misconceptions)',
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
        ntsReference: 'NTS 3e (varied instructional strategies); 3g (mixed-ability, multilingual, multi-age classes); 3i (clear explanations)',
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
        ntsReference: 'NTS 3e (encourages participation); 3f (attention to all learners); 3h (meaningful, collaborative tasks)',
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
        ntsReference: 'NTS 3c (safe, encouraging environment); 3d (manages behaviour and learning in small and large classes)',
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
        name: 'Critical thinking and problem-solving',
        weight: 10,
        ntsReference: 'NTS 3e (strategies that encourage critical thinking); 3h (purposeful tasks)',
        description: 'Open-ended questioning, thinking time, reasoning, pattern recognition, and constructive use of mistakes.',
        indicators: [
          'Open-ended questions',
          'Opportunities to explain reasoning',
          'Sufficient thinking time',
          'Careful observation and pattern recognition',
          'Exploration of different approaches & application to unfamiliar situations',
          'Constructive use of mistakes as learning opportunities',
        ],
      },
      {
        id: 'assessment_for_learning',
        name: 'Assessment for learning',
        weight: 10,
        ntsReference: 'NTS 3k (assessment to support learning); 3l (constructive feedback); 3m (remediates difficulties and misconceptions)',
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
        ntsReference: 'NTS 2e–2f (knowledge of learners and their backgrounds); 3f (girls and learners with SEN); 3g (mixed-ability classes)',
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
        ntsReference: 'NTS 3j (teaching and learning resources, including ICT)',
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
        ntsReference: 'NTS 1d (legal and ethical codes of conduct); 1f (positive teacher identity, role model)',
        description: 'Respectful communication, positive relationships, and fair, supportive practices.',
        indicators: [
          'Respectful communication',
          'Appropriate professional behaviour',
          'Positive relationships with learners',
          'Fair and supportive classroom practices',
        ],
      },
    ],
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
