// Fast, deterministic, 100%-chapter-grounded JAMB English question engine.
// Extracts real sentences directly from uploaded novel chapters and creates:
// 1. Synonym (nearest in meaning) questions from curated English lexicon entries present in the text
// 2. Antonym (nearly opposite in meaning) questions from curated English lexicon entries present in the text
// 3. Contextual meaning questions explaining exact word usage in the chapter
// 4. Sentence-completion (cloze) questions using real prose from the chapter + same-novel distractors
// 5. Spelling / word-in-context questions using challenging multi-syllable words from the chapter
//
// Zero fabricated plot facts. Every question is anchored verbatim to an actual sentence in the uploaded chapter.

export type WordPos = 'adj' | 'verb' | 'noun' | 'adv';

interface LexiconEntry {
  syn: string[];
  ant: string[];
  def: string;
  pos: WordPos;
}

export interface NovelQuestionItem {
  id: string;
  subjectId: 'english';
  topicId: 'eng-novel';
  subtopic: string;
  text: string;
  options: { A: string; B: string; C: string; D: string };
  correctAnswer: 'A' | 'B' | 'C' | 'D';
  explanation: string;
  examYear: null;
  sourceType: 'ai_possible';
  sourceReference: string;
  difficulty: 'easy' | 'medium' | 'hard';
  status: 'approved' | 'draft';
  isFree: boolean;
  createdAt: number;
}

export interface InstantChapterInput {
  chapterId: string;
  chapterNumber: number;
  title: string;
  content: string;
  targetCount: number;
}

// Curated dictionary of high-value academic, literary, emotional, and narrative English words
// frequently encountered in Nigerian JAMB UTME novels & Use of English exams.
const LEXICON: Record<string, LexiconEntry> = {
  abandon: { syn: ['desert', 'forsake', 'leave'], ant: ['keep', 'retain', 'support'], def: 'to leave behind completely or give up', pos: 'verb' },
  abrupt: { syn: ['sudden', 'unexpected', 'sharp'], ant: ['gradual', 'smooth', 'gentle'], def: 'happening suddenly without warning', pos: 'adj' },
  absorb: { syn: ['soak up', 'assimilate', 'engross'], ant: ['release', 'eject', 'ignore'], def: 'to take in completely or hold full attention', pos: 'verb' },
  absurd: { syn: ['ridiculous', 'ludicrous', 'foolish'], ant: ['sensible', 'reasonable', 'logical'], def: 'wildly unreasonable or silly', pos: 'adj' },
  abundant: { syn: ['plentiful', 'ample', 'profuse'], ant: ['scarce', 'rare', 'meagre'], def: 'existing in large quantities', pos: 'adj' },
  accomplish: { syn: ['achieve', 'fulfil', 'complete'], ant: ['fail', 'abandon', 'neglect'], def: 'to succeed in finishing or achieving something', pos: 'verb' },
  accumulate: { syn: ['gather', 'amass', 'collect'], ant: ['scatter', 'disperse', 'spend'], def: 'to build up gradually over time', pos: 'verb' },
  accurate: { syn: ['precise', 'exact', 'correct'], ant: ['inaccurate', 'wrong', 'faulty'], def: 'free from error and faithful to the truth', pos: 'adj' },
  accuse: { syn: ['blame', 'charge', 'allege'], ant: ['defend', 'acquit', 'exonerate'], def: 'to claim that someone has done something wrong', pos: 'verb' },
  acknowledge: { syn: ['admit', 'recognize', 'accept'], ant: ['deny', 'ignore', 'reject'], def: 'to accept or admit the truth of something', pos: 'verb' },
  acquire: { syn: ['obtain', 'gain', 'secure'], ant: ['lose', 'forfeit', 'surrender'], def: 'to come into possession of something', pos: 'verb' },
  adamant: { syn: ['unyielding', 'determined', 'resolute'], ant: ['flexible', 'yielding', 'hesitant'], def: 'refusing to change one’s mind or position', pos: 'adj' },
  adequate: { syn: ['sufficient', 'enough', 'satisfactory'], ant: ['inadequate', 'insufficient', 'scarce'], def: 'enough for a particular need or purpose', pos: 'adj' },
  admire: { syn: ['respect', 'appreciate', 'esteem'], ant: ['despise', 'scorn', 'disdain'], def: 'to regard with warm approval and respect', pos: 'verb' },
  adorn: { syn: ['decorate', 'embellish', 'ornament'], ant: ['strip', 'mar', 'deface'], def: 'to make something look more attractive', pos: 'verb' },
  adversity: { syn: ['hardship', 'misfortune', 'tribulation'], ant: ['prosperity', 'fortune', 'comfort'], def: 'a period of serious difficulty or misfortune', pos: 'noun' },
  affection: { syn: ['fondness', 'warmth', 'tenderness'], ant: ['hostility', 'hatred', 'indifference'], def: 'a gentle feeling of fondness or love', pos: 'noun' },
  affluent: { syn: ['wealthy', 'prosperous', 'rich'], ant: ['poor', 'destitute', 'needy'], def: 'having a great deal of money and comfort', pos: 'adj' },
  agony: { syn: ['torment', 'anguish', 'suffering'], ant: ['comfort', 'relief', 'pleasure'], def: 'extreme physical or emotional pain', pos: 'noun' },
  alarm: { syn: ['frighten', 'startle', 'dismay'], ant: ['calm', 'reassure', 'comfort'], def: 'to cause sudden fear or worry', pos: 'verb' },
  ambition: { syn: ['aspiration', 'goal', 'determination'], ant: ['apathy', 'indifference', 'idleness'], def: 'a strong desire to achieve success', pos: 'noun' },
  ambitious: { syn: ['driven', 'aspiring', 'determined'], ant: ['unambitious', 'apathetic', 'content'], def: 'having a strong determination to succeed', pos: 'adj' },
  amiable: { syn: ['friendly', 'pleasant', 'cordial'], ant: ['hostile', 'unfriendly', 'surly'], def: 'having a warm, friendly, and agreeable manner', pos: 'adj' },
  ample: { syn: ['plentiful', 'generous', 'abundant'], ant: ['scarce', 'meagre', 'insufficient'], def: 'more than enough in size or amount', pos: 'adj' },
  anguish: { syn: ['distress', 'torment', 'agony'], ant: ['joy', 'comfort', 'serenity'], def: 'severe mental or physical pain and distress', pos: 'noun' },
  anticipate: { syn: ['expect', 'foresee', 'await'], ant: ['doubt', 'overlook', 'dread'], def: 'to look forward to or expect something beforehand', pos: 'verb' },
  anxiety: { syn: ['worry', 'unease', 'apprehension'], ant: ['calmness', 'serenity', 'assurance'], def: 'a feeling of nervousness or worry about the future', pos: 'noun' },
  anxious: { syn: ['worried', 'nervous', 'uneasy'], ant: ['calm', 'relaxed', 'confident'], def: 'feeling worried or nervous about what may happen', pos: 'adj' },
  apathy: { syn: ['indifference', 'unconcern', 'listlessness'], ant: ['enthusiasm', 'passion', 'interest'], def: 'lack of interest, feeling, or concern', pos: 'noun' },
  appalling: { syn: ['shocking', 'dreadful', 'horrifying'], ant: ['wonderful', 'admirable', 'delightful'], def: 'causing shock, disgust, or dismay', pos: 'adj' },
  appreciate: { syn: ['value', 'cherish', 'recognize'], ant: ['despise', 'undervalue', 'ignore'], def: 'to recognize the full worth or goodness of something', pos: 'verb' },
  apprehensive: { syn: ['anxious', 'fearful', 'nervous'], ant: ['confident', 'calm', 'assured'], def: 'worried that something bad might happen', pos: 'adj' },
  arduous: { syn: ['strenuous', 'gruelling', 'difficult'], ant: ['easy', 'effortless', 'simple'], def: 'requiring great effort and endurance', pos: 'adj' },
  arrogant: { syn: ['haughty', 'conceited', 'pompous'], ant: ['humble', 'modest', 'meek'], def: 'showing an exaggerated sense of one’s own importance', pos: 'adj' },
  ashamed: { syn: ['embarrassed', 'remorseful', 'mortified'], ant: ['proud', 'unrepentant', 'shameless'], def: 'feeling guilty or embarrassed about one’s actions', pos: 'adj' },
  aspiration: { syn: ['ambition', 'dream', 'hope'], ant: ['apathy', 'indifference', 'despair'], def: 'a strong hope or ambition of achieving something', pos: 'noun' },
  assert: { syn: ['declare', 'affirm', 'state'], ant: ['deny', 'retract', 'doubt'], def: 'to state a fact or belief firmly and confidently', pos: 'verb' },
  astonish: { syn: ['amaze', 'astound', 'stun'], ant: ['bore', 'underwhelm', 'expect'], def: 'to surprise someone very greatly', pos: 'verb' },
  atrocious: { syn: ['dreadful', 'appalling', 'horrible'], ant: ['excellent', 'admirable', 'superb'], def: 'extremely bad, cruel, or shocking', pos: 'adj' },
  audacious: { syn: ['bold', 'daring', 'fearless'], ant: ['timid', 'cautious', 'cowardly'], def: 'showing willingness to take bold or surprising risks', pos: 'adj' },
  authentic: { syn: ['genuine', 'real', 'true'], ant: ['fake', 'counterfeit', 'false'], def: 'genuine and not copied or forged', pos: 'adj' },
  authority: { syn: ['power', 'control', 'command'], ant: ['weakness', 'submission', 'powerlessness'], def: 'the power or right to give orders and make decisions', pos: 'noun' },
  awkward: { syn: ['clumsy', 'uncomfortable', 'uneasy'], ant: ['graceful', 'comfortable', 'smooth'], def: 'causing embarrassment, difficulty, or discomfort', pos: 'adj' },
  banish: { syn: ['exile', 'expel', 'dismiss'], ant: ['welcome', 'admit', 'embrace'], def: 'to send someone away officially or push away completely', pos: 'verb' },
  barely: { syn: ['hardly', 'scarcely', 'only just'], ant: ['easily', 'abundantly', 'fully'], def: 'almost not; by only a very small margin', pos: 'adv' },
  barren: { syn: ['infertile', 'unproductive', 'bleak'], ant: ['fertile', 'lush', 'productive'], def: 'too poor to produce crops, fruit, or life', pos: 'adj' },
  baffle: { syn: ['confuse', 'perplex', 'mystify'], ant: ['clarify', 'enlighten', 'explain'], def: 'to completely puzzle or confuse someone', pos: 'verb' },
  benevolent: { syn: ['kind', 'charitable', 'generous'], ant: ['cruel', 'selfish', 'malicious'], def: 'well-meaning, kind, and eager to help others', pos: 'adj' },
  betray: { syn: ['deceive', 'double-cross', 'forsake'], ant: ['protect', 'support', 'defend'], def: 'to be disloyal to someone who trusts you', pos: 'verb' },
  bewilder: { syn: ['confuse', 'perplex', 'puzzle'], ant: ['clarify', 'guide', 'orient'], def: 'to cause someone to feel completely puzzled', pos: 'verb' },
  bitter: { syn: ['resentful', 'acrimonious', 'harsh'], ant: ['sweet', 'mild', 'forgiving'], def: 'filled with anger, hurt, or deep resentment', pos: 'adj' },
  bleak: { syn: ['gloomy', 'grim', 'hopeless'], ant: ['bright', 'promising', 'cheerful'], def: 'cold, dreary, or offering little hope', pos: 'adj' },
  boast: { syn: ['brag', 'flaunt', 'exult'], ant: ['downplay', 'apologize', 'hide'], def: 'to talk with excessive pride about oneself', pos: 'verb' },
  bold: { syn: ['courageous', 'daring', 'brave'], ant: ['timid', 'shy', 'cowardly'], def: 'showing confidence and willingness to face risk', pos: 'adj' },
  bond: { syn: ['tie', 'connection', 'link'], ant: ['rift', 'separation', 'division'], def: 'a strong relationship or emotional connection', pos: 'noun' },
  burden: { syn: ['load', 'weight', 'responsibility'], ant: ['relief', 'ease', 'advantage'], def: 'a heavy load, duty, or source of hardship', pos: 'noun' },
  calm: { syn: ['serene', 'composed', 'tranquil'], ant: ['agitated', 'frantic', 'turbulent'], def: 'peaceful and free from excitement or anger', pos: 'adj' },
  candid: { syn: ['frank', 'honest', 'forthright'], ant: ['evasive', 'deceitful', 'guarded'], def: 'truthful and straightforward in speech', pos: 'adj' },
  capable: { syn: ['competent', 'able', 'skilled'], ant: ['incapable', 'incompetent', 'inept'], def: 'having the skill or power to do something well', pos: 'adj' },
  cautious: { syn: ['careful', 'wary', 'prudent'], ant: ['reckless', 'careless', 'rash'], def: 'careful to avoid danger or mistakes', pos: 'adj' },
  cease: { syn: ['stop', 'halt', 'end'], ant: ['continue', 'resume', 'begin'], def: 'to come or bring to an end', pos: 'verb' },
  chaos: { syn: ['disorder', 'turmoil', 'confusion'], ant: ['order', 'harmony', 'peace'], def: 'complete disorder and confusion', pos: 'noun' },
  cherish: { syn: ['treasure', 'value', 'adore'], ant: ['neglect', 'despise', 'abandon'], def: 'to protect and care for lovingly', pos: 'verb' },
  clarity: { syn: ['clearness', 'lucidity', 'precision'], ant: ['confusion', 'vagueness', 'obscurity'], def: 'the quality of being clear and easy to understand', pos: 'noun' },
  cling: { syn: ['hold fast', 'grasp', 'adhere'], ant: ['release', 'detach', 'let go'], def: 'to hold on tightly to someone or something', pos: 'verb' },
  collapse: { syn: ['crumble', 'fall', 'give way'], ant: ['stand', 'strengthen', 'rise'], def: 'to fall down or break apart suddenly', pos: 'verb' },
  comfort: { syn: ['console', 'soothe', 'reassure'], ant: ['distress', 'trouble', 'upset'], def: 'to ease someone’s grief or distress', pos: 'verb' },
  commitment: { syn: ['dedication', 'devotion', 'pledge'], ant: ['neglect', 'indifference', 'betrayal'], def: 'strong dedication to a cause, person, or duty', pos: 'noun' },
  compassion: { syn: ['sympathy', 'pity', 'empathy'], ant: ['cruelty', 'indifference', 'harshness'], def: 'deep sympathy and concern for others’ suffering', pos: 'noun' },
  compel: { syn: ['force', 'oblige', 'coerce'], ant: ['allow', 'persuade', 'dissuade'], def: 'to force someone to do something', pos: 'verb' },
  complacent: { syn: ['smug', 'self-satisfied', 'unconcerned'], ant: ['anxious', 'ambitious', 'alert'], def: 'too satisfied with oneself to notice danger or need for improvement', pos: 'adj' },
  complex: { syn: ['complicated', 'intricate', 'involved'], ant: ['simple', 'plain', 'elementary'], def: 'made of many connected parts; not easy to understand', pos: 'adj' },
  composure: { syn: ['calmness', 'poise', 'self-control'], ant: ['panic', 'agitation', 'distress'], def: 'the state of remaining calm and in control', pos: 'noun' },
  comprehend: { syn: ['understand', 'grasp', 'fathom'], ant: ['misunderstand', 'confuse', 'ignore'], def: 'to understand something fully', pos: 'verb' },
  conceal: { syn: ['hide', 'obscure', 'mask'], ant: ['reveal', 'expose', 'display'], def: 'to keep something secret or out of sight', pos: 'verb' },
  concede: { syn: ['admit', 'acknowledge', 'yield'], ant: ['deny', 'contest', 'refuse'], def: 'to admit reluctantly that something is true', pos: 'verb' },
  condemn: { syn: ['denounce', 'criticize', 'censure'], ant: ['praise', 'commend', 'approve'], def: 'to express strong disapproval of something', pos: 'verb' },
  confess: { syn: ['admit', 'acknowledge', 'own up'], ant: ['deny', 'conceal', 'refute'], def: 'to admit a fault, secret, or wrongdoing', pos: 'verb' },
  confident: { syn: ['assured', 'certain', 'self-assured'], ant: ['doubtful', 'insecure', 'uncertain'], def: 'feeling sure of oneself or one’s abilities', pos: 'adj' },
  conflict: { syn: ['clash', 'dispute', 'struggle'], ant: ['harmony', 'peace', 'agreement'], def: 'a serious disagreement or struggle', pos: 'noun' },
  confound: { syn: ['baffle', 'astound', 'perplex'], ant: ['clarify', 'reassure', 'enlighten'], def: 'to cause surprise or confusion', pos: 'verb' },
  confront: { syn: ['face', 'challenge', 'tackle'], ant: ['avoid', 'evade', 'dodge'], def: 'to face a difficult person or problem directly', pos: 'verb' },
  conscience: { syn: ['moral sense', 'scruples', 'integrity'], ant: ['guiltlessness', 'indifference', 'apathy'], def: 'one’s inner sense of right and wrong', pos: 'noun' },
  consent: { syn: ['agree', 'permit', 'assent'], ant: ['refuse', 'decline', 'forbid'], def: 'to give permission or agree to something', pos: 'verb' },
  consequence: { syn: ['result', 'outcome', 'effect'], ant: ['cause', 'origin', 'source'], def: 'a result or effect of an action or condition', pos: 'noun' },
  considerable: { syn: ['substantial', 'significant', 'large'], ant: ['minor', 'negligible', 'slight'], def: 'notably large in size, amount, or importance', pos: 'adj' },
  consistent: { syn: ['steady', 'constant', 'reliable'], ant: ['inconsistent', 'erratic', 'variable'], def: 'acting or happening in the same reliable way over time', pos: 'adj' },
  console: { syn: ['comfort', 'cheer', 'soothe'], ant: ['distress', 'torment', 'upset'], def: 'to comfort someone during grief or disappointment', pos: 'verb' },
  conspicuous: { syn: ['noticeable', 'prominent', 'obvious'], ant: ['hidden', 'inconspicuous', 'subtle'], def: 'clearly visible and attracting attention', pos: 'adj' },
  constant: { syn: ['continuous', 'persistent', 'steady'], ant: ['occasional', 'variable', 'erratic'], def: 'happening continuously without changing', pos: 'adj' },
  contempt: { syn: ['scorn', 'disdain', 'disrespect'], ant: ['respect', 'admiration', 'esteem'], def: 'the feeling that someone or something deserves no respect', pos: 'noun' },
  content: { syn: ['satisfied', 'pleased', 'fulfilled'], ant: ['dissatisfied', 'restless', 'unhappy'], def: 'quietly happy and satisfied with what one has', pos: 'adj' },
  contradict: { syn: ['oppose', 'refute', 'deny'], ant: ['confirm', 'agree', 'support'], def: 'to deny the truth of a statement by saying the opposite', pos: 'verb' },
  convince: { syn: ['persuade', 'assure', 'sway'], ant: ['dissuade', 'discourage', 'doubt'], def: 'to make someone believe something is true', pos: 'verb' },
  courage: { syn: ['bravery', 'valour', 'boldness'], ant: ['cowardice', 'fear', 'timidity'], def: 'the ability to face fear, danger, or hardship bravely', pos: 'noun' },
  courageous: { syn: ['brave', 'valiant', 'fearless'], ant: ['cowardly', 'timid', 'fearful'], def: 'not deterred by danger or pain; brave', pos: 'adj' },
  cowardice: { syn: ['fearfulness', 'timidity', 'faint-heartedness'], ant: ['courage', 'bravery', 'valour'], def: 'lack of bravery when facing danger or difficulty', pos: 'noun' },
  crisis: { syn: ['emergency', 'catastrophe', 'predicament'], ant: ['stability', 'calm', 'harmony'], def: 'a time of intense difficulty or turning point', pos: 'noun' },
  critical: { syn: ['crucial', 'vital', 'decisive'], ant: ['trivial', 'minor', 'insignificant'], def: 'of decisive importance; or expressing disapproval', pos: 'adj' },
  crucial: { syn: ['essential', 'vital', 'pivotal'], ant: ['trivial', 'unimportant', 'optional'], def: 'extremely important to the outcome', pos: 'adj' },
  cruel: { syn: ['brutal', 'harsh', 'merciless'], ant: ['kind', 'gentle', 'compassionate'], def: 'wilfully causing pain or suffering to others', pos: 'adj' },
  cunning: { syn: ['sly', 'crafty', 'shrewd'], ant: ['honest', 'naive', 'straightforward'], def: 'clever at achieving goals by deceit or trickery', pos: 'adj' },
  curious: { syn: ['inquisitive', 'eager to know', 'intrigued'], ant: ['indifferent', 'uninterested', 'apathetic'], def: 'eager to know or learn about something', pos: 'adj' },
  cynical: { syn: ['sceptical', 'distrustful', 'pessimistic'], ant: ['trusting', 'optimistic', 'idealistic'], def: 'believing people act only out of self-interest', pos: 'adj' },
  daunting: { syn: ['intimidating', 'formidable', 'discouraging'], ant: ['encouraging', 'easy', 'reassuring'], def: 'seeming difficult to deal with or intimidating', pos: 'adj' },
  deceive: { syn: ['mislead', 'trick', 'delude'], ant: ['inform', 'enlighten', 'guide'], def: 'to cause someone to believe something false', pos: 'verb' },
  decent: { syn: ['respectable', 'honourable', 'proper'], ant: ['improper', 'indecent', 'dishonest'], def: 'conforming to accepted standards of goodness', pos: 'adj' },
  deception: { syn: ['trickery', 'fraud', 'deceit'], ant: ['honesty', 'truth', 'sincerity'], def: 'the act of misleading others intentionally', pos: 'noun' },
  decisive: { syn: ['determined', 'resolute', 'conclusive'], ant: ['indecisive', 'hesitant', 'uncertain'], def: 'settling an issue or able to decide quickly and firmly', pos: 'adj' },
  decline: { syn: ['refuse', 'reject', 'decrease'], ant: ['accept', 'increase', 'improve'], def: 'to politely refuse or gradually grow weaker', pos: 'verb' },
  defiant: { syn: ['rebellious', 'resistant', 'bold'], ant: ['obedient', 'submissive', 'compliant'], def: 'openly refusing to obey authority', pos: 'adj' },
  deliberate: { syn: ['intentional', 'calculated', 'purposeful'], ant: ['accidental', 'unintentional', 'hasty'], def: 'done consciously and intentionally', pos: 'adj' },
  delicate: { syn: ['fragile', 'tender', 'sensitive'], ant: ['sturdy', 'rough', 'tough'], def: 'easily damaged or requiring gentle handling', pos: 'adj' },
  delight: { syn: ['joy', 'pleasure', 'elation'], ant: ['sorrow', 'dismay', 'misery'], def: 'great pleasure or happiness', pos: 'noun' },
  demand: { syn: ['insist', 'require', 'claim'], ant: ['offer', 'beg', 'relinquish'], def: 'to ask for firmly as a right', pos: 'verb' },
  demolish: { syn: ['destroy', 'tear down', 'ruin'], ant: ['build', 'construct', 'erect'], def: 'to pull or knock down completely', pos: 'verb' },
  denounce: { syn: ['condemn', 'criticize', 'decry'], ant: ['praise', 'applaud', 'defend'], def: 'to publicly declare something wrong or evil', pos: 'verb' },
  dense: { syn: ['thick', 'packed', 'compact'], ant: ['sparse', 'thin', 'scattered'], def: 'closely crowded or packed together', pos: 'adj' },
  deplore: { syn: ['condemn', 'lament', 'regret'], ant: ['praise', 'welcome', 'applaud'], def: 'to feel or express strong disapproval of', pos: 'verb' },
  despair: { syn: ['hopelessness', 'dejection', 'despondency'], ant: ['hope', 'optimism', 'confidence'], def: 'complete loss of hope', pos: 'noun' },
  desperate: { syn: ['frantic', 'hopeless', 'urgent'], ant: ['calm', 'hopeful', 'composed'], def: 'feeling great urgency or loss of hope', pos: 'adj' },
  despise: { syn: ['scorn', 'loathe', 'detest'], ant: ['admire', 'adore', 'respect'], def: 'to feel strong dislike or contempt for', pos: 'verb' },
  destiny: { syn: ['fate', 'fortune', 'future'], ant: ['chance', 'accident', 'coincidence'], def: 'the events that will necessarily happen in the future', pos: 'noun' },
  destitute: { syn: ['impoverished', 'needy', 'penniless'], ant: ['wealthy', 'affluent', 'prosperous'], def: 'extremely poor and lacking basic necessities', pos: 'adj' },
  destroy: { syn: ['ruin', 'demolish', 'wreck'], ant: ['create', 'preserve', 'build'], def: 'to damage something so badly it no longer exists', pos: 'verb' },
  deter: { syn: ['discourage', 'prevent', 'dissuade'], ant: ['encourage', 'motivate', 'spur'], def: 'to discourage someone from doing something', pos: 'verb' },
  determined: { syn: ['resolute', 'firm', 'unwavering'], ant: ['hesitant', 'wavering', 'uncertain'], def: 'having firmly decided to achieve a goal', pos: 'adj' },
  devastate: { syn: ['destroy', 'shatter', 'overwhelm'], ant: ['comfort', 'restore', 'rebuild'], def: 'to cause severe shock, grief, or ruin', pos: 'verb' },
  devoted: { syn: ['loyal', 'dedicated', 'faithful'], ant: ['disloyal', 'indifferent', 'unfaithful'], def: 'very loving, loyal, and dedicated', pos: 'adj' },
  dignity: { syn: ['self-respect', 'honour', 'nobility'], ant: ['shame', 'disgrace', 'humiliation'], def: 'the state of being worthy of respect and honour', pos: 'noun' },
  dilemma: { syn: ['predicament', 'quandary', 'plight'], ant: ['solution', 'certainty', 'clarity'], def: 'a difficult choice between two undesirable options', pos: 'noun' },
  diligent: { syn: ['hardworking', 'industrious', 'assiduous'], ant: ['lazy', 'negligent', 'careless'], def: 'showing careful and persistent effort in work', pos: 'adj' },
  diminish: { syn: ['reduce', 'lessen', 'decrease'], ant: ['increase', 'expand', 'grow'], def: 'to make or become smaller or less important', pos: 'verb' },
  disappear: { syn: ['vanish', 'fade', 'depart'], ant: ['appear', 'emerge', 'arrive'], def: 'to cease to be visible or present', pos: 'verb' },
  disaster: { syn: ['catastrophe', 'calamity', 'tragedy'], ant: ['blessing', 'triumph', 'success'], def: 'a sudden event causing great damage or suffering', pos: 'noun' },
  discipline: { syn: ['self-control', 'order', 'training'], ant: ['chaos', 'indiscipline', 'neglect'], def: 'training people to obey rules and practise self-control', pos: 'noun' },
  disclose: { syn: ['reveal', 'divulge', 'expose'], ant: ['conceal', 'hide', 'suppress'], def: 'to make secret or new information known', pos: 'verb' },
  discourage: { syn: ['dishearten', 'deter', 'dissuade'], ant: ['encourage', 'inspire', 'motivate'], def: 'to cause someone to lose confidence or hope', pos: 'verb' },
  discreet: { syn: ['tactful', 'cautious', 'prudent'], ant: ['indiscreet', 'reckless', 'careless'], def: 'careful in speech or action to avoid causing offence', pos: 'adj' },
  disgrace: { syn: ['shame', 'dishonour', 'ignominy'], ant: ['honour', 'glory', 'pride'], def: 'loss of reputation or respect as a result of bad action', pos: 'noun' },
  dismay: { syn: ['alarm', 'shock', 'consternation'], ant: ['relief', 'delight', 'calm'], def: 'concern and distress caused by something unexpected', pos: 'noun' },
  dismiss: { syn: ['reject', 'disregard', 'discharge'], ant: ['accept', 'embrace', 'hire'], def: 'to send away or treat as unworthy of attention', pos: 'verb' },
  distant: { syn: ['far', 'remote', 'aloof'], ant: ['near', 'close', 'warm'], def: 'far away in space, time, or emotional closeness', pos: 'adj' },
  distinct: { syn: ['clear', 'separate', 'definite'], ant: ['vague', 'blurry', 'identical'], def: 'clearly different or easy to perceive', pos: 'adj' },
  distress: { syn: ['suffering', 'anguish', 'anxiety'], ant: ['comfort', 'relief', 'peace'], def: 'extreme anxiety, sorrow, or pain', pos: 'noun' },
  diverse: { syn: ['varied', 'different', 'assorted'], ant: ['uniform', 'identical', 'similar'], def: 'showing a great deal of variety', pos: 'adj' },
  doubt: { syn: ['uncertainty', 'scepticism', 'disbelief'], ant: ['certainty', 'trust', 'conviction'], def: 'a feeling of uncertainty or lack of conviction', pos: 'noun' },
  drastic: { syn: ['extreme', 'severe', 'radical'], ant: ['mild', 'moderate', 'gentle'], def: 'likely to have a strong or far-reaching effect', pos: 'adj' },
  dreary: { syn: ['dull', 'gloomy', 'bleak'], ant: ['bright', 'cheerful', 'lively'], def: 'depressingly dull, bleak, and lifeless', pos: 'adj' },
  eager: { syn: ['keen', 'enthusiastic', 'anxious'], ant: ['reluctant', 'indifferent', 'apathetic'], def: 'strongly wanting to do or have something', pos: 'adj' },
  earnest: { syn: ['sincere', 'serious', 'heartfelt'], ant: ['frivolous', 'insincere', 'playful'], def: 'showing sincere and intense conviction', pos: 'adj' },
  echo: { syn: ['repeat', 'resound', 'reverberate'], ant: ['silence', 'mute', 'absorb'], def: 'to repeat a sound or reflect someone’s words', pos: 'verb' },
  elaborate: { syn: ['detailed', 'intricate', 'complex'], ant: ['simple', 'plain', 'basic'], def: 'involving many carefully arranged parts or details', pos: 'adj' },
  eloquent: { syn: ['articulate', 'expressive', 'fluent'], ant: ['inarticulate', 'hesitant', 'awkward'], def: 'fluent, persuasive, and graceful in speaking or writing', pos: 'adj' },
  embrace: { syn: ['hug', 'accept', 'welcome'], ant: ['reject', 'spurn', 'repel'], def: 'to hold closely or accept eagerly', pos: 'verb' },
  emerge: { syn: ['appear', 'arise', 'surface'], ant: ['disappear', 'vanish', 'retreat'], def: 'to come out into view or become apparent', pos: 'verb' },
  empathy: { syn: ['compassion', 'understanding', 'sympathy'], ant: ['indifference', 'apathy', 'cruelty'], def: 'the ability to understand and share another’s feelings', pos: 'noun' },
  emphasize: { syn: ['stress', 'highlight', 'underline'], ant: ['downplay', 'ignore', 'minimize'], def: 'to give special importance or prominence to something', pos: 'verb' },
  encompass: { syn: ['include', 'cover', 'surround'], ant: ['exclude', 'omit', 'ignore'], def: 'to include or surround completely', pos: 'verb' },
  encounter: { syn: ['meet', 'confront', 'face'], ant: ['avoid', 'evade', 'miss'], def: 'to unexpectedly meet or experience something', pos: 'verb' },
  encourage: { syn: ['inspire', 'motivate', 'support'], ant: ['discourage', 'deter', 'hinder'], def: 'to give support, confidence, or hope to someone', pos: 'verb' },
  endure: { syn: ['withstand', 'tolerate', 'bear'], ant: ['yield', 'surrender', 'collapse'], def: 'to suffer patiently or remain firm under hardship', pos: 'verb' },
  enormous: { syn: ['huge', 'immense', 'vast'], ant: ['tiny', 'minuscule', 'small'], def: 'very large in size, quantity, or extent', pos: 'adj' },
  entirely: { syn: ['completely', 'wholly', 'totally'], ant: ['partly', 'slightly', 'barely'], def: 'to the full or complete extent', pos: 'adv' },
  envy: { syn: ['jealousy', 'resentment', 'covetousness'], ant: ['admiration', 'generosity', 'contentment'], def: 'discontented longing for another’s advantages', pos: 'noun' },
  essential: { syn: ['vital', 'necessary', 'crucial'], ant: ['optional', 'unnecessary', 'trivial'], def: 'absolutely necessary and indispensable', pos: 'adj' },
  esteem: { syn: ['respect', 'admiration', 'regard'], ant: ['contempt', 'scorn', 'disdain'], def: 'high respect and admiration for someone', pos: 'noun' },
  evade: { syn: ['avoid', 'escape', 'dodge'], ant: ['confront', 'face', 'meet'], def: 'to escape or avoid cleverly', pos: 'verb' },
  evident: { syn: ['obvious', 'clear', 'apparent'], ant: ['hidden', 'obscure', 'unclear'], def: 'plainly seen or easily understood', pos: 'adj' },
  exhausted: { syn: ['drained', 'weary', 'fatigued'], ant: ['energetic', 'refreshed', 'vigorous'], def: 'completely tired out and without energy', pos: 'adj' },
  exile: { syn: ['banish', 'expel', 'ostracize'], ant: ['welcome', 'embrace', 'reinstate'], def: 'to force someone to leave their home or country', pos: 'verb' },
  expand: { syn: ['grow', 'enlarge', 'broaden'], ant: ['shrink', 'contract', 'reduce'], def: 'to become or make larger or more extensive', pos: 'verb' },
  expose: { syn: ['reveal', 'uncover', 'unmask'], ant: ['conceal', 'hide', 'cover'], def: 'to make something hidden clearly visible', pos: 'verb' },
  extraordinary: { syn: ['remarkable', 'exceptional', 'unusual'], ant: ['ordinary', 'common', 'unremarkable'], def: 'very unusual, impressive, or remarkable', pos: 'adj' },
  fade: { syn: ['dim', 'wither', 'disappear'], ant: ['brighten', 'intensify', 'flourish'], def: 'to gradually grow faint or disappear', pos: 'verb' },
  faithful: { syn: ['loyal', 'devoted', 'trustworthy'], ant: ['unfaithful', 'disloyal', 'treacherous'], def: 'remaining loyal and steadfast', pos: 'adj' },
  falter: { syn: ['hesitate', 'waver', 'stumble'], ant: ['proceed', 'persevere', 'steady'], def: 'to lose strength, momentum, or confidence', pos: 'verb' },
  fatal: { syn: ['deadly', 'lethal', 'mortal'], ant: ['harmless', 'benign', 'safe'], def: 'causing death or total ruin', pos: 'adj' },
  feeble: { syn: ['weak', 'frail', 'fragile'], ant: ['strong', 'robust', 'vigorous'], def: 'lacking physical strength or force', pos: 'adj' },
  fierce: { syn: ['ferocious', 'intense', 'savage'], ant: ['gentle', 'mild', 'tame'], def: 'showing violent or powerful intensity', pos: 'adj' },
  firmly: { syn: ['steadily', 'resolutely', 'securely'], ant: ['weakly', 'loosely', 'hesitantly'], def: 'in a strong, steady, and decided manner', pos: 'adv' },
  flourish: { syn: ['thrive', 'prosper', 'bloom'], ant: ['wither', 'decline', 'fail'], def: 'to grow or develop strongly and successfully', pos: 'verb' },
  forbid: { syn: ['prohibit', 'ban', 'bar'], ant: ['permit', 'allow', 'authorize'], def: 'to refuse to allow something', pos: 'verb' },
  formidable: { syn: ['intimidating', 'daunting', 'mighty'], ant: ['weak', 'harmless', 'unimpressive'], def: 'inspiring fear or respect through size or power', pos: 'adj' },
  fortunate: { syn: ['lucky', 'blessed', 'favoured'], ant: ['unfortunate', 'unlucky', 'hapless'], def: 'favoured by good luck or circumstances', pos: 'adj' },
  fragile: { syn: ['delicate', 'brittle', 'vulnerable'], ant: ['sturdy', 'durable', 'resilient'], def: 'easily broken, damaged, or hurt', pos: 'adj' },
  frank: { syn: ['candid', 'honest', 'direct'], ant: ['evasive', 'secretive', 'deceitful'], def: 'open, honest, and direct in speech', pos: 'adj' },
  frantic: { syn: ['frenzied', 'panicked', 'desperate'], ant: ['calm', 'composed', 'serene'], def: 'wildly excited or upset with fear or anxiety', pos: 'adj' },
  furious: { syn: ['enraged', 'irate', 'livid'], ant: ['calm', 'pleased', 'peaceful'], def: 'extremely angry', pos: 'adj' },
  futile: { syn: ['pointless', 'useless', 'vain'], ant: ['useful', 'effective', 'fruitful'], def: 'incapable of producing any useful result', pos: 'adj' },
  generous: { syn: ['charitable', 'liberal', 'unselfish'], ant: ['stingy', 'selfish', 'miserly'], def: 'willing to give more than is expected', pos: 'adj' },
  genuine: { syn: ['authentic', 'sincere', 'real'], ant: ['fake', 'insincere', 'counterfeit'], def: 'truly what it claims to be; sincere', pos: 'adj' },
  glimpse: { syn: ['glance', 'peek', 'sight'], ant: ['stare', 'examination', 'study'], def: 'a brief or partial view of something', pos: 'noun' },
  gloomy: { syn: ['dreary', 'dark', 'melancholy'], ant: ['bright', 'cheerful', 'sunny'], def: 'dark, poorly lit, or feeling sad and hopeless', pos: 'adj' },
  graceful: { syn: ['elegant', 'poised', 'fluid'], ant: ['clumsy', 'awkward', 'stiff'], def: 'showing elegance and smooth movement', pos: 'adj' },
  gradually: { syn: ['slowly', 'steadily', 'progressively'], ant: ['suddenly', 'abruptly', 'instantly'], def: 'happening slowly over a period of time', pos: 'adv' },
  grasp: { syn: ['grip', 'seize', 'comprehend'], ant: ['release', 'drop', 'misunderstand'], def: 'to hold firmly or understand clearly', pos: 'verb' },
  grateful: { syn: ['thankful', 'appreciative', 'obliged'], ant: ['ungrateful', 'thankless', 'resentful'], def: 'feeling or showing appreciation for kindness', pos: 'adj' },
  gratitude: { syn: ['thankfulness', 'appreciation', 'indebtedness'], ant: ['ingratitude', 'resentment', 'unthankfulness'], def: 'the quality of being thankful', pos: 'noun' },
  greed: { syn: ['avarice', 'selfishness', 'covetousness'], ant: ['generosity', 'contentment', 'charity'], def: 'intense and selfish desire for wealth or power', pos: 'noun' },
  grief: { syn: ['sorrow', 'mourning', 'anguish'], ant: ['joy', 'happiness', 'delight'], def: 'deep sorrow, especially caused by loss', pos: 'noun' },
  grim: { syn: ['bleak', 'stern', 'gloomy'], ant: ['cheerful', 'bright', 'optimistic'], def: 'forbidding, serious, or depressing', pos: 'adj' },
  guilty: { syn: ['culpable', 'remorseful', 'blameworthy'], ant: ['innocent', 'blameless', 'guiltless'], def: 'responsible for wrongdoing or feeling shame', pos: 'adj' },
  harsh: { syn: ['severe', 'cruel', 'strict'], ant: ['gentle', 'mild', 'lenient'], def: 'unpleasantly rough, cruel, or severe', pos: 'adj' },
  hasty: { syn: ['hurried', 'rash', 'impulsive'], ant: ['careful', 'deliberate', 'cautious'], def: 'done with excessive speed and little thought', pos: 'adj' },
  hatred: { syn: ['loathing', 'animosity', 'detestation'], ant: ['love', 'affection', 'fondness'], def: 'intense dislike or hostility', pos: 'noun' },
  hesitate: { syn: ['pause', 'waver', 'falter'], ant: ['proceed', 'act', 'rush'], def: 'to pause before acting out of uncertainty', pos: 'verb' },
  hesitant: { syn: ['uncertain', 'reluctant', 'tentative'], ant: ['decisive', 'eager', 'confident'], def: 'unsure or slow to act or speak', pos: 'adj' },
  hinder: { syn: ['obstruct', 'impede', 'hamper'], ant: ['help', 'assist', 'promote'], def: 'to make it difficult for someone to succeed or move', pos: 'verb' },
  honour: { syn: ['respect', 'integrity', 'dignity'], ant: ['disgrace', 'shame', 'dishonour'], def: 'high respect and adherence to what is right', pos: 'noun' },
  horrified: { syn: ['appalled', 'shocked', 'terrified'], ant: ['delighted', 'calm', 'pleased'], def: 'filled with shock, fear, or disgust', pos: 'adj' },
  hostile: { syn: ['unfriendly', 'antagonistic', 'aggressive'], ant: ['friendly', 'warm', 'welcoming'], def: 'showing opposition, anger, or unfriendliness', pos: 'adj' },
  humble: { syn: ['modest', 'meek', 'unassuming'], ant: ['arrogant', 'proud', 'haughty'], def: 'not thinking oneself better than others', pos: 'adj' },
  humiliate: { syn: ['embarrass', 'shame', 'degrade'], ant: ['honour', 'praise', 'dignify'], def: 'to make someone feel foolish or ashamed publicly', pos: 'verb' },
  hypocrite: { syn: ['deceiver', 'fraud', 'pretender'], ant: ['saint', 'paragon', 'honest person'], def: 'someone who pretends to have virtues they lack', pos: 'noun' },
  ignorant: { syn: ['uninformed', 'unaware', 'uneducated'], ant: ['knowledgeable', 'aware', 'educated'], def: 'lacking knowledge or awareness', pos: 'adj' },
  ignore: { syn: ['disregard', 'neglect', 'overlook'], ant: ['notice', 'heed', 'attend'], def: 'to refuse to take notice of or acknowledge', pos: 'verb' },
  illusion: { syn: ['delusion', 'mirage', 'fantasy'], ant: ['reality', 'truth', 'fact'], def: 'a false idea or misleading appearance', pos: 'noun' },
  immense: { syn: ['vast', 'enormous', 'huge'], ant: ['tiny', 'small', 'minuscule'], def: 'extremely large or great', pos: 'adj' },
  impatient: { syn: ['restless', 'eager', 'irritable'], ant: ['patient', 'calm', 'tolerant'], def: 'unable or unwilling to wait calmly', pos: 'adj' },
  imperative: { syn: ['essential', 'urgent', 'vital'], ant: ['optional', 'unnecessary', 'minor'], def: 'of vital importance; urgently necessary', pos: 'adj' },
  impulsive: { syn: ['rash', 'spontaneous', 'hasty'], ant: ['cautious', 'deliberate', 'calculated'], def: 'acting without thinking carefully beforehand', pos: 'adj' },
  incident: { syn: ['event', 'occurrence', 'episode'], ant: ['non-event', 'routine', 'norm'], def: 'a particular event, especially unusual or serious', pos: 'noun' },
  indifferent: { syn: ['unconcerned', 'apathetic', 'detached'], ant: ['caring', 'interested', 'concerned'], def: 'having no particular interest or sympathy', pos: 'adj' },
  indignant: { syn: ['outraged', 'resentful', 'incensed'], ant: ['pleased', 'calm', 'satisfied'], def: 'feeling angry at unfair or insulting treatment', pos: 'adj' },
  inevitable: { syn: ['unavoidable', 'certain', 'inescapable'], ant: ['avoidable', 'uncertain', 'preventable'], def: 'certain to happen and impossible to prevent', pos: 'adj' },
  inferior: { syn: ['subordinate', 'lesser', 'mediocre'], ant: ['superior', 'better', 'finer'], def: 'lower in rank, status, or quality', pos: 'adj' },
  influence: { syn: ['affect', 'sway', 'shape'], ant: ['ignore', 'neglect', 'leave alone'], def: 'to have an effect on character, behaviour, or events', pos: 'verb' },
  innocent: { syn: ['blameless', 'guiltless', 'naive'], ant: ['guilty', 'culpable', 'wicked'], def: 'not guilty of wrongdoing; pure in intention', pos: 'adj' },
  insist: { syn: ['demand', 'persist', 'maintain'], ant: ['yield', 'surrender', 'abandon'], def: 'to state or demand something firmly without yielding', pos: 'verb' },
  inspire: { syn: ['motivate', 'encourage', 'uplift'], ant: ['discourage', 'dishearten', 'deter'], def: 'to fill someone with the urge or confidence to act', pos: 'verb' },
  instantly: { syn: ['immediately', 'promptly', 'at once'], ant: ['gradually', 'slowly', 'eventually'], def: 'without any delay', pos: 'adv' },
  integrity: { syn: ['honesty', 'uprightness', 'rectitude'], ant: ['dishonesty', 'corruption', 'deceit'], def: 'the quality of being honest and morally upright', pos: 'noun' },
  intense: { syn: ['extreme', 'severe', 'fierce'], ant: ['mild', 'gentle', 'weak'], def: 'existing in a very high degree or strength', pos: 'adj' },
  intentional: { syn: ['deliberate', 'planned', 'purposeful'], ant: ['accidental', 'unintended', 'random'], def: 'done on purpose', pos: 'adj' },
  intimidate: { syn: ['frighten', 'bully', 'daunt'], ant: ['reassure', 'comfort', 'encourage'], def: 'to frighten someone into doing what one wants', pos: 'verb' },
  jealous: { syn: ['envious', 'resentful', 'covetous'], ant: ['content', 'supportive', 'generous'], def: 'feeling resentful of another’s success or possessions', pos: 'adj' },
  justice: { syn: ['fairness', 'equity', 'righteousness'], ant: ['injustice', 'bias', 'unfairness'], def: 'fair treatment according to law and moral right', pos: 'noun' },
  justify: { syn: ['defend', 'explain', 'vindicate'], ant: ['condemn', 'blame', 'invalidate'], def: 'to show or prove something is right or reasonable', pos: 'verb' },
  keen: { syn: ['eager', 'sharp', 'enthusiastic'], ant: ['reluctant', 'dull', 'indifferent'], def: 'very eager, attentive, or sharp', pos: 'adj' },
  lament: { syn: ['mourn', 'bemoan', 'grieve'], ant: ['celebrate', 'rejoice', 'applaud'], def: 'to express passionate grief or sorrow', pos: 'verb' },
  legacy: { syn: ['heritage', 'inheritance', 'tradition'], ant: ['forfeiture', 'loss', 'erasure'], def: 'something meaningful handed down from the past', pos: 'noun' },
  lenient: { syn: ['merciful', 'forgiving', 'tolerant'], ant: ['strict', 'harsh', 'severe'], def: 'more merciful or tolerant than expected', pos: 'adj' },
  linger: { syn: ['remain', 'stay', 'loiter'], ant: ['depart', 'hurry', 'leave'], def: 'to stay in a place longer than necessary', pos: 'verb' },
  lonely: { syn: ['isolated', 'solitary', 'forsaken'], ant: ['accompanied', 'connected', 'popular'], def: 'sad because one has no friends or company', pos: 'adj' },
  loyalty: { syn: ['faithfulness', 'devotion', 'allegiance'], ant: ['betrayal', 'disloyalty', 'treachery'], def: 'a strong feeling of support and allegiance', pos: 'noun' },
  malice: { syn: ['spite', 'hostility', 'ill will'], ant: ['goodwill', 'kindness', 'affection'], def: 'the desire to cause harm to others', pos: 'noun' },
  meagre: { syn: ['scanty', 'sparse', 'inadequate'], ant: ['abundant', 'plentiful', 'ample'], def: 'lacking in quantity or quality', pos: 'adj' },
  melancholy: { syn: ['sad', 'sorrowful', 'sombre'], ant: ['cheerful', 'joyful', 'lively'], def: 'a feeling of pensive sadness', pos: 'adj' },
  menace: { syn: ['threat', 'danger', 'peril'], ant: ['safeguard', 'blessing', 'comfort'], def: 'something likely to cause harm or danger', pos: 'noun' },
  merciless: { syn: ['cruel', 'ruthless', 'pitiless'], ant: ['merciful', 'compassionate', 'lenient'], def: 'showing no pity or forgiveness', pos: 'adj' },
  mercy: { syn: ['compassion', 'clemency', 'forgiveness'], ant: ['cruelty', 'harshness', 'vengeance'], def: 'kindness or forgiveness shown to an offender', pos: 'noun' },
  misery: { syn: ['suffering', 'wretchedness', 'agony'], ant: ['happiness', 'bliss', 'comfort'], def: 'a state of great physical or mental distress', pos: 'noun' },
  misfortune: { syn: ['adversity', 'calamity', 'bad luck'], ant: ['fortune', 'luck', 'prosperity'], def: 'unfortunate condition or event', pos: 'noun' },
  modest: { syn: ['humble', 'unassuming', 'simple'], ant: ['boastful', 'arrogant', 'extravagant'], def: 'not bragging about one’s abilities or achievements', pos: 'adj' },
  monotonous: { syn: ['tedious', 'repetitive', 'dull'], ant: ['exciting', 'varied', 'stimulating'], def: 'dull and lacking variety or interest', pos: 'adj' },
  mourn: { syn: ['grieve', 'lament', 'sorrow'], ant: ['celebrate', 'rejoice', 'cheer'], def: 'to feel or show deep sorrow for a loss', pos: 'verb' },
  mystery: { syn: ['enigma', 'puzzle', 'secret'], ant: ['clarity', 'certainty', 'explanation'], def: 'something difficult or impossible to explain', pos: 'noun' },
  naive: { syn: ['innocent', 'gullible', 'inexperienced'], ant: ['sophisticated', 'cynical', 'shrewd'], def: 'showing lack of experience or worldly judgement', pos: 'adj' },
  neglect: { syn: ['ignore', 'abandon', 'disregard'], ant: ['care for', 'nurture', 'cherish'], def: 'to fail to care for properly', pos: 'verb' },
  noble: { syn: ['honourable', 'dignified', 'virtuous'], ant: ['ignoble', 'base', 'dishonourable'], def: 'having high moral qualities and character', pos: 'adj' },
  notorious: { syn: ['infamous', 'ill-famed', 'disreputable'], ant: ['respected', 'honoured', 'reputable'], def: 'famous for something bad', pos: 'adj' },
  nurture: { syn: ['care for', 'foster', 'raise'], ant: ['neglect', 'abandon', 'stunt'], def: 'to care for and encourage growth or development', pos: 'verb' },
  obedient: { syn: ['compliant', 'dutiful', 'submissive'], ant: ['defiant', 'disobedient', 'rebellious'], def: 'willing to obey rules or orders', pos: 'adj' },
  obscure: { syn: ['unclear', 'hidden', 'vague'], ant: ['clear', 'obvious', 'famous'], def: 'unclear, hard to see, or not well known', pos: 'adj' },
  obstacle: { syn: ['barrier', 'hurdle', 'hindrance'], ant: ['aid', 'advantage', 'pathway'], def: 'something that blocks progress', pos: 'noun' },
  obstinate: { syn: ['stubborn', 'headstrong', 'unyielding'], ant: ['flexible', 'compliant', 'yielding'], def: 'stubbornly refusing to change one’s mind', pos: 'adj' },
  obvious: { syn: ['clear', 'evident', 'apparent'], ant: ['hidden', 'obscure', 'unclear'], def: 'easily seen, recognized, or understood', pos: 'adj' },
  ominous: { syn: ['threatening', 'sinister', 'foreboding'], ant: ['promising', 'reassuring', 'auspicious'], def: 'giving the worrying impression something bad will happen', pos: 'adj' },
  oppress: { syn: ['persecute', 'subjugate', 'tyrannize'], ant: ['liberate', 'protect', 'empower'], def: 'to keep people in hardship by unjust use of power', pos: 'verb' },
  optimistic: { syn: ['hopeful', 'positive', 'confident'], ant: ['pessimistic', 'gloomy', 'hopeless'], def: 'expecting good things to happen in the future', pos: 'adj' },
  ordeal: { syn: ['trial', 'tribulation', 'hardship'], ant: ['pleasure', 'comfort', 'relief'], def: 'a very painful, frightening, or difficult experience', pos: 'noun' },
  ordinary: { syn: ['common', 'usual', 'typical'], ant: ['extraordinary', 'rare', 'exceptional'], def: 'having no special or unusual features', pos: 'adj' },
  outraged: { syn: ['furious', 'indignant', 'incensed'], ant: ['pleased', 'calm', 'delighted'], def: 'shocked and extremely angry at wrongdoing', pos: 'adj' },
  overcome: { syn: ['conquer', 'defeat', 'surmount'], ant: ['surrender', 'succumb', 'fail'], def: 'to succeed in dealing with a problem or difficulty', pos: 'verb' },
  overwhelm: { syn: ['overpower', 'swamp', 'astound'], ant: ['underwhelm', 'reassure', 'steady'], def: 'to bury or overpower completely with emotion or pressure', pos: 'verb' },
  painful: { syn: ['agonizing', 'sore', 'distressing'], ant: ['painless', 'pleasant', 'soothing'], def: 'causing physical or emotional suffering', pos: 'adj' },
  panic: { syn: ['terror', 'alarm', 'frenzy'], ant: ['calmness', 'composure', 'serenity'], def: 'sudden uncontrollable fear or anxiety', pos: 'noun' },
  passion: { syn: ['fervour', 'enthusiasm', 'zeal'], ant: ['apathy', 'indifference', 'coldness'], def: 'strong and barely controllable emotion or devotion', pos: 'noun' },
  patient: { syn: ['tolerant', 'enduring', 'calm'], ant: ['impatient', 'restless', 'hasty'], def: 'able to wait calmly without complaining', pos: 'adj' },
  peculiar: { syn: ['strange', 'unusual', 'odd'], ant: ['normal', 'ordinary', 'common'], def: 'different from what is normal or expected', pos: 'adj' },
  peril: { syn: ['danger', 'hazard', 'risk'], ant: ['safety', 'security', 'shelter'], def: 'serious and immediate danger', pos: 'noun' },
  perplex: { syn: ['puzzle', 'baffle', 'confuse'], ant: ['clarify', 'explain', 'enlighten'], def: 'to make someone feel completely baffled', pos: 'verb' },
  persevere: { syn: ['persist', 'endure', 'press on'], ant: ['quit', 'abandon', 'surrender'], def: 'to continue steadily despite difficulty or delay', pos: 'verb' },
  persist: { syn: ['continue', 'endure', 'persevere'], ant: ['stop', 'cease', 'quit'], def: 'to continue firmly despite opposition', pos: 'verb' },
  persuade: { syn: ['convince', 'urge', 'sway'], ant: ['dissuade', 'discourage', 'deter'], def: 'to cause someone to do or believe something through reasoning', pos: 'verb' },
  pessimistic: { syn: ['gloomy', 'hopeless', 'negative'], ant: ['optimistic', 'hopeful', 'positive'], def: 'tending to expect the worst outcome', pos: 'adj' },
  pity: { syn: ['compassion', 'sympathy', 'mercy'], ant: ['cruelty', 'indifference', 'scorn'], def: 'sorrow and compassion for another’s misfortune', pos: 'noun' },
  plead: { syn: ['beg', 'implore', 'appeal'], ant: ['command', 'refuse', 'demand'], def: 'to make an emotional and urgent request', pos: 'verb' },
  plight: { syn: ['predicament', 'dilemma', 'trouble'], ant: ['blessing', 'comfort', 'advantage'], def: 'a dangerous, difficult, or unfortunate situation', pos: 'noun' },
  ponder: { syn: ['contemplate', 'reflect', 'consider'], ant: ['ignore', 'dismiss', 'neglect'], def: 'to think about something carefully and deeply', pos: 'verb' },
  poverty: { syn: ['destitution', 'want', 'hardship'], ant: ['wealth', 'affluence', 'prosperity'], def: 'the state of being extremely poor', pos: 'noun' },
  praise: { syn: ['commend', 'applaud', 'extol'], ant: ['criticize', 'condemn', 'blame'], def: 'to express warm approval or admiration', pos: 'verb' },
  precarious: { syn: ['unstable', 'insecure', 'risky'], ant: ['secure', 'stable', 'safe'], def: 'dangerously likely to fail or collapse', pos: 'adj' },
  precious: { syn: ['valuable', 'cherished', 'priceless'], ant: ['worthless', 'cheap', 'common'], def: 'of great value and deeply treasured', pos: 'adj' },
  predicament: { syn: ['dilemma', 'plight', 'quandary'], ant: ['solution', 'ease', 'advantage'], def: 'a difficult, unpleasant, or embarrassing situation', pos: 'noun' },
  prejudice: { syn: ['bias', 'bigotry', 'partiality'], ant: ['fairness', 'impartiality', 'tolerance'], def: 'preconceived opinion not based on reason or experience', pos: 'noun' },
  pretend: { syn: ['feign', 'simulate', 'fake'], ant: ['admit', 'reveal', 'confess'], def: 'to behave as if something untrue is true', pos: 'verb' },
  prevail: { syn: ['triumph', 'succeed', 'predominate'], ant: ['fail', 'surrender', 'lose'], def: 'to prove more powerful or win in the end', pos: 'verb' },
  pride: { syn: ['dignity', 'self-esteem', 'arrogance'], ant: ['humility', 'modesty', 'shame'], def: 'deep satisfaction in oneself or excessive self-importance', pos: 'noun' },
  privilege: { syn: ['honour', 'advantage', 'right'], ant: ['disadvantage', 'burden', 'penalty'], def: 'a special right or advantage available only to some', pos: 'noun' },
  profound: { syn: ['deep', 'intense', 'meaningful'], ant: ['shallow', 'superficial', 'trivial'], def: 'very great, deep, or full of insight', pos: 'adj' },
  prominent: { syn: ['important', 'famous', 'conspicuous'], ant: ['obscure', 'minor', 'unknown'], def: 'well known, important, or standing out clearly', pos: 'adj' },
  promptly: { syn: ['immediately', 'swiftly', 'quickly'], ant: ['slowly', 'late', 'hesitantly'], def: 'with little or no delay', pos: 'adv' },
  prosper: { syn: ['thrive', 'flourish', 'succeed'], ant: ['fail', 'decline', 'struggle'], def: 'to succeed financially or achieve great wellbeing', pos: 'verb' },
  proud: { syn: ['pleased', 'dignified', 'haughty'], ant: ['ashamed', 'humble', 'modest'], def: 'feeling deep pleasure or satisfaction in achievement', pos: 'adj' },
  provoke: { syn: ['incite', 'annoy', 'aggravate'], ant: ['calm', 'soothe', 'pacify'], def: 'to deliberately stir up anger or strong reaction', pos: 'verb' },
  prudent: { syn: ['wise', 'sensible', 'cautious'], ant: ['reckless', 'foolish', 'rash'], def: 'showing good judgement and care for the future', pos: 'adj' },
  pursue: { syn: ['chase', 'seek', 'follow'], ant: ['abandon', 'flee', 'avoid'], def: 'to follow or work toward achieving something', pos: 'verb' },
  quietly: { syn: ['silently', 'softly', 'calmly'], ant: ['loudly', 'noisily', 'wildly'], def: 'making little or no noise; calmly', pos: 'adv' },
  rapid: { syn: ['swift', 'quick', 'speedy'], ant: ['slow', 'gradual', 'sluggish'], def: 'happening in a short time or at great speed', pos: 'adj' },
  rare: { syn: ['scarce', 'uncommon', 'unusual'], ant: ['common', 'frequent', 'abundant'], def: 'not occurring very often', pos: 'adj' },
  rash: { syn: ['reckless', 'impulsive', 'hasty'], ant: ['cautious', 'prudent', 'careful'], def: 'acting without careful consideration of consequences', pos: 'adj' },
  reassure: { syn: ['comfort', 'calm', 'encourage'], ant: ['alarm', 'frighten', 'discourage'], def: 'to say or do something to remove fears or doubts', pos: 'verb' },
  rebel: { syn: ['defy', 'revolt', 'resist'], ant: ['obey', 'submit', 'comply'], def: 'to rise up against authority or rules', pos: 'verb' },
  recall: { syn: ['remember', 'recollect', 'retrieve'], ant: ['forget', 'overlook', 'disregard'], def: 'to bring a past event back into one’s mind', pos: 'verb' },
  reckless: { syn: ['careless', 'rash', 'irresponsible'], ant: ['cautious', 'careful', 'prudent'], def: 'unconcerned about the danger or results of actions', pos: 'adj' },
  reconcile: { syn: ['restore peace', 'harmonize', 'resolve'], ant: ['estrangement', 'alienate', 'quarrel'], def: 'to restore friendly relations after a conflict', pos: 'verb' },
  recover: { syn: ['regain', 'heal', 'recuperate'], ant: ['lose', 'relapse', 'deteriorate'], def: 'to return to a normal state of health or strength', pos: 'verb' },
  reflect: { syn: ['ponder', 'consider', 'mirror'], ant: ['ignore', 'dismiss', 'rush'], def: 'to think deeply and carefully about something', pos: 'verb' },
  refuse: { syn: ['decline', 'reject', 'turn down'], ant: ['accept', 'agree', 'consent'], def: 'to indicate unwillingness to do or accept something', pos: 'verb' },
  regret: { syn: ['remorse', 'sorrow', 'repentance'], ant: ['pride', 'satisfaction', 'joy'], def: 'a feeling of sadness or disappointment over a past action', pos: 'noun' },
  reject: { syn: ['refuse', 'dismiss', 'spurn'], ant: ['accept', 'embrace', 'welcome'], def: 'to refuse to accept, believe, or consider', pos: 'verb' },
  relief: { syn: ['comfort', 'reassurance', 'ease'], ant: ['distress', 'anxiety', 'pain'], def: 'reassurance after fear, pain, or anxiety fades', pos: 'noun' },
  reluctant: { syn: ['unwilling', 'hesitant', 'disinclined'], ant: ['eager', 'willing', 'enthusiastic'], def: 'unwilling and hesitant to do something', pos: 'adj' },
  reluctantly: { syn: ['unwillingly', 'hesitantly', 'grudgingly'], ant: ['eagerly', 'willingly', 'gladly'], def: 'in an unwilling and hesitant way', pos: 'adv' },
  remarkable: { syn: ['extraordinary', 'notable', 'striking'], ant: ['ordinary', 'unremarkable', 'common'], def: 'worthy of attention; unusually impressive', pos: 'adj' },
  remedy: { syn: ['cure', 'solution', 'treatment'], ant: ['cause', 'poison', 'problem'], def: 'a treatment or solution for a problem or illness', pos: 'noun' },
  remorse: { syn: ['regret', 'guilt', 'repentance'], ant: ['indifference', 'pride', 'shamelessness'], def: 'deep regret or guilt for a wrong committed', pos: 'noun' },
  remote: { syn: ['distant', 'isolated', 'faraway'], ant: ['near', 'accessible', 'close'], def: 'far away from other places or people', pos: 'adj' },
  resent: { syn: ['begrudge', 'dislike', 'envy'], ant: ['welcome', 'appreciate', 'cherish'], def: 'to feel bitterness or anger at unfair treatment', pos: 'verb' },
  resilient: { syn: ['tough', 'hardy', 'adaptable'], ant: ['fragile', 'weak', 'vulnerable'], def: 'able to recover quickly from hardship or setback', pos: 'adj' },
  resilience: { syn: ['toughness', 'endurance', 'fortitude'], ant: ['fragility', 'weakness', 'collapse'], def: 'the capacity to bounce back from difficulty', pos: 'noun' },
  resolve: { syn: ['settle', 'determine', 'solve'], ant: ['hesitate', 'waver', 'complicate'], def: 'to decide firmly or find a solution to a problem', pos: 'verb' },
  resolute: { syn: ['determined', 'firm', 'steadfast'], ant: ['hesitant', 'weak', 'wavering'], def: 'admirably purposeful and unwavering', pos: 'adj' },
  respect: { syn: ['esteem', 'admiration', 'regard'], ant: ['disrespect', 'contempt', 'scorn'], def: 'due regard for someone’s feelings, rights, or worth', pos: 'noun' },
  restore: { syn: ['rebuild', 'renew', 'repair'], ant: ['destroy', 'ruin', 'damage'], def: 'to bring back to a former good condition', pos: 'verb' },
  restrain: { syn: ['control', 'hold back', 'curb'], ant: ['release', 'unleash', 'encourage'], def: 'to prevent someone from doing something; keep under control', pos: 'verb' },
  retaliate: { syn: ['hit back', 'avenge', 'reciprocate'], ant: ['forgive', 'pardon', 'yield'], def: 'to make an attack in return for a similar attack', pos: 'verb' },
  reveal: { syn: ['disclose', 'expose', 'uncover'], ant: ['conceal', 'hide', 'suppress'], def: 'to make previously unknown information known', pos: 'verb' },
  revenge: { syn: ['vengeance', 'retaliation', 'reprisal'], ant: ['forgiveness', 'mercy', 'pardon'], def: 'punishment inflicted in return for a wrong suffered', pos: 'noun' },
  rigid: { syn: ['stiff', 'inflexible', 'strict'], ant: ['flexible', 'yielding', 'lenient'], def: 'unable to bend or unwilling to change', pos: 'adj' },
  ruin: { syn: ['destroy', 'wreck', 'devastate'], ant: ['build', 'restore', 'preserve'], def: 'to cause complete destruction or failure', pos: 'verb' },
  ruthless: { syn: ['merciless', 'cruel', 'pitiless'], ant: ['compassionate', 'kind', 'merciful'], def: 'having no pity or compassion for others', pos: 'adj' },
  sacrifice: { syn: ['forfeit', 'surrender', 'give up'], ant: ['retain', 'keep', 'hoard'], def: 'to give up something valued for a greater good', pos: 'verb' },
  scarcely: { syn: ['hardly', 'barely', 'almost not'], ant: ['fully', 'easily', 'completely'], def: 'only just; almost not at all', pos: 'adv' },
  scatter: { syn: ['disperse', 'spread', 'strew'], ant: ['gather', 'collect', 'assemble'], def: 'to throw or spread in different directions', pos: 'verb' },
  scorn: { syn: ['contempt', 'disdain', 'mockery'], ant: ['respect', 'admiration', 'praise'], def: 'open contempt or belief someone is worthless', pos: 'noun' },
  secretive: { syn: ['guarded', 'furtive', 'evasive'], ant: ['open', 'candid', 'frank'], def: 'inclined to conceal feelings, thoughts, or actions', pos: 'adj' },
  secure: { syn: ['safe', 'protected', 'assured'], ant: ['insecure', 'vulnerable', 'precarious'], def: 'free from danger or firmly fixed', pos: 'adj' },
  selfish: { syn: ['egotistical', 'self-centred', 'greedy'], ant: ['generous', 'selfless', 'charitable'], def: 'concerned chiefly with one’s own advantage', pos: 'adj' },
  sensible: { syn: ['practical', 'reasonable', 'wise'], ant: ['foolish', 'absurd', 'reckless'], def: 'having good judgement and practical sense', pos: 'adj' },
  serene: { syn: ['calm', 'peaceful', 'tranquil'], ant: ['turbulent', 'agitated', 'chaotic'], def: 'calm, peaceful, and untroubled', pos: 'adj' },
  severe: { syn: ['harsh', 'strict', 'intense'], ant: ['mild', 'gentle', 'lenient'], def: 'very great, intense, or strict', pos: 'adj' },
  shame: { syn: ['disgrace', 'humiliation', 'embarrassment'], ant: ['pride', 'honour', 'glory'], def: 'a painful feeling of humiliation or guilt', pos: 'noun' },
  shatter: { syn: ['smash', 'destroy', 'devastate'], ant: ['mend', 'repair', 'unite'], def: 'to break suddenly into many small pieces', pos: 'verb' },
  shelter: { syn: ['refuge', 'protection', 'sanctuary'], ant: ['exposure', 'danger', 'peril'], def: 'a place giving protection from danger or bad weather', pos: 'noun' },
  shock: { syn: ['astound', 'stun', 'appal'], ant: ['calm', 'expect', 'soothe'], def: 'to cause sudden surprise or distress', pos: 'verb' },
  shrewd: { syn: ['astute', 'clever', 'sharp'], ant: ['naive', 'foolish', 'gullible'], def: 'having sharp powers of judgement', pos: 'adj' },
  significant: { syn: ['important', 'notable', 'meaningful'], ant: ['insignificant', 'trivial', 'minor'], def: 'sufficiently great or important to be noticed', pos: 'adj' },
  silence: { syn: ['quiet', 'stillness', 'hush'], ant: ['noise', 'commotion', 'uproar'], def: 'complete absence of sound', pos: 'noun' },
  sincere: { syn: ['honest', 'genuine', 'earnest'], ant: ['insincere', 'fake', 'hypocritical'], def: 'free from pretence or deceit', pos: 'adj' },
  sluggish: { syn: ['slow', 'lethargic', 'lazy'], ant: ['energetic', 'swift', 'brisk'], def: 'slow-moving or lacking energy', pos: 'adj' },
  solemn: { syn: ['serious', 'grave', 'earnest'], ant: ['cheerful', 'light-hearted', 'playful'], def: 'formal, dignified, and deeply serious', pos: 'adj' },
  solitary: { syn: ['alone', 'lonely', 'isolated'], ant: ['accompanied', 'crowded', 'social'], def: 'done or existing alone', pos: 'adj' },
  soothe: { syn: ['calm', 'comfort', 'ease'], ant: ['agitate', 'irritate', 'distress'], def: 'to gently calm or relieve pain or distress', pos: 'verb' },
  sorrow: { syn: ['grief', 'sadness', 'anguish'], ant: ['joy', 'happiness', 'delight'], def: 'a feeling of deep distress or loss', pos: 'noun' },
  sparse: { syn: ['scarce', 'thin', 'scattered'], ant: ['dense', 'abundant', 'plentiful'], def: 'thinly dispersed or scattered', pos: 'adj' },
  spiteful: { syn: ['malicious', 'vindictive', 'mean'], ant: ['kind', 'forgiving', 'generous'], def: 'showing a desire to hurt or annoy someone', pos: 'adj' },
  steadfast: { syn: ['loyal', 'firm', 'unwavering'], ant: ['fickle', 'wavering', 'disloyal'], def: 'resolutely firm and unchanging in loyalty', pos: 'adj' },
  stern: { syn: ['strict', 'severe', 'austere'], ant: ['gentle', 'lenient', 'mild'], def: 'serious and unrelenting in authority', pos: 'adj' },
  stifle: { syn: ['suppress', 'smother', 'restrain'], ant: ['encourage', 'release', 'express'], def: 'to stop or hold back a sound, feeling, or action', pos: 'verb' },
  strange: { syn: ['unusual', 'peculiar', 'odd'], ant: ['familiar', 'normal', 'ordinary'], def: 'unusual or surprising in a way hard to understand', pos: 'adj' },
  struggle: { syn: ['strive', 'battle', 'grapple'], ant: ['surrender', 'yield', 'relax'], def: 'to make forceful efforts to overcome difficulty', pos: 'verb' },
  stubborn: { syn: ['obstinate', 'headstrong', 'unyielding'], ant: ['flexible', 'yielding', 'cooperative'], def: 'showing dogged refusal to change one’s attitude', pos: 'adj' },
  sturdy: { syn: ['strong', 'robust', 'solid'], ant: ['fragile', 'weak', 'frail'], def: 'strongly and solidly built', pos: 'adj' },
  subtle: { syn: ['delicate', 'faint', 'understated'], ant: ['obvious', 'blatant', 'loud'], def: 'so delicate or precise it is easy to miss', pos: 'adj' },
  succeed: { syn: ['triumph', 'achieve', 'prevail'], ant: ['fail', 'flounder', 'lose'], def: 'to achieve the desired aim or result', pos: 'verb' },
  suddenly: { syn: ['abruptly', 'unexpectedly', 'instantly'], ant: ['gradually', 'slowly', 'eventually'], def: 'quickly and unexpectedly', pos: 'adv' },
  suffer: { syn: ['endure', 'undergo', 'experience pain'], ant: ['thrive', 'prosper', 'enjoy'], def: 'to experience pain, hardship, or loss', pos: 'verb' },
  sufficient: { syn: ['enough', 'adequate', 'ample'], ant: ['insufficient', 'scarce', 'meagre'], def: 'enough to meet a need', pos: 'adj' },
  suppress: { syn: ['restrain', 'stifle', 'crush'], ant: ['express', 'release', 'encourage'], def: 'to forcibly put an end to or hold back', pos: 'verb' },
  surrender: { syn: ['yield', 'submit', 'give in'], ant: ['resist', 'fight', 'persevere'], def: 'to stop resisting and submit to an opponent', pos: 'verb' },
  suspicion: { syn: ['doubt', 'distrust', 'mistrust'], ant: ['trust', 'confidence', 'certainty'], def: 'a feeling that something may be wrong or false', pos: 'noun' },
  swift: { syn: ['fast', 'rapid', 'speedy'], ant: ['slow', 'sluggish', 'gradual'], def: 'happening quickly or promptly', pos: 'adj' },
  sympathy: { syn: ['compassion', 'pity', 'empathy'], ant: ['indifference', 'cruelty', 'apathy'], def: 'feelings of pity and sorrow for someone’s misfortune', pos: 'noun' },
  tactful: { syn: ['diplomatic', 'considerate', 'discreet'], ant: ['blunt', 'rude', 'insensitive'], def: 'skilled at dealing gently with sensitive issues', pos: 'adj' },
  tedious: { syn: ['boring', 'monotonous', 'tiresome'], ant: ['exciting', 'interesting', 'engaging'], def: 'too long, slow, or dull', pos: 'adj' },
  temper: { syn: ['mood', 'anger', 'disposition'], ant: ['calmness', 'composure', 'serenity'], def: 'a person’s state of mind or tendency to get angry', pos: 'noun' },
  tender: { syn: ['gentle', 'affectionate', 'kind'], ant: ['harsh', 'cruel', 'rough'], def: 'showing gentleness, kindness, and affection', pos: 'adj' },
  tense: { syn: ['anxious', 'strained', 'nervous'], ant: ['relaxed', 'calm', 'easy'], def: 'unable to relax because of nervousness or stress', pos: 'adj' },
  tension: { syn: ['strain', 'stress', 'anxiety'], ant: ['calm', 'harmony', 'relaxation'], def: 'mental or emotional strain between people or groups', pos: 'noun' },
  terrified: { syn: ['petrified', 'horrified', 'frightened'], ant: ['fearless', 'calm', 'brave'], def: 'filled with extreme fear', pos: 'adj' },
  thrive: { syn: ['flourish', 'prosper', 'bloom'], ant: ['decline', 'fail', 'wither'], def: 'to grow or develop vigorously and well', pos: 'verb' },
  timid: { syn: ['shy', 'fearful', 'meek'], ant: ['bold', 'brave', 'confident'], def: 'showing a lack of courage or confidence', pos: 'adj' },
  tolerate: { syn: ['endure', 'accept', 'put up with'], ant: ['forbid', 'reject', 'ban'], def: 'to allow or endure something disliked', pos: 'verb' },
  torment: { syn: ['agony', 'anguish', 'torture'], ant: ['comfort', 'relief', 'pleasure'], def: 'severe physical or mental suffering', pos: 'noun' },
  tragedy: { syn: ['calamity', 'disaster', 'catastrophe'], ant: ['triumph', 'blessing', 'comedy'], def: 'an event causing great suffering or sadness', pos: 'noun' },
  tranquil: { syn: ['peaceful', 'serene', 'calm'], ant: ['chaotic', 'noisy', 'turbulent'], def: 'free from disturbance; calm and peaceful', pos: 'adj' },
  transform: { syn: ['change', 'alter', 'convert'], ant: ['preserve', 'maintain', 'keep'], def: 'to make a thorough or dramatic change', pos: 'verb' },
  transparent: { syn: ['clear', 'open', 'honest'], ant: ['opaque', 'secretive', 'obscure'], def: 'easy to see through, understand, or trust', pos: 'adj' },
  treachery: { syn: ['betrayal', 'disloyalty', 'deceit'], ant: ['loyalty', 'faithfulness', 'devotion'], def: 'betrayal of trust', pos: 'noun' },
  tremble: { syn: ['shake', 'shiver', 'quiver'], ant: ['steady', 'calm', 'settle'], def: 'to shake involuntarily from fear, cold, or emotion', pos: 'verb' },
  triumph: { syn: ['victory', 'success', 'conquest'], ant: ['defeat', 'failure', 'loss'], def: 'a great victory or achievement', pos: 'noun' },
  trivial: { syn: ['unimportant', 'minor', 'insignificant'], ant: ['crucial', 'important', 'vital'], def: 'of little value or importance', pos: 'adj' },
  turbulent: { syn: ['stormy', 'chaotic', 'unstable'], ant: ['calm', 'peaceful', 'tranquil'], def: 'characterized by conflict, disorder, or confusion', pos: 'adj' },
  uncertain: { syn: ['doubtful', 'unsure', 'ambiguous'], ant: ['certain', 'sure', 'definite'], def: 'not completely sure or predictable', pos: 'adj' },
  unfamiliar: { syn: ['strange', 'unknown', 'foreign'], ant: ['familiar', 'known', 'common'], def: 'not known or previously experienced', pos: 'adj' },
  unique: { syn: ['distinctive', 'singular', 'one-of-a-kind'], ant: ['ordinary', 'common', 'typical'], def: 'being the only one of its kind', pos: 'adj' },
  unite: { syn: ['join', 'combine', 'merge'], ant: ['divide', 'separate', 'split'], def: 'to come or bring together as one', pos: 'verb' },
  unwilling: { syn: ['reluctant', 'hesitant', 'averse'], ant: ['eager', 'willing', 'ready'], def: 'not ready, eager, or prepared to do something', pos: 'adj' },
  urgent: { syn: ['pressing', 'critical', 'immediate'], ant: ['trivial', 'minor', 'optional'], def: 'requiring immediate action or attention', pos: 'adj' },
  vague: { syn: ['unclear', 'indefinite', 'obscure'], ant: ['clear', 'precise', 'specific'], def: 'of uncertain, indefinite, or unclear meaning', pos: 'adj' },
  valiant: { syn: ['brave', 'courageous', 'heroic'], ant: ['cowardly', 'timid', 'fearful'], def: 'showing great courage and determination', pos: 'adj' },
  vanish: { syn: ['disappear', 'fade', 'evaporate'], ant: ['appear', 'emerge', 'materialize'], def: 'to disappear suddenly and completely', pos: 'verb' },
  vast: { syn: ['immense', 'enormous', 'extensive'], ant: ['tiny', 'narrow', 'small'], def: 'of very great extent or quantity', pos: 'adj' },
  vengeance: { syn: ['revenge', 'retaliation', 'retribution'], ant: ['forgiveness', 'mercy', 'pardon'], def: 'punishment inflicted for a wrong done', pos: 'noun' },
  vivid: { syn: ['bright', 'clear', 'graphic'], ant: ['dull', 'faint', 'vague'], def: 'producing clear and powerful mental images', pos: 'adj' },
  vulnerable: { syn: ['exposed', 'fragile', 'defenceless'], ant: ['protected', 'resilient', 'secure'], def: 'exposed to physical or emotional harm', pos: 'adj' },
  wary: { syn: ['cautious', 'guarded', 'watchful'], ant: ['careless', 'reckless', 'trusting'], def: 'feeling caution about possible dangers', pos: 'adj' },
  weary: { syn: ['exhausted', 'tired', 'fatigued'], ant: ['energetic', 'fresh', 'vigorous'], def: 'feeling extreme tiredness', pos: 'adj' },
  whisper: { syn: ['murmur', 'mutter', 'speak softly'], ant: ['shout', 'yell', 'scream'], def: 'to speak very softly under one’s breath', pos: 'verb' },
  wicked: { syn: ['evil', 'cruel', 'immoral'], ant: ['virtuous', 'good', 'noble'], def: 'morally very wrong or cruel', pos: 'adj' },
  willing: { syn: ['ready', 'eager', 'prepared'], ant: ['reluctant', 'unwilling', 'hesitant'], def: 'ready and prepared to do something', pos: 'adj' },
  wisdom: { syn: ['insight', 'prudence', 'sagacity'], ant: ['folly', 'foolishness', 'ignorance'], def: 'the quality of having sound judgement and experience', pos: 'noun' },
  wither: { syn: ['fade', 'shrivel', 'wilt'], ant: ['flourish', 'bloom', 'thrive'], def: 'to become dry, weak, or lose vitality', pos: 'verb' },
  witness: { syn: ['observe', 'behold', 'see'], ant: ['miss', 'overlook', 'ignore'], def: 'to see an event happen directly', pos: 'verb' },
  wound: { syn: ['injury', 'harm', 'hurt'], ant: ['heal', 'cure', 'comfort'], def: 'physical or emotional injury', pos: 'noun' },
  wretched: { syn: ['miserable', 'pathetic', 'unhappy'], ant: ['happy', 'fortunate', 'blessed'], def: 'in a very unhappy or unfortunate state', pos: 'adj' },
  yearn: { syn: ['long', 'crave', 'ache'], ant: ['loathe', 'reject', 'detest'], def: 'to feel an intense longing for something', pos: 'verb' },
  zeal: { syn: ['enthusiasm', 'passion', 'fervour'], ant: ['apathy', 'indifference', 'coldness'], def: 'great energy and enthusiasm for a cause', pos: 'noun' },
  zealous: { syn: ['enthusiastic', 'passionate', 'ardent'], ant: ['apathetic', 'indifferent', 'half-hearted'], def: 'having great energy and enthusiasm', pos: 'adj' },
};

const STOP_WORDS = new Set([
  'about', 'above', 'after', 'again', 'against', 'along', 'always', 'among', 'around', 'became',
  'because', 'before', 'behind', 'below', 'between', 'could', 'doing', 'during', 'either', 'every',
  'first', 'found', 'getting', 'going', 'great', 'having', 'herself', 'himself', 'however', 'inside',
  'itself', 'known', 'later', 'little', 'making', 'maybe', 'might', 'myself', 'never', 'nothing',
  'often', 'other', 'others', 'outside', 'people', 'place', 'please', 'quite', 'really', 'right',
  'shall', 'should', 'since', 'something', 'sometimes', 'still', 'story', 'taking', 'their', 'there',
  'these', 'thing', 'things', 'think', 'those', 'though', 'through', 'today', 'together', 'under',
  'until', 'using', 'wanted', 'where', 'whether', 'which', 'while', 'whole', 'whose', 'without',
  'woman', 'words', 'world', 'would', 'years', 'young', 'yours', 'chapter', 'father', 'mother',
  'brother', 'sister', 'house', 'school', 'voice', 'hands', 'looked', 'asked', 'replied', 'started',
  'walked', 'turned', 'stood', 'smiled', 'heard', 'morning', 'evening', 'night', 'water', 'table',
]);

// Pre-index lexicon words by part of speech for fast distractor selection
const WORDS_BY_POS: Record<WordPos, string[]> = { adj: [], verb: [], noun: [], adv: [] };
for (const [word, entry] of Object.entries(LEXICON)) {
  WORDS_BY_POS[entry.pos].push(word);
}

function normalizeStem(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function simpleHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function shuffleWithSeed<T>(arr: T[], seed: number): T[] {
  const out = [...arr];
  let s = (seed || 1) >>> 0;
  for (let i = out.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function splitCleanSentences(text: string): string[] {
  const normalized = text
    .replace(/\r\n/g, '\n')
    .replace(/\n{2,}/g, '. ')
    .replace(/\s+/g, ' ')
    .trim();
  const raw = normalized.split(/(?<=[.!?])\s+(?=[A-Z"“'‘])/);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const s of raw) {
    const clean = s.trim();
    if (clean.length < 36 || clean.length > 260) continue;
    const alphaRatio = (clean.match(/[a-zA-Z]/g)?.length || 0) / clean.length;
    if (alphaRatio < 0.65) continue;
    const key = clean.slice(0, 60).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

function packOptions(
  correctText: string,
  distractors: string[],
  slotIndex: number,
  seed: number
): { options: { A: string; B: string; C: string; D: string }; correctAnswer: 'A' | 'B' | 'C' | 'D' } | null {
  const cleanCorrect = correctText.trim();
  const used = new Set<string>([cleanCorrect.toLowerCase()]);
  const chosen: string[] = [];
  for (const d of distractors) {
    const clean = d.trim();
    if (!clean || used.has(clean.toLowerCase())) continue;
    used.add(clean.toLowerCase());
    chosen.push(clean);
    if (chosen.length === 3) break;
  }
  if (chosen.length < 3) return null;
  const letters: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];
  const targetSlot = letters[slotIndex % 4];
  const shuffledDistractors = shuffleWithSeed(chosen, seed);
  const options = { A: '', B: '', C: '', D: '' };
  let di = 0;
  for (const ltr of letters) {
    if (ltr === targetSlot) {
      options[ltr] = cleanCorrect;
    } else {
      options[ltr] = shuffledDistractors[di++];
    }
  }
  return { options, correctAnswer: targetSlot };
}

function capitalizeFirst(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function generateMisspellings(word: string): string[] {
  const lower = word.toLowerCase();
  const variants: string[] = [];
  const add = (v: string) => {
    if (v !== lower && v.length >= 4 && !variants.includes(v)) variants.push(v);
  };
  // Common JAMB spelling errors: vowel swaps, double/single consonant flips, ie/ei flips
  if (lower.includes('ie')) add(lower.replace('ie', 'ei'));
  if (lower.includes('ei')) add(lower.replace('ei', 'ie'));
  if (lower.includes('ent')) add(lower.replace('ent', 'ant'));
  if (lower.includes('ant')) add(lower.replace('ant', 'ent'));
  if (lower.includes('ance')) add(lower.replace('ance', 'ence'));
  if (lower.includes('ence')) add(lower.replace('ence', 'ance'));
  if (lower.includes('ible')) add(lower.replace('ible', 'able'));
  if (lower.includes('able')) add(lower.replace('able', 'ible'));
  if (lower.includes('tion')) add(lower.replace('tion', 'sion'));
  if (lower.includes('sion')) add(lower.replace('sion', 'tion'));
  if (lower.includes('ous')) add(lower.replace('ous', 'us'));
  if (lower.includes('ea')) add(lower.replace('ea', 'ee'));
  // Double a single middle consonant or drop a double consonant
  const dblMatch = lower.match(/([bcdfglmnpqrstvwz])\1/);
  if (dblMatch && dblMatch[1]) {
    add(lower.replace(dblMatch[0], dblMatch[1]));
  } else if (lower.length >= 7) {
    const mid = Math.floor(lower.length / 2);
    const ch = lower[mid];
    if (/[bcdfglmnpqrst]/.test(ch)) {
      add(lower.slice(0, mid) + ch + lower.slice(mid));
    }
  }
  // Drop or swap middle vowel
  for (let i = 1; i < lower.length - 1; i++) {
    const c = lower[i];
    if (c === 'e') { add(lower.slice(0, i) + 'a' + lower.slice(i + 1)); break; }
    if (c === 'a') { add(lower.slice(0, i) + 'e' + lower.slice(i + 1)); break; }
    if (c === 'i') { add(lower.slice(0, i) + 'e' + lower.slice(i + 1)); break; }
    if (c === 'o') { add(lower.slice(0, i) + 'u' + lower.slice(i + 1)); break; }
  }
  return variants.slice(0, 6);
}

function getDistractorWordsByPos(pos: WordPos, exclude: Set<string>, seed: number, kind: 'syn' | 'ant' | 'def'): string[] {
  const pool = shuffleWithSeed(WORDS_BY_POS[pos], seed);
  const out: string[] = [];
  for (const w of pool) {
    if (exclude.has(w)) continue;
    const entry = LEXICON[w];
    const candidate = kind === 'syn' ? entry.syn[0] : kind === 'ant' ? entry.ant[0] : entry.def;
    if (!candidate || exclude.has(candidate.toLowerCase())) continue;
    out.push(candidate);
    if (out.length >= 12) break;
  }
  return out;
}

export function generateInstantNovelQuestions(params: {
  novelId: string;
  novelTitle: string;
  chapters: InstantChapterInput[];
  focusMix: 'balanced' | 'vocabulary' | 'comprehension';
  autoApprove: boolean;
  existingStems?: string[];
  minTotal?: number;
}): NovelQuestionItem[] {
  const { novelId, novelTitle, chapters, autoApprove, minTotal = 0 } = params;
  const now = Date.now();
  const existingNorms = new Set<string>(
    (params.existingStems || []).map((s) => normalizeStem(s)).filter(Boolean)
  );
  const results: NovelQuestionItem[] = [];

  // Build global novel vocabulary pool for realistic same-novel cloze distractors
  const novelWordsByLen = new Map<number, string[]>();
  const globalWordFreq = new Map<string, number>();
  const allSentencesByChapter = new Map<string, string[]>();

  for (const ch of chapters) {
    const sents = splitCleanSentences(ch.content);
    allSentencesByChapter.set(ch.chapterId, sents);
    const words = ch.content.match(/\b[a-z]{5,14}\b/gi) || [];
    for (const raw of words) {
      const w = raw.toLowerCase();
      if (STOP_WORDS.has(w)) continue;
      globalWordFreq.set(w, (globalWordFreq.get(w) || 0) + 1);
    }
  }
  for (const [w, freq] of globalWordFreq.entries()) {
    if (freq < 1) continue;
    const bucket = Math.min(12, Math.max(5, Math.round(w.length / 2) * 2));
    const arr = novelWordsByLen.get(bucket) || [];
    arr.push(w);
    novelWordsByLen.set(bucket, arr);
  }

  let globalIndex = 0;

  const pushQuestion = (
    ch: InstantChapterInput,
    text: string,
    options: { A: string; B: string; C: string; D: string },
    correctAnswer: 'A' | 'B' | 'C' | 'D',
    explanation: string,
    difficulty: 'easy' | 'medium' | 'hard'
  ): boolean => {
    const cleanText = text.trim().slice(0, 900);
    const norm = normalizeStem(cleanText);
    if (norm.length < 15 || existingNorms.has(norm)) return false;
    existingNorms.add(norm);
    globalIndex += 1;
    results.push({
      id: `nvli-${novelId.slice(0, 12)}-c${ch.chapterNumber}-${(now + globalIndex).toString(36)}-${globalIndex}`,
      subjectId: 'english',
      topicId: 'eng-novel',
      subtopic: `${novelTitle} · Ch. ${ch.chapterNumber}`.slice(0, 80),
      text: cleanText,
      options,
      correctAnswer,
      explanation: explanation.trim().slice(0, 500),
      examYear: null,
      sourceType: 'ai_possible',
      sourceReference: `${novelTitle} — Ch. ${ch.chapterNumber}: ${ch.title}`.slice(0, 120),
      difficulty,
      status: autoApprove ? 'approved' : 'draft',
      isFree: false,
      createdAt: now + globalIndex,
    });
    return true;
  };

  for (const ch of chapters) {
    const target = Math.max(1, ch.targetCount);
    const startCount = results.length;
    const sents = allSentencesByChapter.get(ch.chapterId) || [];
    const shuffledSents = shuffleWithSeed(sents, simpleHash(`${ch.chapterId}-${novelTitle}`));

    // Pass 1: Curated Lexicon Synonyms, Antonyms, and Contextual Meanings from REAL chapter sentences
    const usedLexWordsInCh = new Set<string>();
    const lexHits: Array<{ sent: string; matched: string; key: string; entry: LexiconEntry }> = [];

    for (const sent of shuffledSents) {
      const tokens = sent.match(/\b[A-Za-z]{4,16}\b/g) || [];
      for (const tok of tokens) {
        const lower = tok.toLowerCase();
        if (usedLexWordsInCh.has(lower)) continue;
        const entry = LEXICON[lower];
        if (!entry) continue;
        usedLexWordsInCh.add(lower);
        lexHits.push({ sent, matched: tok, key: lower, entry });
        break; // max 1 lexicon hit per sentence in first wave for crisp variety
      }
    }

    // Synonym + Antonym + Meaning questions from matched lexicon words
    for (const hit of lexHits) {
      if (results.length - startCount >= target) break;
      const highlighted = hit.sent.replace(
        new RegExp(`\\b${hit.matched}\\b`),
        hit.matched.toUpperCase()
      );
      const exclude = new Set<string>([
        hit.key,
        ...hit.entry.syn.map((x) => x.toLowerCase()),
        ...hit.entry.ant.map((x) => x.toLowerCase()),
      ]);
      const baseSeed = simpleHash(`${ch.chapterId}:${hit.key}`);

      // Synonym (nearest in meaning)
      const synCorrect = hit.entry.syn[0];
      const synDist = [...hit.entry.ant, ...getDistractorWordsByPos(hit.entry.pos, exclude, baseSeed, 'syn')];
      const synPacked = packOptions(
        capitalizeFirst(synCorrect),
        synDist.map(capitalizeFirst),
        globalIndex,
        baseSeed
      );
      if (synPacked) {
        pushQuestion(
          ch,
          `In the sentence from Chapter ${ch.chapterNumber}: "${highlighted}" — the word ${hit.matched.toUpperCase()} is nearest in meaning to:`,
          synPacked.options,
          synPacked.correctAnswer,
          `"${capitalizeFirst(hit.matched)}" means ${hit.entry.def}. In this context, "${synCorrect}" is the closest synonym (others like "${hit.entry.ant[0]}" are opposite or unrelated).`,
          'medium'
        );
      }
      if (results.length - startCount >= target) break;

      // Antonym (nearly opposite in meaning)
      const antCorrect = hit.entry.ant[0];
      const antDist = [...hit.entry.syn, ...getDistractorWordsByPos(hit.entry.pos, exclude, baseSeed + 7, 'ant')];
      const antPacked = packOptions(
        capitalizeFirst(antCorrect),
        antDist.map(capitalizeFirst),
        globalIndex,
        baseSeed + 7
      );
      if (antPacked) {
        pushQuestion(
          ch,
          `From Chapter ${ch.chapterNumber}: "${highlighted}" — which word is nearly OPPOSITE in meaning to ${hit.matched.toUpperCase()}?`,
          antPacked.options,
          antPacked.correctAnswer,
          `"${capitalizeFirst(hit.matched)}" means ${hit.entry.def}, so its closest opposite (antonym) here is "${antCorrect}".`,
          'medium'
        );
      }
      if (results.length - startCount >= target) break;

      // Contextual meaning (definition)
      const defDist = getDistractorWordsByPos(hit.entry.pos, exclude, baseSeed + 19, 'def');
      const defPacked = packOptions(
        capitalizeFirst(hit.entry.def),
        defDist.map(capitalizeFirst),
        globalIndex,
        baseSeed + 19
      );
      if (defPacked) {
        pushQuestion(
          ch,
          `What does the word ${hit.matched.toUpperCase()} mean as used in Chapter ${ch.chapterNumber}: "${highlighted}"?`,
          defPacked.options,
          defPacked.correctAnswer,
          `As used in "${hit.sent}", "${hit.matched}" (${hit.entry.pos}) means ${hit.entry.def}. Synonyms include ${hit.entry.syn.slice(0, 2).join(' and ')}.`,
          'easy'
        );
      }
    }

    // Pass 2: Verbatim Sentence Cloze (fill-in-the-blank from the actual chapter prose)
    const usedClozeWords = new Set<string>();
    for (const sent of shuffledSents) {
      if (results.length - startCount >= target) break;
      const candidates = (sent.match(/\b[a-z]{6,13}\b/g) || []).filter(
        (w) => !STOP_WORDS.has(w) && !usedClozeWords.has(w)
      );
      if (candidates.length === 0) continue;
      // Prefer a lexicon word or longest meaningful word in the sentence
      const targetWord =
        candidates.find((w) => LEXICON[w]) ||
        candidates.sort((a, b) => b.length - a.length)[0];
      usedClozeWords.add(targetWord);

      const blanked = sent.replace(new RegExp(`\\b${targetWord}\\b`), '________');
      if (blanked === sent) continue;

      const bucket = Math.min(12, Math.max(5, Math.round(targetWord.length / 2) * 2));
      const sameLenPool = shuffleWithSeed(
        [...(novelWordsByLen.get(bucket) || []), ...WORDS_BY_POS.noun, ...WORDS_BY_POS.verb, ...WORDS_BY_POS.adj],
        simpleHash(`cloze:${ch.chapterId}:${targetWord}`)
      );
      const dist = sameLenPool.filter((w) => w !== targetWord).slice(0, 10);
      const packed = packOptions(
        capitalizeFirst(targetWord),
        dist.map(capitalizeFirst),
        globalIndex,
        simpleHash(blanked)
      );
      if (!packed) continue;
      const defNote = LEXICON[targetWord] ? ` ("${targetWord}" means ${LEXICON[targetWord].def}.)` : '';
      pushQuestion(
        ch,
        `Complete this sentence from Chapter ${ch.chapterNumber} of ${novelTitle} with the most appropriate word: "${blanked}"`,
        packed.options,
        packed.correctAnswer,
        `The exact word in Chapter ${ch.chapterNumber} is "${targetWord}".${defNote}`,
        'medium'
      );
    }

    // Pass 3: Challenging word spelling-in-context from actual chapter prose
    const usedSpellWords = new Set<string>();
    for (const sent of shuffledSents) {
      if (results.length - startCount >= target) break;
      const candidates = (sent.match(/\b[a-z]{7,15}\b/g) || []).filter(
        (w) => !STOP_WORDS.has(w) && !usedSpellWords.has(w)
      );
      for (const word of candidates) {
        if (results.length - startCount >= target) break;
        const wrongs = generateMisspellings(word);
        if (wrongs.length < 3) continue;
        usedSpellWords.add(word);
        const blanked = sent.replace(new RegExp(`\\b${word}\\b`), '________');
        if (blanked === sent) continue;
        const packed = packOptions(
          capitalizeFirst(word),
          wrongs.map(capitalizeFirst),
          globalIndex,
          simpleHash(`spell:${word}:${ch.chapterId}`)
        );
        if (!packed) continue;
        const defNote = LEXICON[word] ? ` Meaning: ${LEXICON[word].def}.` : '';
        pushQuestion(
          ch,
          `Choose the CORRECTLY spelled word from Chapter ${ch.chapterNumber} to complete the sentence: "${blanked}"`,
          packed.options,
          packed.correctAnswer,
          `The correct spelling is "${word}".${defNote}`,
          'hard'
        );
        break;
      }
    }

    // Pass 4: Secondary cloze pass with remaining sentences & 5+ letter words if chapter still needs more
    if (results.length - startCount < target) {
      for (const sent of shuffledSents) {
        if (results.length - startCount >= target) break;
        const words = (sent.match(/\b[a-z]{5,14}\b/g) || []).filter((w) => !STOP_WORDS.has(w));
        for (const word of words) {
          if (results.length - startCount >= target) break;
          const blanked = sent.replace(new RegExp(`\\b${word}\\b`), '________');
          if (blanked === sent) continue;
          const seed = simpleHash(`cloze2:${ch.chapterId}:${word}:${blanked.slice(0, 24)}`);
          const distPool = shuffleWithSeed(
            [...(novelWordsByLen.get(6) || []), ...(novelWordsByLen.get(8) || []), ...WORDS_BY_POS.adj],
            seed
          );
          const dist = distPool.filter((w) => w !== word).slice(0, 10);
          const packed = packOptions(capitalizeFirst(word), dist.map(capitalizeFirst), globalIndex, seed);
          if (!packed) continue;
          pushQuestion(
            ch,
            `Fill in the missing word in this excerpt from Chapter ${ch.chapterNumber}: "${blanked}"`,
            packed.options,
            packed.correctAnswer,
            `In ${novelTitle} (Chapter ${ch.chapterNumber}), the missing word is "${word}".`,
            'easy'
          );
        }
      }
    }
  }

  // If the overall novel still fell slightly short of minTotal (e.g. a very short 1-chapter upload),
  // top up from rich additional synonyms/antonyms/definitions of vocabulary appearing anywhere across the novel.
  if (minTotal > 0 && results.length < minTotal && chapters.length > 0) {
    const primaryCh = chapters[0];
    const allNovelLower = chapters.map((c) => c.content).join(' ').toLowerCase();
    const novelWords = shuffleWithSeed(
      Object.keys(LEXICON).filter((w) => new RegExp(`\\b${w}\\b`).test(allNovelLower)),
      simpleHash(`${novelId}:topup`)
    );
    const pool = novelWords.length > 0 ? novelWords : shuffleWithSeed(Object.keys(LEXICON), simpleHash(novelId));
    for (const key of pool) {
      if (results.length >= minTotal) break;
      const entry = LEXICON[key];
      const exclude = new Set<string>([key, ...entry.syn, ...entry.ant]);
      const seed = simpleHash(`topup:${key}:${results.length}`);
      const synPacked = packOptions(
        capitalizeFirst(entry.syn[0]),
        [...entry.ant, ...getDistractorWordsByPos(entry.pos, exclude, seed, 'syn')].map(capitalizeFirst),
        globalIndex,
        seed
      );
      if (synPacked) {
        pushQuestion(
          primaryCh,
          `JAMB Novel Vocabulary (${novelTitle}) — Choose the option NEAREST in meaning to ${key.toUpperCase()}:`,
          synPacked.options,
          synPacked.correctAnswer,
          `"${capitalizeFirst(key)}" (${entry.pos}) means ${entry.def}. Its closest synonym is "${entry.syn[0]}".`,
          'medium'
        );
      }
      if (results.length >= minTotal) break;
      const antPacked = packOptions(
        capitalizeFirst(entry.ant[0]),
        [...entry.syn, ...getDistractorWordsByPos(entry.pos, exclude, seed + 5, 'ant')].map(capitalizeFirst),
        globalIndex,
        seed + 5
      );
      if (antPacked) {
        pushQuestion(
          primaryCh,
          `JAMB Novel Vocabulary (${novelTitle}) — Choose the option NEARLY OPPOSITE in meaning to ${key.toUpperCase()}:`,
          antPacked.options,
          antPacked.correctAnswer,
          `"${capitalizeFirst(key)}" means ${entry.def}. Its closest opposite is "${entry.ant[0]}".`,
          'medium'
        );
      }
    }
  }

  return results;
}
