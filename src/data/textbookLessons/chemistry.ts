import { StudyLesson } from '../../types';

const TS = 1735689600000;

export const CHEMISTRY_LESSONS: StudyLesson[] = [
  {
    topicId: 'chem-atomic',
    subjectId: 'chemistry',
    topicName: 'Atomic Structure',
    chapterTitle: 'Atomic Structure',
    subtitle: 'Protons, neutrons, electrons, electron shells, and isotopes explained simply.',
    estimatedReadMinutes: 4,
    introduction:
      'Everything you touch is made of tiny atoms. Understanding what sits inside an atom explains how every element reacts and bonds.',
    sections: [
      {
        heading: 'Subatomic Particles & Key Numbers',
        content:
          'An atom has a tiny dense nucleus in the center surrounded by light electrons orbiting in shells.',
        keyPoints: [
          'Proton: charge $+1$, mass $1$ (in nucleus).',
          'Neutron: charge $0$, mass $1$ (in nucleus).',
          'Electron: charge $-1$, mass $\\approx 0$ (in shells).',
          'Atomic Number ($Z$) = number of protons (equals electrons in a neutral atom).',
          'Mass Number ($A$) = protons + neutrons $\\Rightarrow$ Neutrons $= A - Z$.',
        ],
      },
      {
        heading: 'Electron Shells & Isotopes',
        content:
          'Shells fill from inside out using $2, 8, 8, 2$ for the first 20 elements. The outer shell electrons (valence electrons) control chemical reactions.',
        keyPoints: [
          'Maximum electrons per shell: $2n^2$ (K=2, L=8, M=18).',
          'Isotopes have the same atomic number (protons) but different mass numbers (neutrons), e.g., $^{12}C$ and $^{14}C$.',
          'Isotopes share the same chemical properties because they have identical electron arrangements.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Atomic Number (Z)', meaning: 'Number of protons in the nucleus of an atom.' },
      { term: 'Mass Number (A)', meaning: 'Total protons plus neutrons in the nucleus.' },
      { term: 'Isotope', meaning: 'Atoms of the same element with different neutron counts.' },
      { term: 'Valence Electron', meaning: 'Electrons in the outermost shell used in bonding.' },
    ],
    realWorldExamples: [
      'Chlorine has relative atomic mass $35.5$ because natural chlorine mixes $^{35}Cl$ (75%) and $^{37}Cl$ (25%).',
    ],
    memoryTips: [
      'Formula: Neutrons $= A - Z$.',
      'Neutral atom: protons = electrons; Ion: electrons change, protons NEVER change.',
    ],
    chapterSummary:
      'Atoms hold protons and neutrons inside the nucleus and electrons in shells. Atomic number defines the element while valence electrons drive chemical behaviour.',
    generatedAt: TS,
  },
  {
    topicId: 'chem-acids',
    subjectId: 'chemistry',
    topicName: 'Acids, Bases and Salts',
    chapterTitle: 'Acids, Bases and Salts',
    subtitle: 'How to recognize acids, bases, alkalis, pH values, and salt formation.',
    estimatedReadMinutes: 4,
    introduction:
      'From sour lime juice to soapy detergents and table salt, acids, bases, and salts are everywhere in daily life and lab chemistry.',
    sections: [
      {
        heading: 'Core Definitions & pH Scale',
        content:
          'Acids supply hydrogen ions ($H^+$) in water; soluble bases (alkalis) supply hydroxide ions ($OH^-$). The pH scale runs from 0 to 14.',
        keyPoints: [
          'pH $< 7$ is acidic; pH $= 7$ is neutral; pH $> 7$ is alkaline.',
          'Acids turn blue litmus red; alkalis turn red litmus blue.',
          'Neutralization: $\\text{Acid} + \\text{Base} \\rightarrow \\text{Salt} + \\text{Water}$.',
        ],
      },
      {
        heading: 'Typical Acid Reactions',
        content:
          'Memorize these three quick equations—they show up constantly.',
        keyPoints: [
          'Acid + Metal $\\rightarrow$ Salt + $H_2$ gas (pops with a lighted splint).',
          'Acid + Carbonate ($CO_3^{2-}$) $\\rightarrow$ Salt + Water + $CO_2$ (turns lime water milky).',
          'Strong acids ($HCl$, $H_2SO_4$, $HNO_3$) ionize fully; weak acids (ethanoic acid) ionize partially.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Alkali', meaning: 'A base that dissolves in water to release $OH^-$ ions (e.g., $NaOH$).' },
      { term: 'Basicity', meaning: 'Number of replaceable $H^+$ ions in one acid molecule ($H_2SO_4$ is dibasic).' },
      { term: 'Salt', meaning: 'Compound formed when acid hydrogen is replaced by a metal or ammonium ion.' },
      { term: 'Amphoteric Oxide', meaning: 'Oxide reacting with both acids and bases ($ZnO$, $Al_2O_3$, $PbO$).' },
    ],
    realWorldExamples: [
      'Antacid tablets neutralize excess stomach acid ($HCl$) to stop heartburn.',
      'Wood ash helps reduce soil acidity on farms.',
    ],
    memoryTips: [
      'Amphoteric oxides mnemonic: ZAP ($ZnO, Al_2O_3, PbO$).',
      'Basicity of $H_3PO_4 = 3$; $H_2SO_4 = 2$; $HCl = 1$.',
    ],
    chapterSummary:
      'Acids yield $H^+$ (pH < 7), alkalis yield $OH^-$ (pH > 7), and together they neutralize to make salt and water.',
    generatedAt: TS,
  },
  {
    topicId: 'chem-bonding',
    subjectId: 'chemistry',
    topicName: 'Chemical Bonding',
    chapterTitle: 'Chemical Bonding',
    subtitle: 'How atoms hold together by transferring or sharing electrons.',
    estimatedReadMinutes: 4,
    introduction:
      'Most atoms bond with neighbours so they can achieve a stable full outer electron shell like noble gases.',
    sections: [
      {
        heading: 'Three Strong Primary Bonds',
        content:
          'Check whether atoms are metals or non-metals to identify the bond instantly.',
        keyPoints: [
          'Ionic (electrovalent): metal transfers electrons to non-metal ($NaCl$). High melting point, conducts when molten or dissolved.',
          'Covalent: non-metals share electrons ($H_2O, CO_2, CH_4$). Low melting point, does not conduct electricity.',
          'Metallic: metal ions sit in a sea of free-moving electrons—gives shine and conductivity.',
        ],
      },
      {
        heading: 'Intermolecular & Special Bonds',
        content:
          'Weaker forces hold separate molecules near each other.',
        keyPoints: [
          'Hydrogen bond occurs when H links to F, O, or N (explains water’s unusually high boiling point).',
          'Coordinate (dative) bond: both shared electrons come from ONE atom (e.g., $NH_4^+$).',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Ionic Bond', meaning: 'Electrostatic attraction between oppositely charged ions.' },
      { term: 'Covalent Bond', meaning: 'Bond formed by sharing one or more pairs of electrons.' },
      { term: 'Hydrogen Bond', meaning: 'Strong dipole attraction between H and N, O, or F atoms.' },
    ],
    realWorldExamples: [
      'Table salt ($NaCl$) dissolves and conducts electricity because it is ionic, while sugar stays covalent and does not conduct.',
    ],
    memoryTips: [
      'Hydrogen bonding hits FON (Fluorine, Oxygen, Nitrogen).',
      'Ionic = Metal + Non-metal; Covalent = Non-metal + Non-metal.',
    ],
    chapterSummary:
      'Atoms gain stability through ionic transfer, covalent sharing, metallic electron seas, or special dative and hydrogen bonds.',
    generatedAt: TS,
  },
  {
    topicId: 'chem-periodic',
    subjectId: 'chemistry',
    topicName: 'Periodic Table',
    chapterTitle: 'Periodic Table',
    subtitle: 'Reading groups, periods, and simple property trends at a glance.',
    estimatedReadMinutes: 3,
    introduction:
      'The Periodic Table arranges all elements by increasing atomic number so elements with similar behaviour line up neatly in columns.',
    sections: [
      {
        heading: 'Groups vs Periods',
        content:
          'Every element’s address tells you its electron layout instantly.',
        keyPoints: [
          'Groups (vertical columns 1–8): tell you the number of outer (valence) electrons.',
          'Periods (horizontal rows): tell you the number of electron shells.',
          'Group 1 = alkali metals; Group 7 = halogens; Group 8/0 = unreactive noble gases.',
        ],
      },
      {
        heading: 'Key Trends Across a Period (Left → Right)',
        content:
          'As nuclear pull grows across a row, atoms tighten up.',
        keyPoints: [
          'Atomic size decreases; ionization energy and electronegativity increase.',
          'Elements shift from metals on the left to non-metals on the right.',
          'Going DOWN a group, atomic size increases because extra shells are added.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Electronegativity', meaning: 'Ability of an atom to attract shared bonding electrons (Fluorine is highest).' },
      { term: 'Ionization Energy', meaning: 'Energy needed to remove an electron from a gaseous atom.' },
      { term: 'Halogens', meaning: 'Reactive non-metals in Group 7 (F, Cl, Br, I).' },
    ],
    realWorldExamples: [
      'Sodium (Group 1) reacts violently with water, while neon (Group 0) fills sign tubes safely because it is unreactive.',
    ],
    memoryTips: [
      'Most electronegative element = Fluorine. Most reactive alkali metal = Caesium/Francium (bottom left).',
    ],
    chapterSummary:
      'Groups show outer electrons and periods show shells; moving left to right shrinks atoms while boosting electronegativity and ionization energy.',
    generatedAt: TS,
  },
  {
    topicId: 'chem-stoichiometry',
    subjectId: 'chemistry',
    topicName: 'Stoichiometry',
    chapterTitle: 'Stoichiometry',
    subtitle: 'Essential mole, gas volume, and concentration formulas for fast calculations.',
    estimatedReadMinutes: 4,
    introduction:
      'Stoichiometry is chemistry’s recipe math. Once you know three tiny mole formulas, you can solve almost every calculation question calmly.',
    sections: [
      {
        heading: 'Core Mole Formulas',
        content:
          'One mole of any substance holds $6.02 \\times 10^{23}$ particles (Avogadro’s number).',
        keyPoints: [
          'From mass: $n = \\frac{m}{M}$ (mass in grams $\\div$ molar mass).',
          'From solution: $n = C \\times V$ (volume in $dm^3$; remember $1\\,dm^3 = 1000\\,cm^3$).',
          'From gas at s.t.p.: $n = \\frac{V}{22.4\\,dm^3}$.',
          'Dilution formula: $C_1V_1 = C_2V_2$.',
        ],
      },
      {
        heading: 'Gas Laws & Titration',
        content:
          'Keep temperatures in Kelvin ($K = ^\\circ C + 273$) for all gas calculations.',
        keyPoints: [
          'Boyle’s law: $P_1V_1 = P_2V_2$ (constant $T$).',
          'Charles’s law: $\\frac{V_1}{T_1} = \\frac{V_2}{T_2}$ (constant $P$).',
          'Ideal gas equation: $PV = nRT$.',
          'Titration: $\\frac{C_AV_A}{C_BV_B} = \\frac{n_A}{n_B}$.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Mole', meaning: 'Amount of substance containing $6.02 \\times 10^{23}$ particles.' },
      { term: 'Molar Mass (M)', meaning: 'Mass of 1 mole of a substance in $g/mol$.' },
      { term: 'Empirical Formula', meaning: 'Simplest whole-number ratio of atoms in a compound.' },
    ],
    realWorldExamples: [
      'A balanced baking or industrial recipe ensures reactants combine in exact mole ratios with no expensive waste.',
    ],
    memoryTips: [
      'Always convert $cm^3$ to $dm^3$ by dividing by $1000$.',
      'Always convert $^\\circ C$ to Kelvin by adding $273$.',
    ],
    chapterSummary:
      'Mastering $n = m/M$, $n = CV$, $n = V/22.4$, and titration ratios makes chemistry calculations fast and dependable.',
    generatedAt: TS,
  },
  {
    topicId: 'chem-redox',
    subjectId: 'chemistry',
    topicName: 'Oxidation and Reduction',
    chapterTitle: 'Oxidation and Reduction',
    subtitle: 'Tracking electrons and oxidation numbers with the OIL RIG rule.',
    estimatedReadMinutes: 3,
    introduction:
      'Oxidation and reduction always happen together—when one substance loses electrons, another grabs them.',
    sections: [
      {
        heading: 'Easy Rules for Redox',
        content:
          'Use electron transfer first, or check changes in oxidation number.',
        keyPoints: [
          'OIL RIG: Oxidation Is Loss of electrons; Reduction Is Gain of electrons.',
          'Oxidation increases oxidation number; reduction decreases it.',
          'Oxidizing agent gets reduced itself; reducing agent gets oxidized itself.',
        ],
      },
      {
        heading: 'Quick Oxidation Number Rules',
        content:
          'Apply these values to find any unknown oxidation number inside a compound.',
        keyPoints: [
          'Free elements = $0$; Hydrogen usually $= +1$; Oxygen usually $= -2$.',
          'Sum of oxidation numbers in a neutral molecule $= 0$ (or equals the ion charge).',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Oxidation', meaning: 'Loss of electrons, gain of oxygen, or increase in oxidation number.' },
      { term: 'Reduction', meaning: 'Gain of electrons, loss of oxygen, or decrease in oxidation number.' },
      { term: 'Oxidizing Agent', meaning: 'Substance that accepts electrons and causes another to oxidize.' },
    ],
    realWorldExamples: [
      'Iron rusting in damp air is slow oxidation forming hydrated iron(III) oxide.',
    ],
    memoryTips: [
      'OIL RIG saves you every time: Oxidation Is Loss, Reduction Is Gain.',
    ],
    chapterSummary:
      'Redox reactions pair electron loss with gain. Use OIL RIG and oxidation-number sums to identify oxidizing and reducing agents instantly.',
    generatedAt: TS,
  },
  {
    topicId: 'chem-electrolysis',
    subjectId: 'chemistry',
    topicName: 'Electrolysis',
    chapterTitle: 'Electrolysis',
    subtitle: 'Splitting ionic liquids with electricity and calculating mass deposited.',
    estimatedReadMinutes: 4,
    introduction:
      'Electrolysis passes direct current through a molten or dissolved ionic compound to break it down into elements—used to plate metals and purify copper.',
    sections: [
      {
        heading: 'Electrodes & Ion Movement',
        content:
          'Remember which electrode attracts which charge.',
        keyPoints: [
          'Anode (+ positive): attracts negative anions; oxidation happens here.',
          'Cathode (− negative): attracts positive cations; reduction happens here.',
          'Mnemonic: PANIC (Positive Anode, Negative Is Cathode).',
        ],
      },
      {
        heading: 'Faraday’s Calculation Formulas',
        content:
          'Charge decides how many moles of metal get deposited.',
        keyPoints: [
          'Quantity of electricity: $Q = I \\times t$ (current in Amps $\\times$ time in seconds).',
          '1 Faraday ($1\\,F$) $= 96{,}500\\,C$ (charge of 1 mole of electrons).',
          'Depositing 1 mole of $Na^+$ needs $1\\,F$; $Cu^{2+}$ needs $2\\,F$; $Al^{3+}$ needs $3\\,F$.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Electrolyte', meaning: 'Molten or aqueous ionic compound that conducts electricity by moving ions.' },
      { term: 'Faraday (F)', meaning: 'Charge carried by 1 mole of electrons, equal to $96{,}500\\,C$.' },
      { term: 'Electroplating', meaning: 'Coating a cheap metal with a thin layer of silver, gold, or chromium.' },
    ],
    realWorldExamples: [
      'Jewellers electroplate iron spoons with silver by placing the spoon at the cathode.',
    ],
    memoryTips: [
      'Convert minutes to seconds before using $Q = It$.',
      'Red Cat (Reduction at Cathode), An Ox (Anode Oxidation).',
    ],
    chapterSummary:
      'Positive anodes oxidize anions while negative cathodes reduce cations. Use $Q = It$ and $1\\,F = 96{,}500\\,C$ to find mass deposited.',
    generatedAt: TS,
  },
  {
    topicId: 'chem-equilibrium',
    subjectId: 'chemistry',
    topicName: 'Chemical Equilibrium',
    chapterTitle: 'Chemical Equilibrium',
    subtitle: 'Reversible reactions and predicting shifts with Le Chatelier’s principle.',
    estimatedReadMinutes: 3,
    introduction:
      'In a reversible reaction in a closed container, products turn back into reactants. Dynamic equilibrium happens when forward and backward speeds are equal.',
    sections: [
      {
        heading: 'Le Chatelier’s Principle',
        content:
          'If you disturb a system at equilibrium, it shifts to oppose the change.',
        keyPoints: [
          'Add more reactant → shifts forward toward products.',
          'Increase temperature → shifts toward the endothermic (heat-absorbing) direction.',
          'Increase pressure → shifts toward the side with fewer gas moles.',
          'A catalyst speeds up BOTH ways equally—it does NOT shift equilibrium position.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Dynamic Equilibrium', meaning: 'Forward and reverse reaction rates are equal while concentrations stay constant.' },
      { term: 'Exothermic', meaning: 'Reaction that releases heat ($\\Delta H$ is negative).' },
      { term: 'Endothermic', meaning: 'Reaction that absorbs heat ($\\Delta H$ is positive).' },
    ],
    realWorldExamples: [
      'Keeping a fizzy drink bottle tightly capped keeps dissolved $CO_2$ in equilibrium so the drink stays bubbly.',
    ],
    memoryTips: [
      'Catalysts reach equilibrium FASTER but never increase the final yield.',
    ],
    chapterSummary:
      'Equilibrium balances opposite rates. Predict every shift calmly by asking how the system can undo your change.',
    generatedAt: TS,
  },
  {
    topicId: 'chem-rates',
    subjectId: 'chemistry',
    topicName: 'Rates of Reaction',
    chapterTitle: 'Rates of Reaction',
    subtitle: 'Why some reactions explode in seconds while others take years.',
    estimatedReadMinutes: 3,
    introduction:
      'Reaction rate measures how fast reactants are used up or products form. Particles must collide with enough energy (activation energy) to react.',
    sections: [
      {
        heading: 'Five Factors Affecting Rate',
        content:
          'Anything that causes more frequent or stronger collisions speeds up the reaction.',
        keyPoints: [
          'Concentration (liquids) / Pressure (gases): more crowded particles = faster collisions.',
          'Temperature: hotter particles move faster and hit harder.',
          'Surface area: crushed powder reacts much faster than big lumps.',
          'Catalyst: lowers activation energy without being used up.',
          'Light: speeds up photochemical reactions (e.g., $H_2 + Cl_2$).',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Activation Energy ($E_a$)', meaning: 'Minimum energy colliding particles need before a reaction starts.' },
      { term: 'Catalyst', meaning: 'Substance that speeds up a reaction via a lower-energy path without being consumed.' },
    ],
    realWorldExamples: [
      'Keeping cooked food in a fridge slows down bacterial spoilage by lowering temperature.',
    ],
    memoryTips: [
      'A catalyst lowers $E_a$ only—it NEVER changes $\\Delta H$ (heat of reaction).',
    ],
    chapterSummary:
      'Higher temperature, concentration, surface area, light, or a catalyst boosts effective collisions and speeds up reaction rates.',
    generatedAt: TS,
  },
  {
    topicId: 'chem-organic',
    subjectId: 'chemistry',
    topicName: 'Organic Chemistry',
    chapterTitle: 'Organic Chemistry',
    subtitle: 'Functional groups, naming carbon chains, and key everyday carbon families.',
    estimatedReadMinutes: 4,
    introduction:
      'Organic chemistry studies carbon compounds. Instead of memorizing millions of chemicals, focus on the small functional group that controls each family’s reactions.',
    sections: [
      {
        heading: 'Key Functional Groups & Naming',
        content:
          'Carbon count gives the prefix: Meth (1), Eth (2), Prop (3), But (4), Pent (5), Hex (6).',
        keyPoints: [
          'Alkanols ($-OH$): ethanol; oxidized to alkanoic acids.',
          'Alkanoic acids ($-COOH$): ethanoic acid (vinegar).',
          'Esters ($-COO-$): sweet fruity smell from acid + alkanol.',
          'Isomers share the same molecular formula but different structural arrangements.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Homologous Series', meaning: 'Family of organic compounds sharing a general formula and similar reactions, differing by $-CH_2-$.' },
      { term: 'Functional Group', meaning: 'Specific atom group deciding how an organic molecule reacts.' },
      { term: 'Esterification', meaning: 'Acid + alcohol reacting to produce a sweet-smelling ester + water.' },
    ],
    realWorldExamples: [
      'Palm wine turns sour over days because yeast ethanol oxidizes into ethanoic acid (vinegar).',
    ],
    memoryTips: [
      'Meth-Eth-Prop-But (1, 2, 3, 4 carbons).',
      'Soap making = saponification (fat/oil + hot $NaOH$ → soap + glycerol).',
    ],
    chapterSummary:
      'Carbon families behave consistently by functional group. Learning prefixes and four core groups simplifies organic chemistry dramatically.',
    generatedAt: TS,
  },
  {
    topicId: 'chem-hydrocarbons',
    subjectId: 'chemistry',
    topicName: 'Hydrocarbons',
    chapterTitle: 'Hydrocarbons',
    subtitle: 'Alkanes, alkenes, alkynes, and simple tests for double/triple bonds.',
    estimatedReadMinutes: 4,
    introduction:
      'Hydrocarbons contain only hydrogen and carbon—they make up petroleum, cooking gas, and raw materials for plastics.',
    sections: [
      {
        heading: 'General Formulas & Reactions',
        content:
          'Compare bond type and formula side by side.',
        keyPoints: [
          'Alkanes ($C_nH_{2n+2}$): single bonds (saturated); undergo substitution.',
          'Alkenes ($C_nH_{2n}$): double bond (unsaturated); undergo addition & polymerization.',
          'Alkynes ($C_nH_{2n-2}$): triple bond (unsaturated); undergo addition.',
          'Cracking breaks heavy crude oil molecules into lighter useful petrol and ethene.',
        ],
      },
      {
        heading: 'Simple Unsaturation Test',
        content:
          'Bromine water tells saturated alkanes apart from unsaturated alkenes/alkynes in seconds.',
        keyPoints: [
          'Alkenes and alkynes decolourize reddish-brown bromine water.',
          'Alkanes do NOT decolourize bromine water in the dark.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Saturated', meaning: 'Contains only single carbon–carbon bonds (alkanes).' },
      { term: 'Cracking', meaning: 'Heating large hydrocarbons to split them into smaller useful fuels.' },
      { term: 'Polymerization', meaning: 'Joining many small alkene monomers (like ethene) into long plastics (polythene).' },
    ],
    realWorldExamples: [
      'Cooking gas (LPG) is mostly propane and butane (alkanes), while pure water sachets come from polythene made by polymerizing ethene.',
    ],
    memoryTips: [
      'Formula step down by 2 H each time: $+2$ (ane) $\\rightarrow 0$ (ene) $\\rightarrow -2$ (yne).',
    ],
    chapterSummary:
      'Hydrocarbons divide into alkanes (single), alkenes (double), and alkynes (triple), with bromine water quickly testing unsaturation.',
    generatedAt: TS,
  },
  {
    topicId: 'chem-environmental',
    subjectId: 'chemistry',
    topicName: 'Environmental Chemistry',
    chapterTitle: 'Environmental Chemistry',
    subtitle: 'Air composition, water treatment, hardness, and key chemical pollutants.',
    estimatedReadMinutes: 3,
    introduction:
      'Clean air and safe drinking water keep communities healthy. Chemistry explains how water is purified and how pollutants affect nature.',
    sections: [
      {
        heading: 'Air & Water Hardness',
        content:
          'Dry air contains about 78% nitrogen, 21% oxygen, 0.9% argon, and 0.04% carbon dioxide.',
        keyPoints: [
          'Temporary hardness ($Ca(HCO_3)_2$): removed easily by boiling.',
          'Permanent hardness ($CaSO_4$ / $MgSO_4$): removed by washing soda ($Na_2CO_3$) or ion exchange.',
          'Hard water wastes soap by forming scum but supplies healthy calcium for bones.',
        ],
      },
      {
        heading: 'Water Purification & Air Pollutants',
        content:
          'Town water passes through sedimentation (alum), filtration, and chlorination (kills germs).',
        keyPoints: [
          'CFCs harm the ozone layer; $SO_2$ and $NO_2$ cause acid rain; $CO$ poisons blood.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Hard Water', meaning: 'Water containing dissolved $Ca^{2+}$ or $Mg^{2+}$ ions that stop soap from lathering easily.' },
      { term: 'Chlorination', meaning: 'Adding tiny safe chlorine to kill disease-causing germs in water.' },
      { term: 'Ozone Layer', meaning: 'Upper atmosphere gas ($O_3$) shielding Earth from harmful UV rays.' },
    ],
    realWorldExamples: [
      'Adding alum to muddy pond water makes fine dirt clump together and settle to the bottom.',
    ],
    memoryTips: [
      'Boiling removes ONLY temporary hardness, never permanent hardness.',
    ],
    chapterSummary:
      'Know air percentages, how to remove temporary vs permanent water hardness, purification steps, and major atmospheric pollutants.',
    generatedAt: TS,
  },
];
