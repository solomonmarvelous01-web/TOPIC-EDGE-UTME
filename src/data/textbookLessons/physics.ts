import { StudyLesson } from '../../types';

const TS = 1735689600000;

export const PHYSICS_LESSONS: StudyLesson[] = [
  {
    topicId: 'phy-motion',
    subjectId: 'physics',
    topicName: 'Motion',
    chapterTitle: 'Motion & Equations of Kinematics',
    subtitle: 'Speed, velocity, acceleration, graphs, and the four essential SUVAT equations.',
    estimatedReadMinutes: 4,
    introduction:
      'Motion describes how an object changes position over time. Almost every Physics calculation starts here—keep the four equations of motion at your fingertips.',
    sections: [
      {
        heading: 'Scalars vs Vectors in Motion',
        content:
          'Distance and speed measure size only (scalars). Displacement, velocity, and acceleration include direction (vectors).',
        keyPoints: [
          'Speed $= \\frac{\\text{distance}}{\\text{time}}$ ($m/s$); Velocity $= \\frac{\\text{displacement}}{\\text{time}}$.',
          'Acceleration $a = \\frac{v - u}{t}$ ($m/s^2$).',
          'Slope of a distance–time graph = speed; slope of a velocity–time graph = acceleration; area under a $v–t$ graph = distance.',
        ],
      },
      {
        heading: 'Essential Equations of Motion',
        content:
          'Use these when acceleration ($a$) is constant. For falling bodies, replace $a$ with $g \\approx 10\\,m/s^2$.',
        keyPoints: [
          '$v = u + at$',
          '$s = ut + \\frac{1}{2}at^2$',
          '$v^2 = u^2 + 2as$',
          '$s = \\frac{(u + v)}{2} t$',
        ],
      },
      {
        heading: 'Projectile Tips',
        content:
          'For a ball thrown at angle $\\theta$ with speed $u$, horizontal speed stays constant while gravity slows vertical motion.',
        keyPoints: [
          'Time of flight: $T = \\frac{2u\\sin\\theta}{g}$.',
          'Maximum height: $H = \\frac{u^2\\sin^2\\theta}{2g}$.',
          'Maximum range happens at $\\theta = 45^\\circ$: $R = \\frac{u^2\\sin 2\\theta}{g}$.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Velocity', meaning: 'Rate of change of displacement in a given direction ($m/s$).' },
      { term: 'Acceleration', meaning: 'Rate of change of velocity per second ($m/s^2$).' },
      { term: 'Deceleration', meaning: 'Negative acceleration when an object slows down.' },
    ],
    realWorldExamples: [
      'A footballer kicking a free kick gets the longest horizontal distance when launching near $45^\\circ$.',
    ],
    memoryTips: [
      'Starting from rest always means $u = 0$. Coming to a stop always means $v = 0$.',
      'At maximum height of a vertical throw, vertical speed $v = 0$ momentarily.',
    ],
    chapterSummary:
      'Know the difference between speed and velocity, read slopes/areas of $v–t$ graphs, and memorize the four constant-acceleration equations.',
    generatedAt: TS,
  },
  {
    topicId: 'phy-electricity',
    subjectId: 'physics',
    topicName: 'Electricity',
    chapterTitle: 'Electricity & Circuits',
    subtitle: 'Current, voltage, resistance, Ohm’s law, series/parallel circuits, and electrical power.',
    estimatedReadMinutes: 4,
    introduction:
      'Electricity moves charge around a closed path. Mastering Ohm’s law and series vs parallel rules solves almost every circuit problem quickly.',
    sections: [
      {
        heading: 'Core Electrical Formulas',
        content:
          'Check units first: Amps ($A$), Volts ($V$), Ohms ($\\Omega$), Coulombs ($C$), and Watts ($W$).',
        keyPoints: [
          'Charge: $Q = It$.',
          'Ohm’s Law: $V = IR$.',
          'Power: $P = IV = I^2R = \\frac{V^2}{R}$.',
          'Electrical Energy: $E = Pt = IVt$ (in Joules; billing uses $kWh$).',
        ],
      },
      {
        heading: 'Series vs Parallel Circuits',
        content:
          'The way resistors are wired completely changes current and total resistance.',
        keyPoints: [
          'Series: same current everywhere; $R_T = R_1 + R_2 + R_3$.',
          'Parallel: same voltage across branches; $\\frac{1}{R_T} = \\frac{1}{R_1} + \\frac{1}{R_2}$.',
          'EMF with internal resistance ($r$): $E = I(R + r)$.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Ohm’s Law', meaning: 'Current through a metal conductor is proportional to voltage at constant temperature ($V = IR$).' },
      { term: 'EMF (E)', meaning: 'Total energy supplied per coulomb of charge by a cell.' },
      { term: 'Kilowatt-hour (kWh)', meaning: 'Commercial unit of electrical energy ($1\\,kWh = 1\\,unit$).' },
    ],
    realWorldExamples: [
      'Home bulbs are wired in parallel so switching off one bulb never turns off the rest of the house.',
    ],
    memoryTips: [
      'For two resistors in parallel, quick shortcut: $R_T = \\frac{R_1 R_2}{R_1 + R_2}$.',
      'Always wire an ammeter in series and a voltmeter in parallel.',
    ],
    chapterSummary:
      'Combine $V = IR$, $P = IV$, and series/parallel formulas cleanly to analyze any direct-current circuit.',
    generatedAt: TS,
  },
  {
    topicId: 'phy-measurements',
    subjectId: 'physics',
    topicName: 'Measurements and Units',
    chapterTitle: 'Measurements, Units & Dimensions',
    subtitle: 'Fundamental SI units, derived quantities, and everyday measuring tools.',
    estimatedReadMinutes: 3,
    introduction:
      'Accurate physics starts with standard SI units so scientists around the world speak the same number language.',
    sections: [
      {
        heading: 'Fundamental Quantities & Units',
        content:
          'Derived quantities (force, speed, pressure) are built by combining these base quantities.',
        keyPoints: [
          'Length: metre ($m$); Mass: kilogram ($kg$); Time: second ($s$).',
          'Temperature: kelvin ($K$); Current: ampere ($A$).',
          'Derived examples: Force ($N = kg\\cdot m/s^2$), Energy ($J = N\\cdot m$), Pressure ($Pa = N/m^2$).',
        ],
      },
      {
        heading: 'Instruments & Reading Accuracy',
        content:
          'Choose the right tool for the size being measured.',
        keyPoints: [
          'Metre rule: accuracy $0.1\\,cm$ ($1\\,mm$).',
          'Vernier calipers: accuracy $0.01\\,cm$ ($0.1\\,mm$)—ideal for pipe diameters.',
          'Micrometer screw gauge: accuracy $0.001\\,cm$ ($0.01\\,mm$)—ideal for thin wire thickness.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Scalar Quantity', meaning: 'Has size only (mass, time, speed, temperature, energy).' },
      { term: 'Vector Quantity', meaning: 'Has both size and direction (force, velocity, weight, displacement).' },
      { term: 'Dimensions', meaning: 'Expressing a quantity using Mass ($M$), Length ($L$), and Time ($T$).' },
    ],
    realWorldExamples: [
      'A tailor uses a tape rule, while a mechanic measures thin cylinder bolts with a micrometer screw gauge.',
    ],
    memoryTips: [
      'Precision step down by 10: Rule ($0.1\\,cm$) → Vernier ($0.01\\,cm$) → Micrometer ($0.001\\,cm$).',
    ],
    chapterSummary:
      'Know the five main SI base units, distinguish scalars from vectors, and match instruments to their reading accuracy.',
    generatedAt: TS,
  },
  {
    topicId: 'phy-forces',
    subjectId: 'physics',
    topicName: 'Forces',
    chapterTitle: 'Forces, Friction & Newton’s Laws',
    subtitle: 'How pushes and pulls cause motion, balance, momentum, and friction.',
    estimatedReadMinutes: 4,
    introduction:
      'A force is a push or pull measured in Newtons ($N$). Newton’s three laws explain why stationary things stay put and why moving things accelerate.',
    sections: [
      {
        heading: 'Newton’s Laws & Key Formulas',
        content:
          'Unbalanced net force creates acceleration proportional to the force.',
        keyPoints: [
          '1st Law (Inertia): objects resist changes in motion unless acted on by a net force.',
          '2nd Law: $F = ma$.',
          '3rd Law: every action has an equal and opposite reaction.',
          'Weight: $W = mg$; Momentum: $p = mv$; Impulse: $Ft = mv - mu$.',
        ],
      },
      {
        heading: 'Friction & Hooke’s Law',
        content:
          'Friction opposes sliding; springs stretch smoothly up to their elastic limit.',
        keyPoints: [
          'Limiting friction: $F_r = \\mu R$ (depends on surface roughness, not area).',
          'Hooke’s law: $F = ke$ ($k$ = spring constant, $e$ = extension).',
          'Moment of a force (torque): $M = F \\times d$ (balanced when clockwise = anticlockwise moments).',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Momentum', meaning: 'Mass multiplied by velocity ($p = mv$, unit $kg\\cdot m/s$).' },
      { term: 'Equilibrium', meaning: 'State where net force and net turning moment both equal zero.' },
      { term: 'Elastic Limit', meaning: 'Point beyond which a stretched spring fails to return to original length.' },
    ],
    realWorldExamples: [
      'A seatbelt protects passengers from flying forward due to inertia when a bus brakes suddenly.',
    ],
    memoryTips: [
      'Mass stays constant everywhere; weight ($mg$) changes with gravity.',
      'Friction is reduced by oil, grease, ball bearings, or streamlining.',
    ],
    chapterSummary:
      'Apply $F = ma$, momentum conservation, Hooke’s law ($F = ke$), and balanced moments to solve force questions cleanly.',
    generatedAt: TS,
  },
  {
    topicId: 'phy-energy',
    subjectId: 'physics',
    topicName: 'Work, Energy and Power',
    chapterTitle: 'Work, Energy, Power & Machines',
    subtitle: 'Calculating energy, speed of doing work, and simple machine efficiency.',
    estimatedReadMinutes: 4,
    introduction:
      'Work happens whenever a force moves an object. Energy is the ability to do work, and power tells you how fast that work is done.',
    sections: [
      {
        heading: 'Core Work, Energy & Power Formulas',
        content:
          'All work and energy values use Joules ($J$); power uses Watts ($W = J/s$).',
        keyPoints: [
          'Work: $W = F \\times d$ (or $Fd\\cos\\theta$ at an angle).',
          'Kinetic Energy: $KE = \\frac{1}{2}mv^2$.',
          'Potential Energy: $PE = mgh$.',
          'Power: $P = \\frac{W}{t} = Fv$.',
        ],
      },
      {
        heading: 'Simple Machines & Efficiency',
        content:
          'Machines make work easier—efficiency measures how much input energy becomes useful output.',
        keyPoints: [
          'Mechanical Advantage: $MA = \\frac{\\text{Load}}{\\text{Effort}}$.',
          'Velocity Ratio: $VR = \\frac{\\text{Effort distance}}{\\text{Load distance}}$.',
          'Efficiency: $\\eta = \\frac{MA}{VR} \\times 100\\%$.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Conservation of Energy', meaning: 'Energy cannot be created or destroyed, only converted from one form to another.' },
      { term: 'Power', meaning: 'Rate of doing work or transferring energy per second (Watts).' },
      { term: 'Efficiency', meaning: 'Percentage of input work converted to useful output (always below 100% due to friction).' },
    ],
    realWorldExamples: [
      'Water held behind Kainji Dam holds potential energy that turns into kinetic and electrical energy as it falls through turbines.',
    ],
    memoryTips: [
      'Doubling speed quadruples kinetic energy because $KE \\propto v^2$.',
    ],
    chapterSummary:
      'Use $W = Fd$, $PE = mgh$, $KE = \\frac{1}{2}mv^2$, $P = W/t$, and $\\eta = (MA/VR)\\times 100\\%$ for every energy and machine problem.',
    generatedAt: TS,
  },
  {
    topicId: 'phy-heat',
    subjectId: 'physics',
    topicName: 'Heat and Temperature',
    chapterTitle: 'Heat, Temperature & Thermal Expansion',
    subtitle: 'Temperature scales, heat capacity, latent heat, and heat transfer methods.',
    estimatedReadMinutes: 4,
    introduction:
      'Temperature measures how hot something is (average kinetic energy), while heat is thermal energy moving from hotter to cooler places.',
    sections: [
      {
        heading: 'Essential Heat Formulas',
        content:
          'Check whether temperature changes or state changes (melting/boiling).',
        keyPoints: [
          'Temperature change: $Q = mc\\Delta\\theta$ ($c$ = specific heat capacity).',
          'State change (constant temperature): $Q = mL$ ($L$ = specific latent heat).',
          'Kelvin conversion: $K = ^\\circ C + 273$.',
          'Linear expansivity: $\\alpha = \\frac{L_2 - L_1}{L_1 \\Delta\\theta}$.',
        ],
      },
      {
        heading: 'Three Modes of Heat Transfer',
        content:
          'Heat moves through solids, fluids, or empty space differently.',
        keyPoints: [
          'Conduction: particle vibration mainly in solids (metals conduct best).',
          'Convection: rising warm currents in liquids and gases.',
          'Radiation: infrared waves travelling even through a vacuum (black dull surfaces absorb and radiate best).',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Specific Heat Capacity (c)', meaning: 'Heat required to raise $1\\,kg$ of a substance by $1\\,K$ ($J/kg\\cdot K$).' },
      { term: 'Latent Heat (L)', meaning: 'Heat absorbed or released during melting or boiling with no temperature change.' },
    ],
    realWorldExamples: [
      'A thermos flask uses a vacuum (stops conduction/convection) and silvered walls (reflects radiation) to keep tea hot.',
    ],
    memoryTips: [
      'No temperature change during melting/boiling → use $Q = mL$, NOT $mc\\Delta\\theta$.',
    ],
    chapterSummary:
      'Match temperature change to $mc\\Delta\\theta$, state change to $mL$, and know how conduction, convection, and radiation transfer heat.',
    generatedAt: TS,
  },
  {
    topicId: 'phy-waves',
    subjectId: 'physics',
    topicName: 'Waves',
    chapterTitle: 'Waves & Wave Behaviour',
    subtitle: 'Wave speed equation, transverse vs longitudinal waves, and key wave actions.',
    estimatedReadMinutes: 3,
    introduction:
      'A wave transfers energy from place to place without carrying the medium along with it—from water ripples to radio and light.',
    sections: [
      {
        heading: 'Wave Types & Core Equation',
        content:
          'Every wave obeys the same single speed formula.',
        keyPoints: [
          'Wave equation: $v = f\\lambda$ (speed = frequency $\\times$ wavelength).',
          'Period and frequency: $T = \\frac{1}{f}$.',
          'Transverse waves vibrate perpendicular to travel (light, water waves, all EM waves).',
          'Longitudinal waves vibrate parallel to travel (sound waves, slinky compression).',
        ],
      },
      {
        heading: 'Five Wave Properties',
        content:
          'All waves reflect, refract, diffract, and interfere. Only transverse waves can be polarized.',
        keyPoints: [
          'Diffraction bends waves around corners/gaps.',
          'Polarization proves light is a transverse wave.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Wavelength ($\\lambda$)', meaning: 'Distance between two successive crests or compressions (metres).' },
      { term: 'Frequency (f)', meaning: 'Number of complete cycles per second (Hertz, $Hz$).' },
      { term: 'Amplitude', meaning: 'Maximum displacement from the rest line (measures energy/loudness).' },
    ],
    realWorldExamples: [
      'You can hear someone speaking around a classroom corner because sound waves diffract through the doorway.',
    ],
    memoryTips: [
      'Only transverse waves can be polarized—sound (longitudinal) can NEVER be polarized.',
    ],
    chapterSummary:
      'Use $v = f\\lambda$ across every wave type, and remember that polarization belongs solely to transverse waves.',
    generatedAt: TS,
  },
  {
    topicId: 'phy-sound',
    subjectId: 'physics',
    topicName: 'Sound',
    chapterTitle: 'Sound, Echoes & Resonance',
    subtitle: 'How sound travels, why pitch and loudness differ, and echo distance math.',
    estimatedReadMinutes: 3,
    introduction:
      'Sound is a longitudinal mechanical wave produced by vibrating objects—it needs a material medium and cannot travel through a vacuum.',
    sections: [
      {
        heading: 'Speed, Echoes & Pipes',
        content:
          'Sound travels fastest in solids, slower in liquids, and slowest in air ($\\approx 330\\,m/s$).',
        keyPoints: [
          'Echo distance (there and back): $d = \\frac{v \\times t}{2}$.',
          'Pitch depends on frequency; loudness depends on amplitude; quality depends on overtones.',
          'Closed pipe fundamental: $f_0 = \\frac{v}{4L}$; Open pipe fundamental: $f_0 = \\frac{v}{2L}$.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Echo', meaning: 'Sound reflected back cleanly from a distant hard surface.' },
      { term: 'Resonance', meaning: 'Large vibration when an external frequency matches an object’s natural frequency.' },
      { term: 'Ultrasound', meaning: 'High-frequency sound above $20{,}000\\,Hz$ beyond human hearing.' },
    ],
    realWorldExamples: [
      'Ships measure ocean depth by timing how long sonar pulses echo back from the seabed.',
    ],
    memoryTips: [
      'Always divide by 2 for echo distance problems because the sound travels out AND back.',
      'Human hearing range: $20\\,Hz$ to $20{,}000\\,Hz$.',
    ],
    chapterSummary:
      'Sound travels fastest in solids, cannot cross a vacuum, and obeys $d = vt/2$ for echoes.',
    generatedAt: TS,
  },
  {
    topicId: 'phy-light',
    subjectId: 'physics',
    topicName: 'Light',
    chapterTitle: 'Light, Mirrors, Lenses & Refraction',
    subtitle: 'Reflection, Snell’s law, mirrors, lenses, and real vs virtual images.',
    estimatedReadMinutes: 4,
    introduction:
      'Light travels in straight lines at $3 \\times 10^8\\,m/s$ in a vacuum. Mirrors reflect light, while lenses and prisms bend (refract) it.',
    sections: [
      {
        heading: 'Refraction & Mirror/Lens Formulas',
        content:
          'One clean formula works for both curved mirrors and thin lenses.',
        keyPoints: [
          'Snell’s law: $n = \\frac{\\sin i}{\\sin r} = \\frac{\\text{Real depth}}{\\text{Apparent depth}} = \\frac{c}{v}$.',
          'Mirror / lens formula: $\\frac{1}{f} = \\frac{1}{u} + \\frac{1}{v}$.',
          'Magnification: $m = \\frac{v}{u} = \\frac{h_i}{h_o}$.',
          'Power of a lens (dioptres): $P = \\frac{1}{f(\\text{in metres})}$.',
        ],
      },
      {
        heading: 'Total Internal Reflection & Dispersion',
        content:
          'When light moves from denser glass/water toward air past the critical angle, it reflects totally inside.',
        keyPoints: [
          'Critical angle relation: $n = \\frac{1}{\\sin c}$.',
          'A glass prism splits white light into ROYGBIV (red bends least, violet bends most).',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Real Image', meaning: 'Image that can be caught on a screen (always inverted).' },
      { term: 'Virtual Image', meaning: 'Image that cannot be caught on a screen (always upright).' },
      { term: 'Refractive Index (n)', meaning: 'Ratio showing how strongly a material bends light.' },
    ],
    realWorldExamples: [
      'A swimming pool looks shallower than it really is because light refracts upward as it leaves water.',
    ],
    memoryTips: [
      'Real-is-Positive sign rule: virtual image distance $v$ is NEGATIVE.',
      'Plane mirror image: same size, upright, laterally inverted, virtual.',
    ],
    chapterSummary:
      'Keep Snell’s law, $\\frac{1}{f} = \\frac{1}{u} + \\frac{1}{v}$, and $n = 1/\\sin c$ ready to solve light and optics problems confidently.',
    generatedAt: TS,
  },
  {
    topicId: 'phy-magnetism',
    subjectId: 'physics',
    topicName: 'Magnetism',
    chapterTitle: 'Magnetism & Magnetic Forces',
    subtitle: 'Magnetic poles, fields, electromagnets, and force on a moving wire.',
    estimatedReadMinutes: 3,
    introduction:
      'Every magnet has a north and south pole. Like poles repel, unlike poles attract, and electric currents create magnetic fields around wires.',
    sections: [
      {
        heading: 'Magnetic Fields & Forces',
        content:
          'Field lines always point from North to South outside a magnet.',
        keyPoints: [
          'Soft iron magnetizes and demagnetizes easily—ideal for electromagnets and transformer cores.',
          'Steel keeps magnetism permanently—ideal for bar magnets.',
          'Force on a current-carrying wire: $F = BIl\\sin\\theta$.',
          'Force on a moving charge: $F = qvB\\sin\\theta$.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Magnetic Flux Density (B)', meaning: 'Strength of a magnetic field measured in Tesla ($T$).' },
      { term: 'Electromagnet', meaning: 'Temporary magnet made by passing current through a coil around soft iron.' },
    ],
    realWorldExamples: [
      'Scrapyards use giant electromagnets to lift cars and drop them instantly by cutting current.',
    ],
    memoryTips: [
      'Fleming’s Left-Hand Rule = Motors (force/motion). Right-Hand Rule = Generators (induced current).',
    ],
    chapterSummary:
      'Soft iron makes temporary electromagnets, steel makes permanent magnets, and $F = BIl$ gives the force on a current wire.',
    generatedAt: TS,
  },
  {
    topicId: 'phy-induction',
    subjectId: 'physics',
    topicName: 'Electromagnetic Induction',
    chapterTitle: 'Electromagnetic Induction & Transformers',
    subtitle: 'How moving magnets generate electricity and how transformers step voltage up or down.',
    estimatedReadMinutes: 3,
    introduction:
      'When magnetic field lines cut across a coil, voltage is induced—this principle powers generators, microphones, and transformers everywhere.',
    sections: [
      {
        heading: 'Faraday’s, Lenz’s & Transformer Rules',
        content:
          'Faster magnetic change produces bigger induced voltage.',
        keyPoints: [
          'Faraday’s law: induced EMF is proportional to rate of change of magnetic flux.',
          'Lenz’s law: induced current opposes the change creating it (conserves energy).',
          'Transformer equation: $\\frac{V_s}{V_p} = \\frac{N_s}{N_p} = \\frac{I_p}{I_s}$ (ideal transformer).',
          'Step-up transformer has $N_s > N_p$; step-down has $N_s < N_p$.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Electromagnetic Induction', meaning: 'Generating EMF in a coil by changing the magnetic flux through it.' },
      { term: 'Eddy Current', meaning: 'Unwanted swirling currents in solid cores that cause heat loss; reduced by lamination.' },
    ],
    realWorldExamples: [
      'Phone chargers contain step-down transformers that drop $220\\,V$ wall power safely down to $5\\,V$.',
    ],
    memoryTips: [
      'Transformers work ONLY with alternating current (AC), NEVER with steady DC.',
    ],
    chapterSummary:
      'Changing magnetic fields induce AC voltage. Use $\\frac{V_s}{V_p} = \\frac{N_s}{N_p} = \\frac{I_p}{I_s}$ for transformer calculations.',
    generatedAt: TS,
  },
  {
    topicId: 'phy-modern',
    subjectId: 'physics',
    topicName: 'Modern Physics',
    chapterTitle: 'Modern Physics & Photoelectric Effect',
    subtitle: 'Photons, electron energy levels, X-rays, and Einstein’s photoelectric equation.',
    estimatedReadMinutes: 3,
    introduction:
      'At the atomic scale, light behaves like tiny energy packets called photons ($E = hf$).',
    sections: [
      {
        heading: 'Key Quantum Formulas',
        content:
          'A single photon knocks out one electron if its frequency exceeds the metal’s threshold frequency.',
        keyPoints: [
          'Photon energy: $E = hf = \\frac{hc}{\\lambda}$ ($h = 6.63 \\times 10^{-34}\\,J\\cdot s$).',
          'Einstein photoelectric equation: $hf = W_0 + KE_{\\max}$.',
          'Work function: $W_0 = hf_0$.',
          'Energy level jump emits a photon of energy $\\Delta E = E_2 - E_1 = hf$.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Photon', meaning: 'A tiny discrete packet (quantum) of light energy.' },
      { term: 'Work Function ($W_0$)', meaning: 'Minimum energy needed to free an electron from a metal surface.' },
      { term: 'Threshold Frequency ($f_0$)', meaning: 'Lowest light frequency that can eject electrons from a metal.' },
    ],
    realWorldExamples: [
      'Solar panels use light photons to knock electrons loose and create usable electric current.',
    ],
    memoryTips: [
      'Brightness (intensity) increases the NUMBER of electrons; frequency increases their ENERGY.',
    ],
    chapterSummary:
      'Use $E = hf$ and $hf = W_0 + KE_{\\max}$ to handle photons, threshold frequencies, and atomic energy jumps cleanly.',
    generatedAt: TS,
  },
  {
    topicId: 'phy-radioactivity',
    subjectId: 'physics',
    topicName: 'Radioactivity',
    chapterTitle: 'Radioactivity & Half-Life',
    subtitle: 'Alpha, beta, gamma radiation and simple half-life decay calculations.',
    estimatedReadMinutes: 3,
    introduction:
      'Unstable atomic nuclei break down spontaneously to become stable, releasing alpha ($\\alpha$), beta ($\\beta$), or gamma ($\\gamma$) radiation.',
    sections: [
      {
        heading: 'Comparing the Three Radiations',
        content:
          'Know their penetrating power and stopping shield.',
        keyPoints: [
          'Alpha ($^4_2He$): heavy, charge $+2$, stopped by paper.',
          'Beta ($^0_{-1}e$): fast electron, charge $-1$, stopped by thin aluminium.',
          'Gamma ($\\gamma$): electromagnetic wave, zero charge/mass, stopped only by thick lead.',
        ],
      },
      {
        heading: 'Half-Life Shortcut',
        content:
          'Half-life ($T_{1/2}$) is the time needed for half of a radioactive sample to decay.',
        keyPoints: [
          'Remaining amount: $N = N_0 \\left(\\frac{1}{2}\\right)^n$ where $n = \\frac{\\text{total time}}{T_{1/2}}$.',
          'Nuclear fission splits heavy nuclei (power plants); fusion joins light nuclei (the Sun).',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Half-Life', meaning: 'Time taken for half the unstable nuclei in a sample to decay.' },
      { term: 'Nuclear Fission', meaning: 'Splitting a heavy nucleus into lighter ones, releasing energy.' },
      { term: 'Nuclear Fusion', meaning: 'Joining light nuclei (like hydrogen) into heavier nuclei, releasing huge energy.' },
    ],
    realWorldExamples: [
      'Doctors use safe gamma tracers to inspect organs and carbon-14 dating measures the age of ancient fossils.',
    ],
    memoryTips: [
      'Half by half: $100\\% \\rightarrow 50\\% \\rightarrow 25\\% \\rightarrow 12.5\\% \\rightarrow 6.25\\%$.',
    ],
    chapterSummary:
      'Alpha is stopped by paper, beta by aluminium, and gamma by thick lead; count half-lives by halving step by step.',
    generatedAt: TS,
  },
];
