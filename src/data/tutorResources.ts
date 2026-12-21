import type { TutorSubject } from '../types';

export interface SubjectTopicResource {
  id: string;
  category: string;
  title: string;
  subtitle?: string;
  summary: string;
  quickNote: string;
  tutorPrompt: string;
}

export interface SubjectConfig {
  id: TutorSubject;
  label: string;
  nativeLabel: string;
  tagline: string;
  accentBg: string;
  accentText: string;
  starterPrompts: string[];
  cheatSheetTitle: string;
  cheatSheet: Array<{ key: string; value: string }>;
  resources: SubjectTopicResource[];
}

export const TUTOR_SUBJECTS: SubjectConfig[] = [
  {
    id: 'bangla',
    label: 'Bangla',
    nativeLabel: 'বাংলা',
    tagline: 'Grammar (ব্যাকরণ), literature, comprehension, and composition with clear bilingual explanations.',
    accentBg: 'bg-[#1B5E63]/10 dark:bg-[#5EB5BC]/15',
    accentText: 'text-[#1B5E63] dark:text-[#5EB5BC]',
    starterPrompts: [
      'সহজ উদাহরণসহ স্বরসন্ধি ও ব্যঞ্জনসন্ধি বুঝিয়ে দাও',
      'সমাসের ৬টি প্রকারভেদ ও চেনার উপায় শেখাও',
      'কারক ও বিভক্তি নির্ণয়ের সহজ কৌশল দাও',
      'রবীন্দ্রনাথ ও নজরুলের সাহিত্যকর্মের মূল পার্থক্য কী?',
    ],
    cheatSheetTitle: 'ব্যাকরণ দ্রুত সূত্র',
    cheatSheet: [
      { key: 'সন্ধি', value: 'পাশাপাশি দুটি ধ্বনির মিলন: স্বরসন্ধি (বিদ্যা+আলয়), ব্যঞ্জনসন্ধি (উৎ+চারণ), বিসর্গসন্ধি (মনঃ+যোগ)।' },
      { key: 'সমাস', value: 'দ্বন্দ্ব (ও/এবং), কর্মধারয় (যে/যিনি), তৎপুরুষ (বিভক্তি লোপ), বহুব্রীহি (ভিন্ন অর্থ), দ্বিগু (সংখ্যা), অব্যয়ীভাব।' },
      { key: 'কারক', value: 'কে (কর্তৃ), কী/কাকে (কর্ম), কী দ্বারা (করণ), কাকে দান (সম্প্রদান), কোথা হতে (অপাদান), কোথায়/কখন (অধিকরণ)।' },
      { key: 'পদ', value: 'বিশেষ্য, বিশেষণ, সর্বনাম, অব্যয়, ক্রিয়া — বাক্যে ব্যবহৃত প্রতিটি শব্দই পদ।' },
    ],
    resources: [
      {
        id: 'bn-sondhi',
        category: 'ব্যাকরণ',
        title: 'সন্ধি বিচ্ছেদ (Sondhi)',
        subtitle: 'স্বর, ব্যঞ্জন ও বিসর্গ সন্ধি',
        summary: 'Rules for joining and splitting sounds with common exam words.',
        quickNote: 'অ/আ + ই/ঈ = এ (নর+ইন্দ্র = নরেন্দ্র), অ/আ + উ/ঊ = ও (সূর্য+উদয় = সূর্যোদয়)।',
        tutorPrompt: 'Teach me Bangla Sondhi (সন্ধি) step by step with rules, common examples, and 3 practice words to split.',
      },
      {
        id: 'bn-shomash',
        category: 'ব্যাকরণ',
        title: 'সমাস (Shomash)',
        subtitle: 'দ্বন্দ্ব, তৎপুরুষ, কর্মধারয় ও বহুব্রীহি',
        summary: 'How compound words are formed and quick clues to identify each type.',
        quickNote: 'পূর্বপদ ও পরপদের অর্থ প্রাধান্য দেখে সমাস চিনুন (দ্বন্দ্বে উভয় পদ, বহুব্রীহিতে তৃতীয় অর্থ)।',
        tutorPrompt: 'Explain Bangla Shomash (সমাস) with a simple comparison table and memory tricks.',
      },
      {
        id: 'bn-karok',
        category: 'ব্যাকরণ',
        title: 'কারক ও বিভক্তি',
        subtitle: 'ক্রিয়ার সাথে নামপদের সম্পর্ক',
        summary: 'Question-word shortcut for identifying all six Karoks quickly.',
        quickNote: 'আগে ক্রিয়াপদ খুঁজে নিন, তারপর কে/কী/দ্বারা/কোথা হতে/কোথায় প্রশ্ন করুন।',
        tutorPrompt: 'Explain Bangla Karok and Bibhakti (কারক ও বিভক্তি) with 6 solved sentence examples.',
      },
      {
        id: 'bn-literature',
        category: 'সাহিত্য',
        title: 'বাংলা সাহিত্যের যুগবিভাগ',
        subtitle: 'প্রাচীন, মধ্য ও আধুনিক যুগ',
        summary: 'Key timelines from Charyapada to modern poetry, novels, and essays.',
        quickNote: 'প্রাচীন (৬৫০–১২০০: চর্যাপদ), মধ্য (১২০১–১৮০০: শ্রীকৃষ্ণকীর্তন, মঙ্গলকাব্য), আধুনিক (১৮০১–বর্তমান)।',
        tutorPrompt: 'Summarize the three eras of Bangla literature and major authors with their landmark works.',
      },
      {
        id: 'bn-spelling',
        category: 'বানান ও ভাষা',
        title: 'ণ-ত্ব ও ষ-ত্ব বিধান',
        subtitle: 'তৎসম শব্দের শুদ্ধ বানান',
        summary: 'When to use ণ instead of ন and ষ instead of স in formal writing.',
        quickNote: 'ঋ, র, ষ এর পর সাধারণত ণ হয় (যেমন: ঋণ, বর্ণ, ভাষণ)। বিদেশি শব্দে ণ-ত্ব বিধান খাটে না।',
        tutorPrompt: 'Explain ণ-ত্ব ও ষ-ত্ব বিধান with clear exceptions and 5 tricky exam spelling pairs.',
      },
      {
        id: 'bn-bagdhara',
        category: 'রচনা ও প্রযোগ',
        title: 'বাগধারা ও এক কথায় প্রকাশ',
        subtitle: 'Idioms and concise expressions',
        summary: 'High-frequency idioms and one-word substitutions for comprehension.',
        quickNote: 'অরণ্যে রোদন (নিষ্ফল আবেদন), ডুমুরের ফুল (অদৃশ্য বস্তু), অকালকুষ্মাণ্ড (অপদার্থ)।',
        tutorPrompt: 'Give me 10 high-frequency Bangla idioms (বাগধারা) with meanings and example sentences.',
      },
    ],
  },
  {
    id: 'english',
    label: 'English',
    nativeLabel: 'Grammar & Vocab',
    tagline: 'Master grammar rules, vocabulary, idioms, reading comprehension, and clear writing.',
    accentBg: 'bg-[#2F9E5D]/10 dark:bg-[#6FCF97]/15',
    accentText: 'text-[#217042] dark:text-[#6FCF97]',
    starterPrompts: [
      'Explain all 12 English tenses with a quick timeline',
      'Teach subject-verb agreement with common traps',
      'Difference between affect/effect and since/for',
      'Give me 8 high-utility vocabulary words with examples',
    ],
    cheatSheetTitle: 'Grammar Quick Reference',
    cheatSheet: [
      { key: 'Since vs For', value: 'Since = starting point (since 2020, since Monday). For = duration (for 3 years, for 2 hours).' },
      { key: 'Conditionals', value: 'Zero (facts), 1st (If + present → will), 2nd (If + past → would), 3rd (If + had V3 → would have V3).' },
      { key: 'Active → Passive', value: 'Object becomes subject + appropriate "be" form + V3 + by + agent.' },
      { key: 'Articles', value: '"a" before consonant sound (a university), "an" before vowel sound (an hour), "the" for specific nouns.' },
    ],
    resources: [
      {
        id: 'en-tenses',
        category: 'Grammar',
        title: 'The 12 Tenses Overview',
        subtitle: 'Past, Present & Future forms',
        summary: 'Structure, signal words, and everyday usage for every verb tense.',
        quickNote: 'Simple (habit/fact), Continuous (in progress), Perfect (completed before a point), Perfect Continuous (duration).',
        tutorPrompt: 'Teach all 12 English tenses cleanly with one formula, signal word, and example sentence each.',
      },
      {
        id: 'en-sva',
        category: 'Grammar',
        title: 'Subject–Verb Agreement',
        subtitle: 'Singular vs plural tricky rules',
        summary: 'Rules for collective nouns, either/or, neither/nor, and prepositional phrases.',
        quickNote: 'With "either…or / neither…nor", the verb agrees with the closest subject.',
        tutorPrompt: 'Teach the top 8 subject-verb agreement rules and test me with 5 tricky examples.',
      },
      {
        id: 'en-prepositions',
        category: 'Usage',
        title: 'Appropriate Prepositions',
        subtitle: 'in / on / at & fixed pairs',
        summary: 'Time/place pyramid plus common verb/adjective + preposition pairs.',
        quickNote: 'AT = exact time/point, ON = days/surfaces, IN = months/years/enclosed spaces.',
        tutorPrompt: 'Explain English prepositions (in/on/at) and list 10 commonly confused appropriate prepositions.',
      },
      {
        id: 'en-voice-narration',
        category: 'Transformation',
        title: 'Voice & Narration',
        subtitle: 'Active/Passive & Direct/Indirect',
        summary: 'Step-by-step pronoun, tense, and time-expression backshifting rules.',
        quickNote: 'In indirect speech: now → then, today → that day, yesterday → the previous day.',
        tutorPrompt: 'Explain Active-Passive Voice and Direct-Indirect Narration conversion rules with clear examples.',
      },
      {
        id: 'en-vocab',
        category: 'Vocabulary',
        title: 'Synonyms, Antonyms & Roots',
        subtitle: 'Latin/Greek word building',
        summary: 'Learn faster by grouping prefixes, suffixes, and core roots.',
        quickNote: 'bene- (good), mal- (bad), chron- (time), dict- (speak), cred- (believe).',
        tutorPrompt: 'Teach 5 powerful Greek/Latin word roots and 3 English words derived from each with sentences.',
      },
      {
        id: 'en-writing',
        category: 'Writing',
        title: 'Clear Paragraph Structure',
        subtitle: 'Topic sentence → support → link',
        summary: 'Build cohesive paragraphs for essays, emails, and summaries.',
        quickNote: 'Use connectors smoothly: However (contrast), Moreover (addition), Therefore (result).',
        tutorPrompt: 'Show me how to write a crisp, high-scoring paragraph with one sample before-and-after revision.',
      },
    ],
  },
  {
    id: 'math',
    label: 'Math',
    nativeLabel: 'গণিত',
    tagline: 'Step-by-step arithmetic, algebra, geometry, shortcuts, and mental calculation drills.',
    accentBg: 'bg-[#1F90B8]/10 dark:bg-[#56CCF2]/15',
    accentText: 'text-[#166D8C] dark:text-[#56CCF2]',
    starterPrompts: [
      'Percentage increase/decrease shortcuts with examples',
      'Solve quadratic equations step by step',
      'Explain ratio, proportion, and partnership problems',
      'Geometry essentials: triangle, circle, and cylinder formulas',
    ],
    cheatSheetTitle: 'Essential Formulas',
    cheatSheet: [
      { key: 'Algebra', value: '(a+b)² = a²+2ab+b² · (a−b)² = a²−2ab+b² · a²−b² = (a+b)(a−b).' },
      { key: 'Percentage', value: '% Change = ((New − Old) / Old) × 100 · Successive: a + b + (ab/100).' },
      { key: 'Interest', value: 'SI = (P×R×T)/100 · CI = P(1 + R/100)ᵀ − P.' },
      { key: 'Geometry', value: 'Triangle = ½bh · Circle = πr², C = 2πr · Cylinder Vol = πr²h.' },
    ],
    resources: [
      {
        id: 'ma-percent',
        category: 'Arithmetic',
        title: 'Percentages & Profit/Loss',
        subtitle: 'Fraction equivalents & shortcuts',
        summary: 'Fast conversions (1/4=25%, 1/3≈33.3%, 1/8=12.5%) for mental math.',
        quickNote: 'Selling at +20% then −20% always loses 4% (20−20−400/100 = −4%).',
        tutorPrompt: 'Teach percentage, profit, and loss shortcuts with 4 solved real-world problems.',
      },
      {
        id: 'ma-ratio',
        category: 'Arithmetic',
        title: 'Ratio, Proportion & Average',
        subtitle: 'Mixing, sharing & weighted means',
        summary: 'Balance ratio terms cleanly and compute combined averages accurately.',
        quickNote: 'Average Speed for equal distances = 2xy / (x + y), not (x+y)/2.',
        tutorPrompt: 'Explain ratio, proportion, and average speed problems with step-by-step solutions.',
      },
      {
        id: 'ma-time-work',
        category: 'Arithmetic',
        title: 'Time, Work & Pipes',
        subtitle: 'LCM efficiency method',
        summary: 'Solve combined work questions quickly without messy fractions.',
        quickNote: 'Set Total Work = LCM of days; Rate = Total Work ÷ Days.',
        tutorPrompt: 'Teach the LCM method for Time & Work and Pipes & Cisterns with 3 examples.',
      },
      {
        id: 'ma-algebra',
        category: 'Algebra',
        title: 'Identities & Quadratic Equations',
        subtitle: 'Factoring & quadratic formula',
        summary: 'Core algebraic identities and solving ax² + bx + c = 0 cleanly.',
        quickNote: 'Sum of roots = −b/a · Product of roots = c/a · Discriminant Δ = b² − 4ac.',
        tutorPrompt: 'Teach algebraic identities and solving quadratic equations by factoring and formula.',
      },
      {
        id: 'ma-geometry',
        category: 'Geometry',
        title: 'Angles, Triangles & Circles',
        subtitle: 'Pythagoras & area/volume rules',
        summary: 'Core Euclidean properties, Pythagorean triples, and mensuration.',
        quickNote: 'Common right triples: (3,4,5), (5,12,13), (8,15,17), (7,24,25).',
        tutorPrompt: 'Summarize the most important triangle and circle geometry rules with worked examples.',
      },
      {
        id: 'ma-series',
        category: 'Number Theory',
        title: 'AP / GP Series & Powers',
        subtitle: 'Sequences & exponent laws',
        summary: 'Sum of first n integers, arithmetic/geometric progressions, and logs.',
        quickNote: '1 + 2 + … + n = n(n+1)/2 · AP nth term = a + (n−1)d.',
        tutorPrompt: 'Explain arithmetic and geometric progressions with simple visual examples and formulas.',
      },
    ],
  },
  {
    id: 'gk',
    label: 'GK',
    nativeLabel: 'সাধারণ জ্ঞান',
    tagline: 'Bangladesh history, world geography, science, constitution, and international affairs.',
    accentBg: 'bg-[#C99B1D]/15 dark:bg-[#F2C94C]/15',
    accentText: 'text-[#8C6A0D] dark:text-[#F2C94C]',
    starterPrompts: [
      'Key milestones of Bangladesh Liberation War (1947–1971)',
      'Major rivers, boundaries, and geography of Bangladesh',
      'Explain UN headquarters and its 6 principal organs',
      'Essential everyday physics, biology, and computer GK',
    ],
    cheatSheetTitle: 'High-Yield Facts',
    cheatSheet: [
      { key: '1952 → 1971', value: 'Language Movement (1952) · Six-Point (1966) · Mass Uprising (1969) · Liberation War (1971).' },
      { key: 'Bangladesh', value: '8 divisions · 64 districts · Area 147,570 sq km · Constitution effective Dec 16, 1972.' },
      { key: 'UN Organs', value: 'General Assembly, Security Council, ECOSOC, Trusteeship Council, ICJ (The Hague), Secretariat.' },
      { key: 'Human Body', value: '206 bones · Normal temp 37°C (98.6°F) · Blood pH ~7.35–7.45 · O− universal donor.' },
    ],
    resources: [
      {
        id: 'gk-bd-history',
        category: 'Bangladesh',
        title: 'History & Liberation War',
        subtitle: '1947–1971 timeline',
        summary: 'Major political movements, dates, and constitutional landmarks.',
        quickNote: 'Feb 21, 1952 (UNESCO Int. Mother Language Day) · Mar 26, 1971 (Independence Day) · Dec 16, 1971 (Victory Day).',
        tutorPrompt: 'Walk me through the key timeline of Bangladesh history from 1952 to 1972 clearly and concisely.',
      },
      {
        id: 'gk-bd-geo',
        category: 'Bangladesh',
        title: 'Geography & River Systems',
        subtitle: 'Padma, Jamuna, Meghna & borders',
        summary: 'Delta geography, Sundarbans, hill tracts, and neighboring borders.',
        quickNote: 'Shares border mostly with India (~4,156 km) and a shorter border with Myanmar (~271 km).',
        tutorPrompt: 'Explain Bangladesh geography, major river networks, and key natural landmarks.',
      },
      {
        id: 'gk-world',
        category: 'International',
        title: 'World Geography & Capitals',
        subtitle: 'Continents, straits & landmarks',
        summary: 'Important straits, canals, capitals, currencies, and international borders.',
        quickNote: 'Suez Canal links Mediterranean & Red Sea · Panama Canal links Atlantic & Pacific.',
        tutorPrompt: 'Teach 10 essential world geography facts including key straits, canals, and mountain ranges.',
      },
      {
        id: 'gk-orgs',
        category: 'International',
        title: 'Global Organizations',
        subtitle: 'UN, WHO, UNESCO, IMF & SAARC',
        summary: 'Founding years, headquarters, and core missions of major institutions.',
        quickNote: 'UN (New York, 1945) · WHO (Geneva) · UNESCO (Paris) · ICJ (The Hague).',
        tutorPrompt: 'Give a crisp summary table of the UN, WHO, UNESCO, World Bank, IMF, and SAARC with HQs and roles.',
      },
      {
        id: 'gk-science',
        category: 'General Science',
        title: 'Everyday Science Basics',
        subtitle: 'Physics, Chemistry & Biology',
        summary: 'Vitamins, blood groups, SI units, gases, and solar system essentials.',
        quickNote: 'Nitrogen ~78%, Oxygen ~21% in air · Light speed ≈ 3×10⁸ m/s.',
        tutorPrompt: 'Teach the top high-yield general science facts covering vitamins, SI units, and human biology.',
      },
      {
        id: 'gk-ict',
        category: 'Tech & ICT',
        title: 'Computing & Internet Essentials',
        subtitle: 'Hardware, networks & abbreviations',
        summary: 'CPU/RAM/ROM, OSI basics, HTTP/HTTPS, DNS, and cybersecurity basics.',
        quickNote: 'RAM = volatile working memory · ROM = non-volatile startup memory · 1 Byte = 8 bits.',
        tutorPrompt: 'Explain essential ICT and computer fundamentals commonly asked in general knowledge tests.',
      },
    ],
  },
];

export function getSubjectConfig(subject: TutorSubject): SubjectConfig {
  return TUTOR_SUBJECTS.find((s) => s.id === subject) || TUTOR_SUBJECTS[0];
}
