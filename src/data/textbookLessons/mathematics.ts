import { StudyLesson } from '../../types';

const TS = 1735689600000;

export const MATHEMATICS_LESSONS: StudyLesson[] = [
  {
    topicId: 'math-indices',
    subjectId: 'mathematics',
    topicName: 'Indices and Logarithms',
    chapterTitle: 'Indices & Logarithms',
    subtitle: 'The core power and log rules that simplify huge numbers effortlessly.',
    estimatedReadMinutes: 4,
    introduction:
      'Indices are shorthand for repeated multiplication; logarithms are simply the reverse—asking what power gives a number.',
    sections: [
      {
        heading: 'Laws of Indices',
        content:
          'Keep bases equal before adding, subtracting, or equating powers.',
        keyPoints: [
          '$a^m \\times a^n = a^{m+n}$ and $\\frac{a^m}{a^n} = a^{m-n}$.',
          '$(a^m)^n = a^{mn}$ and $a^0 = 1$ ($a \\neq 0$).',
          'Negative power: $a^{-n} = \\frac{1}{a^n}$; fractional power: $a^{m/n} = (\\sqrt[n]{a})^m$.',
        ],
      },
      {
        heading: 'Laws of Logarithms',
        content:
          'Switch between log and index form anytime: $\\log_a b = c \\iff a^c = b$.',
        keyPoints: [
          '$\\log(AB) = \\log A + \\log B$.',
          '$\\log(A/B) = \\log A - \\log B$.',
          '$\\log(A^n) = n\\log A$, $\\log_a a = 1$, and $\\log_a 1 = 0$.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Base', meaning: 'The repeated number raised to a power.' },
      { term: 'Logarithm', meaning: 'The exponent needed to turn a base into a given number.' },
    ],
    realWorldExamples: [
      'Because $10^3 = 1000$, we write $\\log_{10} 1000 = 3$.',
    ],
    memoryTips: [
      'Rewrite numbers like $8, 16, 27, 81$ in small prime bases ($2^3, 2^4, 3^3, 3^4$) first.',
    ],
    chapterSummary:
      'Matching prime bases unlocks index equations; pairing $\\log(AB)$, $\\log(A/B)$, and $\\log(A^n)$ clears log problems fast.',
    generatedAt: TS,
  },
  {
    topicId: 'math-algebra',
    subjectId: 'mathematics',
    topicName: 'Algebra & Equations',
    chapterTitle: 'Algebra, Factoring & Quadratics',
    subtitle: 'Linear, simultaneous, and quadratic equations made straightforward.',
    estimatedReadMinutes: 4,
    introduction:
      'Algebra uses letters to represent unknown numbers so you can translate word problems into clean solvable equations.',
    sections: [
      {
        heading: 'Key Algebraic Identities',
        content:
          'Spot these patterns to factor or expand in seconds.',
        keyPoints: [
          'Difference of two squares: $a^2 - b^2 = (a - b)(a + b)$.',
          '$(a + b)^2 = a^2 + 2ab + b^2$ and $(a - b)^2 = a^2 - 2ab + b^2$.',
        ],
      },
      {
        heading: 'Quadratic Equations',
        content:
          'For $ax^2 + bx + c = 0$, solve by factoring or the quadratic formula.',
        keyPoints: [
          'Formula: $x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$.',
          'Sum of roots: $\\alpha + \\beta = -\\frac{b}{a}$; Product of roots: $\\alpha\\beta = \\frac{c}{a}$.',
          'For simultaneous linear equations, use elimination or substitution.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Discriminant', meaning: '$b^2 - 4ac$; tells whether roots are real ($\\ge 0$), equal ($= 0$), or complex ($< 0$).' },
      { term: 'Roots', meaning: 'Solutions (values of $x$) that make a quadratic equation equal zero.' },
    ],
    realWorldExamples: [
      'A rectangular farm’s area and perimeter turn neatly into a quadratic equation for its side lengths.',
    ],
    memoryTips: [
      'Always double-check signs when moving terms across the equals sign.',
    ],
    chapterSummary:
      'Memorize difference of squares, the quadratic formula, and sum/product of roots to solve algebra smoothly.',
    generatedAt: TS,
  },
  {
    topicId: 'math-number-bases',
    subjectId: 'mathematics',
    topicName: 'Number Bases',
    chapterTitle: 'Number Bases (Binary, Octal & Base 10)',
    subtitle: 'Converting smoothly between base 10 and any other base.',
    estimatedReadMinutes: 3,
    introduction:
      'Daily counting uses base 10 (digits 0–9), computers use base 2 (digits 0–1), and other bases use digits strictly smaller than the base.',
    sections: [
      {
        heading: 'Two Conversion Rules',
        content:
          'Always pass through base 10 if jumping from one non-decimal base to another.',
        keyPoints: [
          'Any base $\\rightarrow$ Base 10: expand using powers of the base (e.g., $101_2 = 1(2^2)+0(2^1)+1(2^0) = 5_{10}$).',
          'Base 10 $\\rightarrow$ Any base: divide repeatedly by the new base and read remainders from BOTTOM to TOP.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Binary', meaning: 'Base-2 number system using only digits 0 and 1.' },
      { term: 'Base Limit', meaning: 'The largest single digit in base $b$ is always $b - 1$.' },
    ],
    realWorldExamples: [
      'Every smartphone stores photos, songs, and apps using binary 0s and 1s.',
    ],
    memoryTips: [
      'Read division remainders upward (last remainder becomes the first digit).',
    ],
    chapterSummary:
      'Expand powers to reach base 10, divide repeatedly and read remainders upward to leave base 10.',
    generatedAt: TS,
  },
  {
    topicId: 'math-fractions',
    subjectId: 'mathematics',
    topicName: 'Fractions and Decimals',
    chapterTitle: 'Fractions, Percentages & Ratios',
    subtitle: 'Fast arithmetic, percentage change, simple interest, and ratio sharing.',
    estimatedReadMinutes: 3,
    introduction:
      'Fractions, decimals, percentages, and ratios are four ways of showing parts of a whole.',
    sections: [
      {
        heading: 'High-Use Everyday Formulas',
        content:
          'Keep denominators identical when adding fractions, and convert percentages over 100.',
        keyPoints: [
          'Percentage change $= \\frac{\\text{New} - \\text{Old}}{\\text{Old}} \\times 100\\%$.',
          'Simple Interest: $I = \\frac{PRT}{100}$; Amount $= P + I$.',
          'Ratio sharing: $\\text{Share} = \\frac{\\text{part}}{\\text{total parts}} \\times \\text{amount}$.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Percentage Profit', meaning: '$\\frac{\\text{Selling Price} - \\text{Cost Price}}{\\text{Cost Price}} \\times 100\\%$.' },
      { term: 'Significant Figures', meaning: 'Digits counting from the first non-zero digit.' },
    ],
    realWorldExamples: [
      'A 20% discount on a ₦5,000 textbook reduces the price by ₦1,000 to ₦4,000.',
    ],
    memoryTips: [
      'Profit or loss percentage is ALWAYS divided by the COST price, never selling price.',
    ],
    chapterSummary:
      'Keep denominators aligned, divide percentage profit by cost price, and apply $I = PRT/100$ directly.',
    generatedAt: TS,
  },
  {
    topicId: 'math-sets',
    subjectId: 'mathematics',
    topicName: 'Sets',
    chapterTitle: 'Sets & Venn Diagrams',
    subtitle: 'Union, intersection, complements, and two-set survey formulas.',
    estimatedReadMinutes: 3,
    introduction:
      'A set is a clear collection of distinct items. Venn diagrams turn confusing survey word problems into effortless subtraction.',
    sections: [
      {
        heading: 'Core Set Operations',
        content:
          'Know the three main symbols cleanly.',
        keyPoints: [
          'Union ($A \\cup B$): everything in $A$, $B$, or both.',
          'Intersection ($A \\cap B$): only items shared by BOTH $A$ and $B$.',
          'Complement ($A\'$): items outside $A$ inside the universal set $U$.',
          'Two-set formula: $n(A \\cup B) = n(A) + n(B) - n(A \\cap B)$.',
          'Number of subsets for $n$ elements: $2^n$.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Universal Set (U)', meaning: 'Complete set containing all items under discussion.' },
      { term: 'Disjoint Sets', meaning: 'Two sets with no elements in common ($A \\cap B = \\emptyset$).' },
    ],
    realWorldExamples: [
      'If 30 students like Biology, 25 like Chemistry, and 10 like both, the total liking at least one is $30 + 25 - 10 = 45$.',
    ],
    memoryTips: [
      'Fill the MIDDLE intersection of a Venn diagram FIRST, then subtract to fill each outer side.',
    ],
    chapterSummary:
      'Start Venn diagrams in the middle overlap and use $n(A \\cup B) = n(A) + n(B) - n(A \\cap B)$.',
    generatedAt: TS,
  },
  {
    topicId: 'math-variation',
    subjectId: 'mathematics',
    topicName: 'Variation',
    chapterTitle: 'Direct, Inverse, Joint & Partial Variation',
    subtitle: 'Finding the constant k first to answer every variation problem accurately.',
    estimatedReadMinutes: 3,
    introduction:
      'Variation connects quantities smoothly using a constant of proportionality ($k$).',
    sections: [
      {
        heading: 'Four Variation Types',
        content:
          'Always replace the proportionality sign ($\\propto$) with "$= k$" first.',
        keyPoints: [
          'Direct: $y \\propto x \\Rightarrow y = kx$.',
          'Inverse: $y \\propto \\frac{1}{x} \\Rightarrow y = \\frac{k}{x}$.',
          'Joint: $y \\propto xz \\Rightarrow y = kxz$.',
          'Partial: $y = a + bx$ (sum of a fixed constant plus a varying part; solve as simultaneous equations).',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Constant of Proportionality (k)', meaning: 'Fixed number linking two varying quantities.' },
    ],
    realWorldExamples: [
      'More painters finish a house in fewer days—classic inverse variation.',
    ],
    memoryTips: [
      'Step 1: Write formula with $k$. Step 2: Plug first pair to find $k$. Step 3: Solve the question.',
    ],
    chapterSummary:
      'Convert prose into an equation with $k$, solve for $k$ using given values, and substitute cleanly.',
    generatedAt: TS,
  },
  {
    topicId: 'math-geometry',
    subjectId: 'mathematics',
    topicName: 'Geometry',
    chapterTitle: 'Angles, Polygons & Circle Theorems',
    subtitle: 'Fast angle rules for parallel lines, triangles, polygons, and circles.',
    estimatedReadMinutes: 4,
    introduction:
      'Geometry rewards spotting shapes and angle relationships immediately—most problems reduce to one-line arithmetic.',
    sections: [
      {
        heading: 'Angle & Polygon Rules',
        content:
          'Memorize the polygon sum formulas.',
        keyPoints: [
          'Angles on a straight line $= 180^\\circ$; around a point $= 360^\\circ$; in a triangle $= 180^\\circ$.',
          'Sum of interior angles of $n$-sided polygon: $(n - 2) \\times 180^\\circ$.',
          'Each exterior angle of a regular polygon: $\\frac{360^\\circ}{n}$.',
        ],
      },
      {
        heading: 'Top Circle Theorems',
        content:
          'Look closely at chords, diameters, and tangents.',
        keyPoints: [
          'Angle at centre $= 2 \\times$ angle at circumference (same arc).',
          'Angle in a semicircle $= 90^\\circ$.',
          'Opposite angles of a cyclic quadrilateral add up to $180^\\circ$.',
          'A tangent meets a radius at $90^\\circ$.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Cyclic Quadrilateral', meaning: 'Four-sided shape with all four corners touching a circle’s edge.' },
      { term: 'Tangent', meaning: 'Straight line touching a circle at exactly one point.' },
    ],
    realWorldExamples: [
      'Carpenters check right angles and roof slopes using triangle angle sums.',
    ],
    memoryTips: [
      'Sum of EXTERIOR angles of ANY convex polygon is always $360^\\circ$.',
    ],
    chapterSummary:
      'Combine straight-line rules, $(n-2)\\times 180^\\circ$, and the four core circle theorems for quick marks.',
    generatedAt: TS,
  },
  {
    topicId: 'math-mensuration',
    subjectId: 'mathematics',
    topicName: 'Mensuration',
    chapterTitle: 'Area, Surface Area & Volume',
    subtitle: 'Essential 2D area and 3D volume formulas in one clean sheet.',
    estimatedReadMinutes: 4,
    introduction:
      'Mensuration calculates lengths, areas, and volumes of everyday shapes like tanks, cones, balls, and rings.',
    sections: [
      {
        heading: '2D & 3D Formulas',
        content:
          'Check whether a question asks for radius ($r$) or diameter ($d = 2r$) first!',
        keyPoints: [
          'Circle: $C = 2\\pi r$, $A = \\pi r^2$; Sector area $= \\frac{\\theta}{360}\\pi r^2$.',
          'Trapezium area $= \\frac{1}{2}(a + b)h$.',
          'Cylinder: $V = \\pi r^2 h$; Curved surface $= 2\\pi rh$.',
          'Cone: $V = \\frac{1}{3}\\pi r^2 h$; Curved surface $= \\pi r l$.',
          'Sphere: $V = \\frac{4}{3}\\pi r^3$; Surface area $= 4\\pi r^2$.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Slant Height (l)', meaning: 'Slanted edge of a cone: $l = \\sqrt{r^2 + h^2}$.' },
      { term: 'Arc Length', meaning: '$\\frac{\\theta}{360} \\times 2\\pi r$.' },
    ],
    realWorldExamples: [
      'Cylindrical water tanks use $V = \\pi r^2 h$ to find how many litres they store ($1\\,m^3 = 1000\\,L$).',
    ],
    memoryTips: [
      'Always halve the diameter before substituting $r$.',
      'Cone volume is always $\\frac{1}{3}$ of the matching cylinder.',
    ],
    chapterSummary:
      'Keep circle, sector, cylinder, cone, and sphere formulas fresh and double-check radius vs diameter.',
    generatedAt: TS,
  },
  {
    topicId: 'math-trig',
    subjectId: 'mathematics',
    topicName: 'Trigonometry',
    chapterTitle: 'Trigonometry & Bearings',
    subtitle: 'SOH CAH TOA, Pythagoras, special angles, and sine/cosine rules.',
    estimatedReadMinutes: 4,
    introduction:
      'Trigonometry links side lengths and angles inside triangles—essential for heights, distances, and bearings.',
    sections: [
      {
        heading: 'Right-Angled Triangles & Special Angles',
        content:
          'Start with Pythagoras ($c^2 = a^2 + b^2$) and SOH CAH TOA.',
        keyPoints: [
          '$\\sin\\theta = \\frac{\\text{Opp}}{\\text{Hyp}}$, $\\cos\\theta = \\frac{\\text{Adj}}{\\text{Hyp}}$, $\\tan\\theta = \\frac{\\text{Opp}}{\\text{Adj}}$.',
          'Identity: $\\sin^2\\theta + \\cos^2\\theta = 1$.',
          'Special values: $\\sin 30^\\circ = \\frac{1}{2}$, $\\cos 60^\\circ = \\frac{1}{2}$, $\\tan 45^\\circ = 1$.',
          'Sine rule: $\\frac{a}{\\sin A} = \\frac{b}{\\sin B}$; Cosine rule: $a^2 = b^2 + c^2 - 2bc\\cos A$.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Angle of Elevation', meaning: 'Angle measured UPWARD from the horizontal line to a high object.' },
      { term: 'Three-Figure Bearing', meaning: 'Clockwise angle measured from North, written with 3 digits (e.g., $045^\\circ$).' },
    ],
    realWorldExamples: [
      'Surveyors measure a mast’s height from the ground using distance and angle of elevation with $\\tan\\theta$.',
    ],
    memoryTips: [
      'Pythagorean triples save huge time: $(3, 4, 5)$, $(5, 12, 13)$, $(8, 15, 17)$.',
    ],
    chapterSummary:
      'Combine SOH CAH TOA, special angles, and sine/cosine rules to tackle triangles and bearings rapidly.',
    generatedAt: TS,
  },
  {
    topicId: 'math-coord',
    subjectId: 'mathematics',
    topicName: 'Coordinate Geometry',
    chapterTitle: 'Coordinate Geometry & Straight Lines',
    subtitle: 'Distance, midpoint, gradient, parallel and perpendicular lines.',
    estimatedReadMinutes: 3,
    introduction:
      'Coordinate geometry turns flat points $(x, y)$ into straight-line equations you can calculate algebraically.',
    sections: [
      {
        heading: 'Four Essential Line Formulas',
        content:
          'Given two points $A(x_1, y_1)$ and $B(x_2, y_2)$:',
        keyPoints: [
          'Distance: $d = \\sqrt{(x_2 - x_1)^2 + (y_2 - y_1)^2}$.',
          'Midpoint: $M = \\left(\\frac{x_1 + x_2}{2},\\, \\frac{y_1 + y_2}{2}\\right)$.',
          'Gradient (slope): $m = \\frac{y_2 - y_1}{x_2 - x_1}$.',
          'Line equation: $y = mx + c$; Parallel lines have $m_1 = m_2$; Perpendicular lines have $m_1 m_2 = -1$.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Gradient (m)', meaning: 'Steepness of a straight line (rise divided by run).' },
      { term: 'y-intercept (c)', meaning: 'Point where a line crosses the vertical $y$-axis.' },
    ],
    realWorldExamples: [
      'Map apps calculate distance and routes between two GPS coordinates using these same formulas.',
    ],
    memoryTips: [
      'For perpendicular slope, flip the fraction AND change the sign (e.g., $\\frac{2}{3} \\rightarrow -\\frac{3}{2}$).',
    ],
    chapterSummary:
      'Distance, midpoint, gradient, and $y = mx + c$ solve nearly all coordinate geometry questions in seconds.',
    generatedAt: TS,
  },
  {
    topicId: 'math-stats',
    subjectId: 'mathematics',
    topicName: 'Statistics',
    chapterTitle: 'Statistics & Data Summary',
    subtitle: 'Mean, median, mode, range, and standard deviation basics.',
    estimatedReadMinutes: 3,
    introduction:
      'Statistics summarizes raw numbers so trends and averages become crystal clear at a glance.',
    sections: [
      {
        heading: 'Averages & Spread',
        content:
          'Always arrange raw data from smallest to largest before finding median or range.',
        keyPoints: [
          'Mean: $\\bar{x} = \\frac{\\sum x}{n}$ (or $\\frac{\\sum fx}{\\sum f}$ for grouped data).',
          'Median: middle value after sorting in order.',
          'Mode: value appearing most often.',
          'Range $= \\text{Largest} - \\text{Smallest}$; Variance $= \\frac{\\sum (x - \\bar{x})^2}{n}$; $SD = \\sqrt{\\text{Variance}}$.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Standard Deviation', meaning: 'Measure of how widely numbers spread away from the mean.' },
      { term: 'Pie Chart Angle', meaning: '$\\frac{\\text{category}}{\\text{total}} \\times 360^\\circ$.' },
    ],
    realWorldExamples: [
      'Class teachers compare term performance using mean score and spread of marks.',
    ],
    memoryTips: [
      'Never calculate the median before sorting the numbers in order!',
    ],
    chapterSummary:
      'Sort first for median/range, multiply $f \\times x$ for frequency tables, and use $\\times 360^\\circ$ for pie charts.',
    generatedAt: TS,
  },
  {
    topicId: 'math-probability',
    subjectId: 'mathematics',
    topicName: 'Probability',
    chapterTitle: 'Probability',
    subtitle: 'Measuring chance from coins, dice, and coloured ball selections.',
    estimatedReadMinutes: 3,
    introduction:
      'Probability puts a number between 0 (impossible) and 1 (certain) on how likely an event is.',
    sections: [
      {
        heading: 'Core Chance Rules',
        content:
          'Write probability as a simple reduced fraction.',
        keyPoints: [
          '$P(E) = \\frac{\\text{Favourable outcomes}}{\\text{Total possible outcomes}}$.',
          'Complement: $P(\\text{not } E) = 1 - P(E)$.',
          'OR (mutually exclusive): ADD probabilities.',
          'AND (independent events): MULTIPLY probabilities.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Sample Space', meaning: 'List of all possible outcomes (a coin has 2; a die has 6; two dice give 36).' },
      { term: 'Without Replacement', meaning: 'Total items drop by 1 after the first pick.' },
    ],
    realWorldExamples: [
      'Picking a red ball from a bag holding 3 red and 7 blue balls gives probability $\\frac{3}{10}$.',
    ],
    memoryTips: [
      'Check carefully whether a question says "WITH replacement" or "WITHOUT replacement".',
    ],
    chapterSummary:
      'Divide favourable by total outcomes, add for OR, multiply for AND, and watch replacement wording.',
    generatedAt: TS,
  },
  {
    topicId: 'math-calculus',
    subjectId: 'mathematics',
    topicName: 'Calculus',
    chapterTitle: 'Calculus: Differentiation & Integration',
    subtitle: 'Power rule derivatives, turning points, and basic integrals made friendly.',
    estimatedReadMinutes: 4,
    introduction:
      'Calculus studies rates of change (differentiation) and area/totals (integration). Just two power rules solve nearly every exam item.',
    sections: [
      {
        heading: 'Differentiation (Rate & Gradient)',
        content:
          'Multiply by the power, then subtract 1 from the power.',
        keyPoints: [
          'If $y = ax^n$, then $\\frac{dy}{dx} = anx^{n-1}$.',
          'Derivative of any constant $= 0$.',
          'At a maximum or minimum turning point, $\\frac{dy}{dx} = 0$.',
          'Velocity $v = \\frac{ds}{dt}$; Acceleration $a = \\frac{dv}{dt}$.',
        ],
      },
      {
        heading: 'Integration (Reverse of Differentiation)',
        content:
          'Add 1 to the power, then divide by the new power.',
        keyPoints: [
          '$\\int ax^n\\,dx = \\frac{ax^{n+1}}{n+1} + C$ ($n \\neq -1$).',
          'Definite integrals drop $+C$ and compute Upper limit minus Lower limit.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Derivative ($dy/dx$)', meaning: 'Instantaneous slope/gradient of a curve at any point.' },
      { term: 'Turning Point', meaning: 'Peak or valley on a curve where slope equals zero.' },
    ],
    realWorldExamples: [
      'Differentiating distance with respect to time immediately gives a moving car’s speed.',
    ],
    memoryTips: [
      'Differentiate = multiply & subtract 1; Integrate = add 1 & divide.',
    ],
    chapterSummary:
      'Master the power rule for both differentiation and integration, and set $dy/dx = 0$ to find turning points.',
    generatedAt: TS,
  },
];
