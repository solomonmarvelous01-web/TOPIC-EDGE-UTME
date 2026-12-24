import { StudyLesson } from '../../types';

const TS = 1735689600000;

export const ENGLISH_LESSONS: StudyLesson[] = [
  {
    topicId: 'eng-comprehension',
    subjectId: 'english',
    topicName: 'Comprehension',
    chapterTitle: 'Reading Comprehension Mastery',
    subtitle: 'How to read passages calmly, spot main ideas, and infer hidden meaning.',
    estimatedReadMinutes: 3,
    introduction:
      'Comprehension carries heavy marks in UTME English. You do not need to memorize rare words—just read for the writer’s main point, tone, and exact evidence.',
    sections: [
      {
        heading: 'Smart Passage Strategy',
        content:
          'Follow a steady three-step habit instead of rushing.',
        keyPoints: [
          'Read the passage once quickly to catch the topic and writer’s attitude.',
          'Read each question carefully and return to the exact paragraph where the answer sits.',
          'Watch out for words like EXCEPT, NOT, BEST, and MOST LIKELY.',
          'Judge tone from word choice: supportive, critical, sarcastic, neutral, or warning.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Main Idea', meaning: 'The single central message the whole passage supports.' },
      { term: 'Inference', meaning: 'A logical conclusion drawn from hints rather than stated word-for-word.' },
      { term: 'Tone', meaning: 'The writer’s emotional attitude toward the subject.' },
    ],
    realWorldExamples: [
      'A paragraph calling traffic "a daily theft of productive hours" signals a frustrated, critical tone.',
    ],
    memoryTips: [
      'Avoid picking an answer just because it repeats a familiar word—check the full meaning inside the passage.',
    ],
    chapterSummary:
      'Base every comprehension answer strictly on the passage’s evidence, main idea, and writer tone.',
    generatedAt: TS,
  },
  {
    topicId: 'eng-concord',
    subjectId: 'english',
    topicName: 'Grammar & Concord',
    chapterTitle: 'Subject–Verb Agreement (Concord)',
    subtitle: 'Simple rules ensuring your subject and verb always match cleanly.',
    estimatedReadMinutes: 4,
    introduction:
      'Concord means agreement: a singular subject takes a singular verb, and a plural subject takes a plural verb. Mastering five tricky patterns removes most grammar traps.',
    sections: [
      {
        heading: 'Five Golden Concord Rules',
        content:
          'Ignore extra words placed between the subject and the verb.',
        keyPoints: [
          'Each, every, everyone, nobody, neither, either → always take a SINGULAR verb (Everyone IS here).',
          'Along with, as well as, together with, including → ignore them; follow the FIRST subject (The teacher, along with his pupils, IS coming).',
          'Either…or / Neither…nor → the verb agrees with the NEARER subject.',
          'A number of → plural verb; The number of → singular verb.',
          'Time, distance, money seen as one total → singular verb (Ten thousand naira IS enough).',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Concord', meaning: 'Grammatical match between a subject and its verb in number.' },
      { term: 'Collective Noun', meaning: 'A group word like team or committee—singular when acting as one unit.' },
    ],
    realWorldExamples: [
      'Correct: "Neither the coach nor the players are late." (Players is nearer, so use "are".)',
    ],
    memoryTips: [
      'Present-tense singular verbs usually end in -s (he runs, she writes, it works).',
    ],
    chapterSummary:
      'Find the true subject first, apply proximity for either/or, and keep each/every/everyone strictly singular.',
    generatedAt: TS,
  },
  {
    topicId: 'eng-lexis',
    subjectId: 'english',
    topicName: 'Lexis and Structure',
    chapterTitle: 'Lexis, Structure & Prepositions',
    subtitle: 'Common prepositions, tenses, question tags, and exact word patterns.',
    estimatedReadMinutes: 4,
    introduction:
      'Lexis and Structure tests everyday correct English—tenses, prepositions, pronouns, and sentence flow.',
    sections: [
      {
        heading: 'High-Frequency Patterns',
        content:
          'Notice the exact partner words English expects.',
        keyPoints: [
          'Question tags flip polarity: Positive statement → negative tag (He came, didn’t he?); Negative → positive (She won’t go, will she?).',
          'Common fixed prepositions: congratulate ON, accuse OF, comply WITH, prefer X TO Y, look forward TO + -ing.',
          'Conditional patterns: If he studies, he will pass. If he studied, he would pass. If he had studied, he would have passed.',
          'Uncountable nouns (information, advice, luggage, furniture, equipment) NEVER take plural -s.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Question Tag', meaning: 'A short closing question confirming a statement.' },
      { term: 'Uncountable Noun', meaning: 'Noun measured as a mass rather than individual counted items (use "a piece of advice").' },
    ],
    realWorldExamples: [
      'Say "I look forward to seeing you" (NOT "to see you"), and "I prefer rice to beans" (NOT "than beans").',
    ],
    memoryTips: [
      'After "it is high time" or "it is time", use the past tense verb (It is high time we left).',
    ],
    chapterSummary:
      'Lock in fixed prepositions, uncountable nouns, conditional pairs, and flipped question tags for steady structure marks.',
    generatedAt: TS,
  },
  {
    topicId: 'eng-synonyms',
    subjectId: 'english',
    topicName: 'Synonyms',
    chapterTitle: 'Nearest in Meaning (Synonyms)',
    subtitle: 'Using sentence context to pick the closest meaning without guessing.',
    estimatedReadMinutes: 3,
    introduction:
      'A synonym shares nearly the same meaning as another word inside a specific sentence. Context always guides the exact choice.',
    sections: [
      {
        heading: 'Context Strategy',
        content:
          'Never judge an underlined word in isolation.',
        keyPoints: [
          'Read the whole sentence and replace the underlined word mentally with each option.',
          'Match part of speech: a noun replaces a noun; a verb replaces a verb; an adjective replaces an adjective.',
          'Check positive vs negative feeling (tone) to drop wrong options fast.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Synonym', meaning: 'A word with nearly the same meaning in that sentence.' },
      { term: 'Context Clues', meaning: 'Nearby words that hint at an unfamiliar word’s meaning.' },
    ],
    realWorldExamples: [
      'In "The speaker was candid about the delay," candid means frank or honest—not rude.',
    ],
    memoryTips: [
      'Always test your chosen option inside the original sentence to hear if it reads naturally.',
    ],
    chapterSummary:
      'Use sentence clues, tone, and matching word class to choose the true nearest-in-meaning option.',
    generatedAt: TS,
  },
  {
    topicId: 'eng-antonyms',
    subjectId: 'english',
    topicName: 'Antonyms',
    chapterTitle: 'Opposite in Meaning (Antonyms)',
    subtitle: 'Finding the exact contrasting word accurately inside context.',
    estimatedReadMinutes: 3,
    introduction:
      'Antonyms test true opposites—often flipped subtly by a contrast word like "but", "although", or "instead of".',
    sections: [
      {
        heading: 'How to Spot the Exact Opposite',
        content:
          'First find the plain meaning of the underlined word, then pick its opposite.',
        keyPoints: [
          'Spot contrast signals: "though", "whereas", "while", "however", "rather than".',
          'Watch prefixes that flip meaning: un-, in-, im-, dis-, il-, non-.',
          'Keep the same part of speech and strength (e.g., tiny ↔ huge, praise ↔ condemn).',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Antonym', meaning: 'A word meaning the opposite of another word.' },
      { term: 'Prefix', meaning: 'Letters added before a root word that often change or reverse its meaning.' },
    ],
    realWorldExamples: [
      'In "The manager was frugal while his deputy was ___," the exact opposite of frugal (economical) is extravagant.',
    ],
    memoryTips: [
      'Double-check the question direction so you don’t accidentally pick a synonym instead of an opposite!',
    ],
    chapterSummary:
      'Define the word first, confirm the question asks for opposite meaning, and match tone and grammar.',
    generatedAt: TS,
  },
  {
    topicId: 'eng-idioms',
    subjectId: 'english',
    topicName: 'Idioms',
    chapterTitle: 'Idioms & Everyday Expressions',
    subtitle: 'Understanding expressions whose real meaning differs from the literal words.',
    estimatedReadMinutes: 3,
    introduction:
      'An idiom says one thing with everyday words but means something completely different—like "spill the beans" meaning to reveal a secret.',
    sections: [
      {
        heading: 'Common Useful Idioms',
        content:
          'Learn idioms by everyday meaning rather than literal words.',
        keyPoints: [
          'Beat about the bush → avoid getting to the main point.',
          'Once in a blue moon → very rarely.',
          'At loggerheads → strongly disagreeing.',
          'Bite off more than one can chew → take on more work than one can handle.',
          'Throw in the towel → give up.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Idiom', meaning: 'A fixed phrase whose meaning cannot be guessed literally from individual words.' },
    ],
    realWorldExamples: [
      '"He passed the exam with flying colours" means he passed brilliantly with high marks.',
    ],
    memoryTips: [
      'Immediately cross out any option that sounds too literal (e.g., actual beans or real towels).',
    ],
    chapterSummary:
      'Focus on the figurative meaning of idioms inside the sentence and eliminate literal traps.',
    generatedAt: TS,
  },
  {
    topicId: 'eng-oral',
    subjectId: 'english',
    topicName: 'Oral English & Phonetics',
    chapterTitle: 'Oral English: Vowel & Consonant Sounds',
    subtitle: 'Listening to how letters actually sound—not just how they are spelled.',
    estimatedReadMinutes: 4,
    introduction:
      'English spelling can mislead you (look at "ough" in tough, through, though). Oral English tests the real spoken sound inside your mouth.',
    sections: [
      {
        heading: 'Key Sound Contrasts',
        content:
          'Say words quietly to yourself to hear length and vibration.',
        keyPoints: [
          'Short vs long vowels: /ɪ/ (sit, bin) vs /iː/ (seat, bean); /ʊ/ (full, pull) vs /uː/ (fool, pool).',
          'Silent letters: k in knee, b in comb/debt, w in write, h in honest, p in psychology.',
          'Voiced vs voiceless pairs: /b–p/, /d–t/, /g–k/, /v–f/, /z–s/. Put fingers on your throat—voiced sounds vibrate!',
          'Plural -s/-ed rule: after voiceless sound → /s/ or /t/ (catS, walkED); after voiced → /z/ or /d/.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Diphthong', meaning: 'Two vowel sounds gliding smoothly into one syllable (e.g., /aɪ/ in time, /eɪ/ in day).' },
      { term: 'Voiced Sound', meaning: 'Sound made while your vocal cords vibrate (like /z/, /v/, /b/).' },
    ],
    realWorldExamples: [
      '"Physics" and "tough" both carry the /f/ sound even though neither uses the letter f.',
    ],
    memoryTips: [
      'Trust the sound in your throat and ear, NEVER the spelling alone.',
    ],
    chapterSummary:
      'Match words strictly by spoken vowel length, voicing, and silent letters rather than spelling.',
    generatedAt: TS,
  },
  {
    topicId: 'eng-stress',
    subjectId: 'english',
    topicName: 'Stress and Intonation',
    chapterTitle: 'Word Stress, Emphatic Stress & Intonation',
    subtitle: 'Finding the strongest beat in words and sentences.',
    estimatedReadMinutes: 3,
    introduction:
      'Stress places extra force and pitch on one syllable of a word (like TA-ble) or one important word of a sentence to change the meaning.',
    sections: [
      {
        heading: 'Quick Word Stress Rules',
        content:
          'Suffixes often tell you exactly where the main beat lands.',
        keyPoints: [
          '-tion, -sion, -ic, -ical → stress the syllable just BEFORE the suffix (e-du-CA-tion, e-co-NO-mic).',
          '-ee, -eer, -oo → stress the suffix itself (em-ploy-EE, en-gi-NEER).',
          'Two-syllable Noun/Verb pairs: NOUN stresses 1st (RE-cord, PRO-ject); VERB stresses 2nd (re-CORD, pro-JECT).',
          'Emphatic stress: the capital-letter word is what the question DISAGREES with and replaces.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Syllable Stress', meaning: 'Speaking one beat of a word louder, longer, and higher.' },
      { term: 'Emphatic Stress', meaning: 'Highlighting one word in a sentence to answer or correct a specific question.' },
    ],
    realWorldExamples: [
      'Sentence: "John bought a NEW car." → Best question: "Did John buy an old car?" (it replaces NEW).',
    ],
    memoryTips: [
      'For emphatic stress, pick the ONLY option that does NOT contain the capitalized word.',
    ],
    chapterSummary:
      'Use suffix rules for word stress, remember Noun-first vs Verb-second, and drop the capitalized word for emphatic stress.',
    generatedAt: TS,
  },
  {
    topicId: 'eng-registers',
    subjectId: 'english',
    topicName: 'Registers',
    chapterTitle: 'Vocabulary of Fields (Registers)',
    subtitle: 'Picking the exact word belonging to medicine, law, banking, agriculture, and sports.',
    estimatedReadMinutes: 3,
    introduction:
      'Every profession uses its own family of words—called a register. A doctor diagnoses a patient while a judge passes a sentence.',
    sections: [
      {
        heading: 'Common Exam Fields',
        content:
          'Read the passage topic first so you stay inside that profession’s vocabulary.',
        keyPoints: [
          'Medicine: ward, diagnosis, prescription, surgeon, dosage, theatre.',
          'Law: plaintiff, defendant, verdict, jury, appeal, bail, magistrate.',
          'Banking/Commerce: ledger, overdraft, dividend, interest, collateral, cashier.',
          'Agriculture: irrigation, humus, fertilizer, plough, harvest, weeding.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Register', meaning: 'Specialized words normally used in a particular field, job, or setting.' },
    ],
    realWorldExamples: [
      'A bank lends money with collateral and charges interest; a court hears evidence and gives a verdict.',
    ],
    memoryTips: [
      'Match both field AND grammar form (plural, tense, preposition) for every blank.',
    ],
    chapterSummary:
      'Stay locked to the passage’s professional field to pick natural, accurate register words.',
    generatedAt: TS,
  },
  {
    topicId: 'eng-interpretation',
    subjectId: 'english',
    topicName: 'Sentence Interpretation',
    chapterTitle: 'Sentence Interpretation',
    subtitle: 'Choosing the plain-English meaning hidden inside tricky sentences.',
    estimatedReadMinutes: 3,
    introduction:
      'Sentence interpretation turns an idiomatic, ironic, or indirect statement into its clearest plain meaning.',
    sections: [
      {
        heading: 'How to Decode Fast',
        content:
          'Break down qualifiers that narrow the true meaning.',
        keyPoints: [
          'Watch small words like "only", "hardly", "scarcely", "never", and "too…to" (too tired to walk = could not walk).',
          'Conditional regrets: "If I had known, I would have stayed" means I did NOT know and I did NOT stay.',
          'Paraphrase the idea in your own everyday words before glancing at options.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Paraphrase', meaning: 'Restating the exact same meaning using simpler, clearer words.' },
    ],
    realWorldExamples: [
      '"He barely escaped" means he escaped only narrowly—with very little margin.',
    ],
    memoryTips: [
      'Watch out for "hardly" and "scarcely"—they already carry a NEGATIVE meaning!',
    ],
    chapterSummary:
      'Spot negative limiters like hardly/too…to and translate every sentence into plain English before picking.',
    generatedAt: TS,
  },
];
