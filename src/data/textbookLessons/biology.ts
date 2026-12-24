import { StudyLesson } from '../../types';

const TS = 1735689600000;

export const BIOLOGY_LESSONS: StudyLesson[] = [
  {
    topicId: 'bio-cell',
    subjectId: 'biology',
    topicName: 'Life & Cellular Organization',
    chapterTitle: 'Life & Cellular Organization',
    subtitle: 'What makes a thing alive, how cells are built, and how living matter is organized.',
    estimatedReadMinutes: 4,
    introduction:
      'Every living thing—from a tiny bacterium to a mango tree or a human being—is built from cells. In this chapter, you will learn the signs of life, the key parts of plant and animal cells, and how simple cells build up into whole organisms.',
    sections: [
      {
        heading: 'Characteristics of Living Things',
        content:
          'Living organisms share seven core life processes commonly remembered as MR NIGER D. Non-living things may show one or two (like a car moving), but only living things carry out all of them naturally.',
        keyPoints: [
          'Movement, Respiration (releasing energy from food), Nutrition, and Irritability (responding to changes).',
          'Growth, Excretion (removing metabolic waste), Reproduction, and Death.',
          'Viruses sit on the border: they reproduce inside living cells but cannot carry out life processes outside a host.',
        ],
      },
      {
        heading: 'Plant Cell vs Animal Cell',
        content:
          'The cell is the basic structural and functional unit of life. Both plant and animal cells have a nucleus, cytoplasm, cell membrane, and mitochondria, but plant cells have extra rigid structures for support and food making.',
        keyPoints: [
          'Nucleus controls cell activities and holds DNA.',
          'Mitochondrion is the powerhouse where ATP energy is produced by respiration.',
          'Ribosomes make proteins; cell membrane controls what enters and leaves.',
          'Only plant cells have a cellulose cell wall, chloroplasts (for photosynthesis), and a large central vacuole.',
        ],
      },
      {
        heading: 'Levels of Organization',
        content:
          'Multicellular organisms arrange their parts from simplest to most complex so work is shared smoothly. This division of labour helps large organisms survive.',
        keyPoints: [
          'Cell → Tissue → Organ → Organ System → Organism.',
          'Example in humans: Muscle cell → muscle tissue → heart → circulatory system → human.',
          'Example in plants: Epidermal cell → xylem tissue → leaf → shoot system → flowering plant.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Cell', meaning: 'The smallest basic unit of life that can carry out life processes.' },
      { term: 'Organelle', meaning: 'A specialized tiny part inside a cell, like the nucleus or mitochondrion.' },
      { term: 'Osmosis', meaning: 'Movement of water from a weak solution to a strong one across a semi-permeable membrane.' },
      { term: 'Diffusion', meaning: 'Movement of particles from where they are crowded to where they are fewer.' },
    ],
    realWorldExamples: [
      'When you drop dry beans in water overnight, water enters the cells by osmosis and makes them swell.',
      'The smell of perfume spreading across a classroom is a simple example of diffusion.',
    ],
    memoryTips: [
      'Always link "cellulose cell wall + chloroplast + large vacuole" to plant cells.',
      'Remember: osmosis is strictly about water molecules moving across a semi-permeable membrane.',
    ],
    chapterSummary:
      'Living things perform all core life processes, are made of cells, and build from cells to tissues, organs, systems, and organisms. Mastering the difference between plant and animal cells unlocks many biology topics.',
    generatedAt: TS,
  },
  {
    topicId: 'bio-classification',
    subjectId: 'biology',
    topicName: 'Progression & Classification of Living Forms',
    chapterTitle: 'Progression & Classification of Living Forms',
    subtitle: 'How scientists group living things from simple organisms to complex plants and animals.',
    estimatedReadMinutes: 4,
    introduction:
      'Millions of living organisms exist on Earth. Classification puts them into neat groups based on shared body features so we can study them easily and trace how simple forms progress into more complex ones.',
    sections: [
      {
        heading: 'Hierarchy & Binomial Naming',
        content:
          'Scientists group organisms from the largest group (Kingdom) down to the smallest (Species). Every organism gets a two-part scientific name introduced by Carl Linnaeus: the genus first (capitalized) and the species second (small letter).',
        keyPoints: [
          'Order: Kingdom → Phylum → Class → Order → Family → Genus → Species.',
          'Example: Homo sapiens (human), Zea mays (maize), Mangifera indica (mango).',
          'Members of the same species can mate and produce fertile offspring.',
        ],
      },
      {
        heading: 'The Five Kingdoms',
        content:
          'Most school biology uses five main kingdoms to sort all cellular life.',
        keyPoints: [
          'Monera: simple single-celled organisms with no true nucleus (bacteria, blue-green algae).',
          'Protista: single-celled organisms with a true nucleus (Amoeba, Paramecium, Euglena).',
          'Fungi: absorb food from dead or living matter; cell walls of chitin (mould, yeast, mushrooms).',
          'Plantae: make their own food using chlorophyll; cell walls of cellulose.',
          'Animalia: move actively and feed on other organisms; no cell walls.',
        ],
      },
      {
        heading: 'Progression from Simple to Complex',
        content:
          'In plants, complexity grows from algae and mosses (no true roots) to ferns, conifers, and flowering plants (angiosperms). In animals, it moves from invertebrates (sponges, worms, insects) to vertebrates (fish, amphibians, reptiles, birds, mammals).',
        keyPoints: [
          'Monocots have 1 seed leaf, parallel veins, and fibrous roots (maize, grass).',
          'Dicots have 2 seed leaves, net veins, and tap roots (beans, mango).',
          'Mammals are warm-blooded, have hair/fur, and feed young with milk.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Taxonomy', meaning: 'The science of naming, describing, and grouping living organisms.' },
      { term: 'Prokaryote', meaning: 'An organism whose cell lacks a true membrane-bound nucleus (e.g., bacteria).' },
      { term: 'Eukaryote', meaning: 'An organism whose cells contain a true nucleus (plants, animals, fungi, protists).' },
      { term: 'Vertebrate', meaning: 'An animal with a backbone (fish, amphibians, reptiles, birds, mammals).' },
    ],
    realWorldExamples: [
      'A mushroom grows on damp wood and looks like a plant, but it belongs to Fungi because it cannot photosynthesize.',
      'Maize grains are monocots (one seed leaf), while cowpea beans split easily into two dicot seed leaves.',
    ],
    memoryTips: [
      'Mnemonic for classification order: King Philip Came Over For Good Soup.',
      'Euglena is famous for sharing both plant features (chloroplast) and animal features (flagellum for swimming).',
    ],
    chapterSummary:
      'Classification sorts life into five kingdoms and a seven-level hierarchy. Knowing key features of monocots, dicots, invertebrates, and vertebrates makes UTME grouping questions quick to answer.',
    generatedAt: TS,
  },
  {
    topicId: 'bio-internal-structure',
    subjectId: 'biology',
    topicName: 'Internal Anatomy of Flowering Plants & Mammals',
    chapterTitle: 'Internal Anatomy of Flowering Plants & Mammals',
    subtitle: 'Inside roots, stems, leaves, and major organs of mammals.',
    estimatedReadMinutes: 4,
    introduction:
      'To understand how a plant or mammal stays alive, we look inside its organs. Each layer of tissue inside a root, stem, leaf, or mammalian body has a clear job.',
    sections: [
      {
        heading: 'Internal Structure of Root & Stem',
        content:
          'Roots absorb water and anchor the plant; stems support leaves and carry food and water up and down. Looking at cross-sections helps tell monocots and dicots apart.',
        keyPoints: [
          'Epidermis protects the outer surface; cortex stores food and passes water inward.',
          'Xylem carries water and mineral salts upward from roots to leaves.',
          'Phloem carries manufactured food (sugar) from leaves to all parts.',
          'In dicot stems, vascular bundles sit in a neat ring; in monocot stems, they are scattered.',
        ],
      },
      {
        heading: 'Internal Structure of a Leaf',
        content:
          'A leaf is built like a solar factory designed to capture sunlight and exchange gases.',
        keyPoints: [
          'Waxy cuticle reduces unwanted water loss.',
          'Palisade mesophyll sits near the top and holds the most chloroplasts for photosynthesis.',
          'Spongy mesophyll has air spaces for gas movement.',
          'Stomata (mostly on the underside) open and close via guard cells for gas exchange.',
        ],
      },
      {
        heading: 'Key Mammalian Internal Organs',
        content:
          'Mammals keep vital organs protected inside body cavities: the thorax (chest) and the abdomen, separated by the muscular diaphragm.',
        keyPoints: [
          'Thorax contains the heart and lungs, protected by the ribcage.',
          'Abdomen contains the stomach, liver, kidneys, pancreas, and intestines.',
          'The liver makes bile, stores glycogen, and detoxifies harmful substances.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Vascular Bundle', meaning: 'A strand of transport tissue containing xylem and phloem.' },
      { term: 'Cambium', meaning: 'Dividing tissue between xylem and phloem in dicots that increases thickness.' },
      { term: 'Stomata', meaning: 'Tiny pores on leaves controlled by guard cells for gas exchange and transpiration.' },
      { term: 'Diaphragm', meaning: 'A curved muscle sheet separating the chest cavity from the abdomen.' },
    ],
    realWorldExamples: [
      'When a tree trunk widens over the years, the cambium is producing new rings of xylem and phloem.',
      'The glossy upper surface of a mango leaf is caused by its protective waxy cuticle.',
    ],
    memoryTips: [
      'Xylem = water up; Phloem = food down/everywhere (sound out "Phloem" like "Flow of food").',
      'Dicot stem bundles = ring; Monocot stem bundles = scattered.',
    ],
    chapterSummary:
      'Plant anatomy centers on epidermis, cortex, xylem, phloem, and leaf layers, while mammalian anatomy protects heart and lungs in the chest and digestive/excretory organs in the abdomen.',
    generatedAt: TS,
  },
  {
    topicId: 'bio-nutrition',
    subjectId: 'biology',
    topicName: 'Plant & Animal Nutrition',
    chapterTitle: 'Plant & Animal Nutrition',
    subtitle: 'How plants make food by photosynthesis and how animals digest nutrients.',
    estimatedReadMinutes: 4,
    introduction:
      'Every organism needs food for energy, growth, and repair. Green plants make their own food (autotrophic), while animals eat food made by other organisms (heterotrophic).',
    sections: [
      {
        heading: 'Photosynthesis in Green Plants',
        content:
          'Using sunlight absorbed by chlorophyll, green plants turn carbon dioxide and water into glucose and release oxygen. Light energy is stored as chemical energy in food.',
        keyPoints: [
          'Equation: $6CO_2 + 6H_2O \\rightarrow C_6H_{12}O_6 + 6O_2$ (with light & chlorophyll).',
          'Light stage happens in grana (splits water); dark stage happens in stroma (fixes $CO_2$).',
          'Limiting factors: light intensity, carbon dioxide level, temperature, and water.',
        ],
      },
      {
        heading: 'Balanced Diet & Food Tests',
        content:
          'Animals need carbohydrates (energy), proteins (growth/repair), fats (stored energy/insulation), vitamins, minerals, water, and roughage.',
        keyPoints: [
          'Starch turns iodine solution blue-black.',
          'Reducing sugar turns Benedict’s solution brick-red when heated.',
          'Protein turns Biuret solution purple/violet.',
          'Fats leave a translucent spot on paper and turn Sudan III red.',
        ],
      },
      {
        heading: 'Digestion in Humans',
        content:
          'Digestion breaks big insoluble food molecules into small soluble ones so they can enter the bloodstream through villi in the small intestine.',
        keyPoints: [
          'Mouth: salivary amylase starts breaking starch to maltose.',
          'Stomach: HCl kills germs; pepsin turns protein to peptides.',
          'Small intestine (ileum): completes digestion and absorbs nutrients via finger-like villi.',
          'Bile (from liver) emulsifies fats into tiny droplets—it is not an enzyme.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Autotroph', meaning: 'An organism that makes its own food from simple inorganic materials.' },
      { term: 'Enzyme', meaning: 'A biological protein catalyst that speeds up chemical reactions in cells.' },
      { term: 'Villus', meaning: 'Tiny finger-like lining of the small intestine that increases surface area for absorption.' },
      { term: 'Emulsification', meaning: 'Breaking large fat droplets into smaller ones using bile.' },
    ],
    realWorldExamples: [
      'A boiled yam turns blue-black with iodine because it is rich in starch.',
      'Lack of vitamin C causes scurvy (bleeding gums), while lack of iron causes anaemia.',
    ],
    memoryTips: [
      'Remember: bile is made in the liver, stored in the gall bladder, and contains NO enzymes.',
      'Test for starch = iodine (blue-black); Protein = Biuret (purple); Reducing sugar = Benedict’s (brick-red).',
    ],
    chapterSummary:
      'Plants build glucose using sunlight, water, and carbon dioxide; animals rely on a balanced diet broken down by enzymes and absorbed across the villi of the small intestine.',
    generatedAt: TS,
  },
  {
    topicId: 'bio-transport',
    subjectId: 'biology',
    topicName: 'Transport Systems in Organisms',
    chapterTitle: 'Transport Systems in Organisms',
    subtitle: 'How blood, the heart, xylem, and phloem move materials where they are needed.',
    estimatedReadMinutes: 4,
    introduction:
      'Small single-celled organisms move food and waste by simple diffusion, but large animals and tall trees need dedicated transport systems to carry oxygen, food, water, and wastes quickly.',
    sections: [
      {
        heading: 'The Mammalian Heart & Blood Vessels',
        content:
          'Humans have a four-chambered heart with double circulation: one loop pumps blood to the lungs, and the other pumps oxygen-rich blood to the whole body.',
        keyPoints: [
          'Arteries carry blood away from the heart (thick elastic walls, high pressure).',
          'Veins carry blood back to the heart (thinner walls, valves prevent backflow).',
          'Capillaries are one-cell thick for fast exchange of gases and nutrients.',
          'Left ventricle has the thickest wall because it pumps blood to the entire body.',
        ],
      },
      {
        heading: 'Blood Components & Their Jobs',
        content:
          'Blood is a fluid tissue made of plasma carrying red blood cells, white blood cells, and platelets.',
        keyPoints: [
          'Red blood cells (haemoglobin) carry oxygen; no nucleus in mature mammals.',
          'White blood cells defend the body by engulfing germs or making antibodies.',
          'Platelets help blood clot to stop bleeding.',
          'Plasma carries dissolved food, hormones, salts, and waste ($CO_2$, urea).',
        ],
      },
      {
        heading: 'Transport in Flowering Plants',
        content:
          'Water enters roots by osmosis and moves up xylem vessels mainly by transpiration pull—evaporation of water from leaves pulling the column upward. Manufactured sugars travel in phloem by translocation.',
        keyPoints: [
          'Transpiration increases with wind, heat, low humidity, and strong light.',
          'Potometer measures the rate of water uptake (transpiration).',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Double Circulation', meaning: 'Blood passes through the heart twice in one complete trip around the body.' },
      { term: 'Transpiration', meaning: 'Loss of water vapour from plant leaves mainly through stomata.' },
      { term: 'Translocation', meaning: 'Movement of manufactured food inside the phloem tissue.' },
      { term: 'Haemoglobin', meaning: 'Red iron-containing protein in red blood cells that binds oxygen.' },
    ],
    realWorldExamples: [
      'A potted plant wilts faster in harmattan wind because dry moving air speeds up transpiration.',
      'Pressing a clean cloth on a small cut works alongside platelets to help form a clot.',
    ],
    memoryTips: [
      'Arteries = Away from heart; Veins = back to heart with Valves.',
      'Pulmonary artery is the only artery carrying deoxygenated blood (from heart to lungs).',
    ],
    chapterSummary:
      'Animals circulate blood using the heart and vessels, while plants pull water up through xylem and distribute food through phloem.',
    generatedAt: TS,
  },
  {
    topicId: 'bio-respiration',
    subjectId: 'biology',
    topicName: 'Cellular & Organismic Respiration',
    chapterTitle: 'Cellular & Organismic Respiration',
    subtitle: 'How living cells unlock energy from glucose—with or without oxygen.',
    estimatedReadMinutes: 4,
    introduction:
      'Breathing moves air in and out, but respiration happens inside your cells to release usable energy (ATP) from glucose so every body function can run.',
    sections: [
      {
        heading: 'Aerobic vs Anaerobic Respiration',
        content:
          'Aerobic respiration uses oxygen and releases a large amount of energy. Anaerobic respiration happens without oxygen and releases far less energy.',
        keyPoints: [
          'Aerobic: $C_6H_{12}O_6 + 6O_2 \\rightarrow 6CO_2 + 6H_2O + \\text{38 ATP}$ (in mitochondria).',
          'Anaerobic in yeast (fermentation): glucose $\\rightarrow$ ethanol + $CO_2$ + 2 ATP.',
          'Anaerobic in tired human muscles: glucose $\\rightarrow$ lactic acid + 2 ATP (causes cramps).',
        ],
      },
      {
        heading: 'Breathing & Gas Exchange',
        content:
          'Gas exchange organs are always thin, moist, well supplied with blood, and have a large surface area.',
        keyPoints: [
          'Humans exchange gases in tiny air sacs called alveoli inside the lungs.',
          'Fish use gills; insects use tracheae and spiracles; frogs use lungs and moist skin.',
          'Inhaling: diaphragm flattens down, ribs move up and out, chest volume increases.',
        ],
      },
      {
        heading: 'Simple Gas Tests',
        content:
          'In school experiments, lime water confirms that living things give out carbon dioxide during respiration.',
        keyPoints: [
          'Carbon dioxide turns clear lime water milky.',
          'Germinating seeds produce heat and $CO_2$ because they respire actively.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'ATP', meaning: 'Adenosine triphosphate—the main usable energy currency of living cells.' },
      { term: 'Alveolus', meaning: 'Tiny moist air sac in the lungs where oxygen enters the blood.' },
      { term: 'Fermentation', meaning: 'Anaerobic breakdown of sugar by yeast into alcohol and carbon dioxide.' },
      { term: 'Oxygen Debt', meaning: 'Extra oxygen needed after hard exercise to break down built-up lactic acid.' },
    ],
    realWorldExamples: [
      'Bread dough rises because yeast respires anaerobically and releases bubbles of carbon dioxide.',
      'Your legs burn during a fast sprint because muscles switch to anaerobic respiration and produce lactic acid.',
    ],
    memoryTips: [
      'Do not confuse breathing (mechanical air flow) with respiration (chemical release of ATP).',
      'Yeast makes ethanol + $CO_2$; human muscle makes lactic acid only.',
    ],
    chapterSummary:
      'Respiration converts glucose into ATP inside cells. Aerobic respiration gives much more energy than anaerobic respiration, while specialized surfaces like alveoli and gills supply oxygen.',
    generatedAt: TS,
  },
  {
    topicId: 'bio-excretion',
    subjectId: 'biology',
    topicName: 'Excretory Mechanisms in Living Things',
    chapterTitle: 'Excretory Mechanisms in Living Things',
    subtitle: 'How plants and animals remove harmful metabolic wastes safely.',
    estimatedReadMinutes: 3,
    introduction:
      'Chemical reactions inside cells create waste products like carbon dioxide and urea. If wastes build up, they poison cells—so organisms actively remove them by excretion.',
    sections: [
      {
        heading: 'Excretion vs Egestion',
        content:
          'Excretion removes waste made by cell metabolism (like urine and sweat). Egestion simply removes undigested food (faeces) that never entered body cells.',
        keyPoints: [
          'Lungs excrete $CO_2$ and water vapour.',
          'Skin excretes water, salts, and small traces of urea as sweat.',
          'Kidneys excrete urea, excess water, and excess salts as urine.',
        ],
      },
      {
        heading: 'The Kidney & Nephron',
        content:
          'Each kidney holds about a million tiny filtering units called nephrons that clean the blood.',
        keyPoints: [
          'Ultrafiltration in Bowman’s capsule squeezes water, glucose, salts, and urea out of blood.',
          'Selective reabsorption takes back all glucose and useful water/salts into the blood.',
          'ADH hormone controls how much water the kidney keeps (more ADH = concentrated urine).',
        ],
      },
      {
        heading: 'Excretion in Other Organisms & Plants',
        content:
          'Simple animals and plants use simpler exit routes.',
        keyPoints: [
          'Amoeba uses a contractile vacuole for excess water.',
          'Insects use Malpighian tubules; earthworms use nephridia; flatworms use flame cells.',
          'Plants release $O_2$, $CO_2$, and water vapour via stomata and store tannins/resins in bark or falling leaves.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Nephron', meaning: 'The functional filtering unit of the mammalian kidney.' },
      { term: 'Urea', meaning: 'Nitrogen waste formed in the liver from excess amino acids.' },
      { term: 'Osmoregulation', meaning: 'Control of water and salt balance inside the body.' },
      { term: 'Excretion', meaning: 'Removal of toxic metabolic waste products from cells.' },
    ],
    realWorldExamples: [
      'On a hot dry day when you drink little water, ADH rises and urine becomes darker and smaller in volume.',
      'Rubber latex and gum Arabic are useful plant excretory products stored in stems.',
    ],
    memoryTips: [
      'Urea is MADE in the liver, NOT the kidney. The kidney only filters and removes it.',
      'Match quickly: Flatworm → flame cell; Earthworm → nephridium; Insect → Malpighian tubule.',
    ],
    chapterSummary:
      'Excretion keeps internal chemistry safe by clearing metabolic wastes. The liver makes urea, the kidney nephrons filter it, and stomata/falling leaves handle plant wastes.',
    generatedAt: TS,
  },
  {
    topicId: 'bio-support',
    subjectId: 'biology',
    topicName: 'Support, Skeleton & Locomotion',
    chapterTitle: 'Support, Skeleton & Locomotion',
    subtitle: 'How skeletons, joints, muscles, and plant tissues hold organisms upright.',
    estimatedReadMinutes: 4,
    introduction:
      'Without support, tall trees would collapse and animals could not walk, run, or protect their soft organs. Different organisms solve this with skeletons or firm plant tissues.',
    sections: [
      {
        heading: 'Types of Animal Skeletons',
        content:
          'Animals use three main skeleton designs depending on their body group.',
        keyPoints: [
          'Hydrostatic skeleton: fluid under pressure (earthworm, jellyfish).',
          'Exoskeleton: hard outer covering made of chitin (insects, crabs)—requires moulting to grow.',
          'Endoskeleton: internal bones and cartilage (fish, birds, humans).',
        ],
      },
      {
        heading: 'Human Skeleton, Joints & Muscles',
        content:
          'The axial skeleton (skull, vertebral column, ribs) protects organs; the appendicular skeleton (limbs and girdles) powers movement.',
        keyPoints: [
          'Hinge joint allows back-and-forth bending (elbow, knee).',
          'Ball-and-socket joint allows wide rotation (shoulder, hip).',
          'Ligaments join bone to bone; tendons join muscle to bone.',
          'Antagonistic muscles work in pairs (e.g., biceps contracts to bend arm while triceps relaxes).',
        ],
      },
      {
        heading: 'Supporting Tissues in Plants',
        content:
          'Plants stay upright using cell pressure (turgidity) and strong thickened tissues.',
        keyPoints: [
          'Parenchyma provides support by turgor pressure in soft green stems.',
          'Collenchyma gives flexible strength to young stems and leaf stalks.',
          'Sclerenchyma and lignified xylem give rigid woody strength to mature stems.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Ligament', meaning: 'Strong elastic band linking one bone to another at a joint.' },
      { term: 'Tendon', meaning: 'Tough inelastic cord attaching a muscle to a bone.' },
      { term: 'Synovial Fluid', meaning: 'Lubricating liquid inside movable joints that reduces friction.' },
      { term: 'Turgidity', meaning: 'Firmness of plant cells swollen with water.' },
    ],
    realWorldExamples: [
      'A drooping waterleaf stem perks up after watering because parenchyma cells regain turgor pressure.',
      'Throwing a ball smoothly depends on your shoulder’s ball-and-socket joint.',
    ],
    memoryTips: [
      'Remember: Ligament = Bone to Bone; Tendon = Muscle to Bone.',
      'Bending the arm: Biceps contracts, Triceps relaxes (muscles can only pull, never push).',
    ],
    chapterSummary:
      'Hydrostatic, exo-, and endoskeletons support animals alongside joints and paired muscles, while plants rely on turgor pressure, collenchyma, sclerenchyma, and woody xylem.',
    generatedAt: TS,
  },
  {
    topicId: 'bio-reproduction',
    subjectId: 'biology',
    topicName: 'Reproductive Biology & Life Cycles',
    chapterTitle: 'Reproductive Biology & Life Cycles',
    subtitle: 'How living things produce new offspring—sexually and asexually.',
    estimatedReadMinutes: 4,
    introduction:
      'Reproduction ensures a species does not die out. It happens either asexually (one parent, identical offspring) or sexually (two gametes fusing, bringing variation).',
    sections: [
      {
        heading: 'Asexual vs Sexual Reproduction',
        content:
          'Asexual reproduction is fast and needs only one parent (e.g., binary fission in Amoeba, budding in yeast, yam tubers, cassava stem cuttings). Sexual reproduction fuses male and female gametes to form a zygote.',
        keyPoints: [
          'Asexual offspring are genetically identical clones.',
          'Sexual offspring show variation, helping populations adapt to change.',
        ],
      },
      {
        heading: 'Reproduction in Flowering Plants',
        content:
          'Flowers carry male stamens (anther + filament) and female carpels (stigma, style, ovary). Pollination moves pollen to the stigma; fertilization happens inside the ovule.',
        keyPoints: [
          'Insect-pollinated flowers: bright petals, scent, nectar, sticky pollen.',
          'Wind-pollinated flowers: dull small petals, feathery stigma, light dry pollen.',
          'After fertilization: ovary becomes fruit; ovule becomes seed.',
        ],
      },
      {
        heading: 'Human Reproduction',
        content:
          'Sperm (testes) fertilizes an egg (ovary) usually in the fallopian tube (oviduct). The developing embryo grows inside the uterus nourished through the placenta.',
        keyPoints: [
          'Menstrual cycle averages 28 days; ovulation occurs near day 14.',
          'Placenta exchanges oxygen, food, and waste between mother and baby without mixing their blood directly.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Pollination', meaning: 'Transfer of pollen grains from anther to stigma.' },
      { term: 'Fertilization', meaning: 'Fusion of male and female gametes to form a zygote.' },
      { term: 'Ovulation', meaning: 'Release of a mature egg from an ovary.' },
      { term: 'Placenta', meaning: 'Organ linking mother and foetus for food, oxygen, and waste exchange.' },
    ],
    realWorldExamples: [
      'Farmers plant cassava stems or yam setts to multiply good crops rapidly by asexual propagation.',
      'A mango fruit developed from the swollen ovary while the hard pit inside is the seed from the ovule.',
    ],
    memoryTips: [
      'Ovary → Fruit; Ovule → Seed (O = Outside fruit, Ovule = inside seed).',
      'Human fertilization normally takes place in the oviduct, NOT the uterus.',
    ],
    chapterSummary:
      'Asexual reproduction multiplies fast without variation, whereas sexual reproduction combines gametes in flowers and animals to create diverse new life.',
    generatedAt: TS,
  },
  {
    topicId: 'bio-growth',
    subjectId: 'biology',
    topicName: 'Growth & Developmental Biology',
    chapterTitle: 'Growth & Developmental Biology',
    subtitle: 'Cell division by mitosis, seed germination, and growth patterns.',
    estimatedReadMinutes: 3,
    introduction:
      'Growth is a permanent increase in size and dry mass caused by cell division and enlargement. Development brings specialization into mature forms.',
    sections: [
      {
        heading: 'Mitosis vs Meiosis',
        content:
          'Mitosis makes body cells for growth and repair; meiosis makes sex cells (gametes) for reproduction.',
        keyPoints: [
          'Mitosis produces 2 identical diploid ($2n$) cells.',
          'Meiosis produces 4 varied haploid ($n$) gametes.',
        ],
      },
      {
        heading: 'Seed Germination',
        content:
          'A dry seed wakes up and grows into a seedling when given water, oxygen, and suitable warmth.',
        keyPoints: [
          'Epigeal germination: cotyledons rise above soil (beans, castor oil).',
          'Hypogeal germination: cotyledons stay below soil (maize, oil palm).',
          'Light is NOT required to start most seed germination.',
        ],
      },
      {
        heading: 'Growth Curves & Auxins',
        content:
          'Plants grow continuously at tips (meristems) guided by auxin hormones; insects grow in steps by moulting.',
        keyPoints: [
          'Most organisms show an S-shaped (sigmoid) growth curve: lag, rapid, slowing, steady.',
          'Auxin moves to the shaded side of a stem, causing cells there to lengthen and bend toward light.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Germination', meaning: 'The sprouting of a seed embryo into a young seedling.' },
      { term: 'Meristem', meaning: 'Actively dividing growth tissue at plant root and shoot tips.' },
      { term: 'Auxin', meaning: 'Plant hormone that controls cell elongation and bending toward light.' },
      { term: 'Metamorphosis', meaning: 'Change in body form from young larva to adult (e.g., butterfly).' },
    ],
    realWorldExamples: [
      'A bean seed pushes its two green seed leaves above the ground (epigeal), while maize leaves sprout while the grain stays buried (hypogeal).',
    ],
    memoryTips: [
      'Three essential germination conditions: Water, Oxygen, Warmth (WOW).',
      'Mitosis = growth/repair (2 identical); Meiosis = gametes (4 varied).',
    ],
    chapterSummary:
      'Organisms grow via mitosis, dry-mass gain, and specialized hormones like auxins, while seeds require water, oxygen, and warmth to germinate.',
    generatedAt: TS,
  },
  {
    topicId: 'bio-coordination',
    subjectId: 'biology',
    topicName: 'Nervous, Endocrine & Sensory Coordination',
    chapterTitle: 'Nervous, Endocrine & Sensory Coordination',
    subtitle: 'How the brain, nerves, hormones, eye, and ear coordinate body responses.',
    estimatedReadMinutes: 4,
    introduction:
      'Two systems keep your body working as one smooth team: the nervous system (fast electrical signals) and the endocrine system (slower chemical hormones travelling in blood).',
    sections: [
      {
        heading: 'Neurones & Reflex Actions',
        content:
          'A reflex action is a fast, automatic response that protects the body without waiting for conscious thought.',
        keyPoints: [
          'Reflex arc path: Receptor → Sensory neurone → Relay neurone (spinal cord) → Motor neurone → Effector.',
          'Nervous messages are fast and short-lived; hormonal messages are slower and longer-lasting.',
        ],
      },
      {
        heading: 'Key Endocrine Hormones',
        content:
          'Endocrine glands pour hormones directly into the bloodstream.',
        keyPoints: [
          'Insulin (pancreas) lowers high blood sugar; lack of it causes diabetes.',
          'Adrenaline prepares the body for "fight or flight" danger.',
          'Thyroxine (thyroid) controls metabolic rate; needs iodine.',
          'Pituitary is the master gland directing other glands.',
        ],
      },
      {
        heading: 'The Eye & Ear Basics',
        content:
          'Eyes detect light; ears detect sound and keep balance.',
        keyPoints: [
          'Retina holds light receptors (rods for dim light, cones for colour).',
          'Short-sightedness (myopia) is corrected with a concave lens; long-sightedness with a convex lens.',
          'Cochlea in the inner ear detects sound; semicircular canals control balance.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Synapse', meaning: 'Tiny gap between two neurones where chemical signals jump across.' },
      { term: 'Hormone', meaning: 'Chemical messenger made by an endocrine gland and carried in blood.' },
      { term: 'Homeostasis', meaning: 'Keeping the internal body environment steady (temperature, sugar, water).' },
      { term: 'Myopia', meaning: 'Short-sightedness where distant objects look blurry; fixed by concave lens.' },
    ],
    realWorldExamples: [
      'Pulling your hand instantly away from a hot pot happens through a spinal reflex arc.',
      'Your heart beats faster during an exam scare because adrenaline enters the blood.',
    ],
    memoryTips: [
      'Myopia = Short-sighted = conCave lens. Hypermetropia = Long-sighted = conVex lens.',
      'Rods = dim light (no colour); Cones = bright light & Colour (C for Colour).',
    ],
    chapterSummary:
      'Nerves deliver instant electrical control and hormones deliver lasting chemical balance, working with sense organs like the eye and ear to respond to changes.',
    generatedAt: TS,
  },
  {
    topicId: 'bio-distribution',
    subjectId: 'biology',
    topicName: 'Ecological Factors & Organism Distribution',
    chapterTitle: 'Ecological Factors & Organism Distribution',
    subtitle: 'Why certain plants and animals thrive in one place and not another.',
    estimatedReadMinutes: 3,
    introduction:
      'Ecology studies how organisms interact with each other and their surroundings. Both living (biotic) and non-living (abiotic) factors decide where organisms can survive.',
    sections: [
      {
        heading: 'Abiotic vs Biotic Factors',
        content:
          'Every habitat mixes physical conditions with living neighbours.',
        keyPoints: [
          'Abiotic (non-living): temperature, rainfall, sunlight, wind, humidity, pH, soil, salinity.',
          'Biotic (living): competition, predation, parasitism, pollination, human activity.',
        ],
      },
      {
        heading: 'Simple Weather & Habitat Instruments',
        content:
          'Ecologists measure environmental factors with standard instruments.',
        keyPoints: [
          'Anemometer measures wind speed; wind vane shows wind direction.',
          'Hygrometer measures humidity; rain gauge measures rainfall.',
          'Barometer measures air pressure; Secchi disc measures water turbidity (clarity).',
          'Quadrat estimates plant population; pooter catches small insects.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Habitat', meaning: 'The natural place where an organism lives.' },
      { term: 'Ecosystem', meaning: 'A community of living things interacting with their non-living environment.' },
      { term: 'Turbidity', meaning: 'How cloudy or murky water is.' },
      { term: 'Quadrat', meaning: 'A square frame tossed randomly to estimate population size of plants.' },
    ],
    realWorldExamples: [
      'Cacti survive in dry deserts while water lilies thrive only in fresh standing ponds because of water availability.',
    ],
    memoryTips: [
      'Anemometer = wind speed; Hygrometer = humidity; Hydrometer = density of liquid.',
    ],
    chapterSummary:
      'Organism distribution is shaped by abiotic conditions (rainfall, heat, light, soil) and biotic relationships, measured accurately with simple field instruments.',
    generatedAt: TS,
  },
  {
    topicId: 'bio-symbiosis',
    subjectId: 'biology',
    topicName: 'Symbiotic Relationships & Interdependence',
    chapterTitle: 'Symbiotic Relationships & Interdependence',
    subtitle: 'How organisms live together—helping, sharing, harming, or competing.',
    estimatedReadMinutes: 3,
    introduction:
      'No organism lives totally alone. Organisms form close living partnerships called symbiosis, ranging from win-win teamwork to one-sided harm.',
    sections: [
      {
        heading: 'Main Types of Association',
        content:
          'Check who gains and who loses to spot the exact relationship quickly.',
        keyPoints: [
          'Mutualism (+ / +): both benefit (e.g., Rhizobium bacteria in bean root nodules; bees & flowers).',
          'Commensalism (+ / 0): one benefits, the other is unaffected (e.g., remora fish riding a shark; epiphytic fern on a tree).',
          'Parasitism (+ / −): parasite benefits while harming the host (e.g., tapeworm, mosquito, mistletoe).',
          'Predation (+ / −): predator hunts, kills, and eats prey (e.g., lion and antelope).',
          'Saprophytism: feeding on dead decaying matter (fungi, bacteria).',
        ],
      },
      {
        heading: 'Food Chains & Energy Flow',
        content:
          'Energy flows from the sun into producers (green plants), then to consumers, while decomposers recycle nutrients back into the soil.',
        keyPoints: [
          'Grass (producer) → Grasshopper (primary consumer) → Lizard (secondary) → Hawk (tertiary).',
          'About 90% of energy is lost at each step as heat and movement.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Mutualism', meaning: 'A partnership where both organisms clearly benefit.' },
      { term: 'Parasite', meaning: 'An organism living on or in a host, taking food and causing harm.' },
      { term: 'Producer', meaning: 'A green plant that captures sunlight to make food for the whole chain.' },
      { term: 'Decomposer', meaning: 'Bacteria or fungi that break down dead matter and return nutrients.' },
    ],
    realWorldExamples: [
      'Beans enrich farm soil because Rhizobium bacteria inside their root nodules convert nitrogen gas into usable nitrates.',
      'Cattle egrets follow grazing cows to catch disturbed insects without hurting the cows.',
    ],
    memoryTips: [
      'Code it: Mutualism (+/+), Commensalism (+/0), Parasitism (+/−).',
      'Arrows in a food chain point in the direction energy flows (from eaten → eater).',
    ],
    chapterSummary:
      'Symbiotic relationships link species together as partners, guests, parasites, or predators, while food chains pass solar energy from producers through consumers to decomposers.',
    generatedAt: TS,
  },
  {
    topicId: 'bio-biomes',
    subjectId: 'biology',
    topicName: 'Nigerian & Tropical Local Biomes',
    chapterTitle: 'Nigerian & Tropical Local Biomes',
    subtitle: 'Major vegetation zones across Nigeria from coastal swamps to dry northern savanna.',
    estimatedReadMinutes: 3,
    introduction:
      'Nigeria stretches from wet Atlantic coasts in the south to dry edges near the Sahara in the north. Because rainfall decreases moving north, vegetation changes smoothly across distinct local biomes.',
    sections: [
      {
        heading: 'Major Nigerian Biomes (South to North)',
        content:
          'Memorize the sequence moving northward as rainfall gets lower.',
        keyPoints: [
          'Mangrove Swamp: salty coastal tidal water; stilt roots and breathing roots (pneumatophores).',
          'Tropical Rainforest: heavy rainfall, tall layered trees, mahogany, iroko, thick canopy.',
          'Guinea Savanna: tall grasses and scattered trees (largest biome in Nigeria).',
          'Sudan Savanna: shorter grasses, scattered acacia and baobab trees.',
          'Sahel Savanna: very low rainfall, thorny shrubs, sandy dry soil (far north).',
        ],
      },
      {
        heading: 'Plant Features Across Biomes',
        content:
          'Heavy rain builds tall broad-leaved evergreen trees; dry savanna produces deep roots, thick bark (fire resistance), and small thorny leaves to save water.',
        keyPoints: [
          'Thick bark protects savanna trees from annual dry-season bush fires.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Biome', meaning: 'A large natural community shaped by regional climate and vegetation.' },
      { term: 'Mangrove', meaning: 'Salt-tolerant swamp forest with breathing and prop roots along the coast.' },
      { term: 'Canopy', meaning: 'Dense upper layer of tree crowns shading the rainforest floor.' },
      { term: 'Savanna', meaning: 'Tropical grassland mixed with widely spaced drought-hardy trees.' },
    ],
    realWorldExamples: [
      'Oil palm and tall mahogany thrive around Benin and Cross River rainforests, whereas baobab and acacia appear around Kano and Sokoto.',
    ],
    memoryTips: [
      'South-to-North order: Mangrove → Rainforest → Guinea → Sudan → Sahel.',
      'Guinea Savanna covers the widest land area in Nigeria.',
    ],
    chapterSummary:
      'Rainfall drives Nigeria’s vegetation belts from wet coastal mangroves and rainforests to dry northern Guinea, Sudan, and Sahel savannas.',
    generatedAt: TS,
  },
  {
    topicId: 'bio-ecology',
    subjectId: 'biology',
    topicName: 'Population Ecology & Community Dynamics',
    chapterTitle: 'Population Ecology & Community Dynamics',
    subtitle: 'How populations grow, stabilize, and change over time in a habitat.',
    estimatedReadMinutes: 3,
    introduction:
      'A population is a group of the same species living in one area at the same time. Births, deaths, movement, food, and disease constantly shift population numbers.',
    sections: [
      {
        heading: 'Population Density & Changes',
        content:
          'Population density measures how crowded a species is per unit area: $\\text{Density} = \\frac{\\text{Total Population}}{\\text{Area}}$.',
        keyPoints: [
          'Increases by birth rate (natality) and immigration (moving in).',
          'Decreases by death rate (mortality) and emigration (moving out).',
          'Carrying capacity is the largest population a habitat can safely support.',
        ],
      },
      {
        heading: 'Capture–Recapture & Ecological Succession',
        content:
          'For moving animals, scientists estimate totals using the capture–recapture formula: $N = \\frac{M \\times n}{m}$.',
        keyPoints: [
          'Primary succession starts on bare rock (lichens → mosses → grasses → trees).',
          'Secondary succession rebuilds faster on cleared farmland or burnt land where soil already exists.',
          'Climax community is the stable final community.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Population', meaning: 'Members of one species living together in the same area.' },
      { term: 'Community', meaning: 'All different populations of living things sharing a habitat.' },
      { term: 'Succession', meaning: 'Gradual natural replacement of one community by another over time.' },
      { term: 'Carrying Capacity', meaning: 'Maximum population size a habitat’s food and space can sustain.' },
    ],
    realWorldExamples: [
      'A freshly cleared farm left unplanted soon sprouts weeds, then shrubs, then young trees—classic secondary succession.',
    ],
    memoryTips: [
      'Lichens are the classic pioneer organisms on bare rock.',
      'Capture–recapture: (First marked × Second caught) ÷ Marked caught again.',
    ],
    chapterSummary:
      'Populations balance births, deaths, and migration against habitat carrying capacity, while succession gradually turns bare ground into stable communities.',
    generatedAt: TS,
  },
  {
    topicId: 'bio-soil',
    subjectId: 'biology',
    topicName: 'Soil Composition, Types & Conservation',
    chapterTitle: 'Soil Composition, Types & Conservation',
    subtitle: 'What healthy soil contains and how to keep it fertile for farming.',
    estimatedReadMinutes: 3,
    introduction:
      'Soil is the living upper layer of Earth that anchors plants and supplies water, air, and minerals. Healthy soil protects food production.',
    sections: [
      {
        heading: 'Components of Healthy Soil',
        content:
          'Good topsoil mixes non-living rock grains with living organisms and humus.',
        keyPoints: [
          'Mineral particles (~45%), air (~25%), water (~25%), organic matter/humus (~5%), plus living microbes and earthworms.',
          'Humus holds water, supplies nutrients, and binds soil particles gently together.',
        ],
      },
      {
        heading: 'Sandy, Clay & Loamy Soil',
        content:
          'Particle size controls water drainage and aeration.',
        keyPoints: [
          'Sandy soil: large grains, drains too fast, low nutrients, lots of air.',
          'Clay soil: tiny grains, holds too much water (waterlogs), poor air.',
          'Loamy soil: balanced mix of sand, clay, silt, and humus—best for farming.',
        ],
      },
      {
        heading: 'Soil Conservation & Fertility',
        content:
          'Erosion washes topsoil away by wind or rain. Farmers protect soil using smart practices.',
        keyPoints: [
          'Crop rotation, cover cropping, mulching, contour ploughing, terracing, and adding compost/manure.',
          'Overgrazing and deforestation speed up soil erosion.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Humus', meaning: 'Dark organic matter from decayed plants and animals that boosts fertility.' },
      { term: 'Leaching', meaning: 'Washing of soluble nutrients deep below plant roots by rainwater.' },
      { term: 'Mulching', meaning: 'Covering bare soil with dry leaves or grass to cut water loss and erosion.' },
      { term: 'Soil Profile', meaning: 'Vertical cut showing soil layers (topsoil, subsoil, bedrock).' },
    ],
    realWorldExamples: [
      'Farmers grow cowpeas or groundnuts in rotation with maize so nitrogen returns to the soil naturally.',
    ],
    memoryTips: [
      'Loam = Best farming soil; Clay = highest water retention; Sand = fastest drainage.',
    ],
    chapterSummary:
      'Healthy loamy soil balances mineral grains, air, water, and humus. Protecting topsoil through rotation, mulching, and tree planting prevents erosion.',
    generatedAt: TS,
  },
  {
    topicId: 'bio-human-environment',
    subjectId: 'biology',
    topicName: 'Human Activity & Environmental Sustainability',
    chapterTitle: 'Human Activity & Environmental Sustainability',
    subtitle: 'Pollution, conservation, and protecting our air, water, and wildlife.',
    estimatedReadMinutes: 3,
    introduction:
      'Human farming, industry, and cities bring comfort—but carelessness can pollute air, poison rivers, and destroy habitats. Conservation balances human needs with nature’s health.',
    sections: [
      {
        heading: 'Major Types of Pollution',
        content:
          'Pollution is the release of harmful substances or energy into the environment.',
        keyPoints: [
          'Air pollution: smoke, $CO$, $SO_2$ (causes acid rain), and excess $CO_2$ (global warming).',
          'Water pollution: sewage, oil spills, fertilizers (causes algal bloom & oxygen loss/eutrophication).',
          'Land & noise pollution: plastics, toxic waste, loud generators and traffic.',
        ],
      },
      {
        heading: 'Conservation & Sustainability',
        content:
          'Using resources wisely ensures future generations can enjoy them too.',
        keyPoints: [
          'Afforestation (planting trees), game reserves/national parks, recycling, and clean energy.',
          'Avoid bush burning, oil spillage, and killing endangered species.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Eutrophication', meaning: 'Overgrowth of algae from sewage/fertilizer that steals oxygen from fish.' },
      { term: 'Biodegradable', meaning: 'Waste that microbes can break down naturally (like leaves and paper).' },
      { term: 'Conservation', meaning: 'Wise use and protection of natural resources.' },
      { term: 'Greenhouse Effect', meaning: 'Trapping of heat in Earth’s atmosphere by gases like $CO_2$ and methane.' },
    ],
    realWorldExamples: [
      'Plastic bottles linger for centuries because they are non-biodegradable, blocking city drainage channels and causing floods.',
    ],
    memoryTips: [
      'Carbon monoxide ($CO$) binds haemoglobin permanently and stops oxygen transport.',
      'Sulfur dioxide ($SO_2$) mixes with rainwater to form acid rain.',
    ],
    chapterSummary:
      'Smart conservation—planting trees, cutting pollution, recycling, and protecting wildlife—keeps ecosystems safe for human life.',
    generatedAt: TS,
  },
  {
    topicId: 'bio-variation',
    subjectId: 'biology',
    topicName: 'Biological Variation in Populations',
    chapterTitle: 'Biological Variation in Populations',
    subtitle: 'Why even brothers and sisters look and behave slightly differently.',
    estimatedReadMinutes: 3,
    introduction:
      'No two humans (except identical twins) are exactly alike. These differences within the same species are called variation and come from genes, environment, or both.',
    sections: [
      {
        heading: 'Continuous vs Discontinuous Variation',
        content:
          'Variation falls into two clear groups based on whether traits blend smoothly or sit in strict boxes.',
        keyPoints: [
          'Continuous variation: smooth range with intermediates, affected by genes + environment (height, weight, skin colour, IQ). Gives a bell-shaped curve.',
          'Discontinuous variation: clear separate groups with no in-between, controlled mainly by genes (ABO blood group, fingerprints, sex, tongue rolling).',
        ],
      },
      {
        heading: 'Importance of Variation',
        content:
          'Variation drives survival, medical matching, and identification.',
        keyPoints: [
          'Blood groups guide safe transfusions (O is universal donor; AB is universal recipient).',
          'Fingerprints are unique to each person and never change—used for crime detection and identity.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Variation', meaning: 'Observable differences between individuals of the same species.' },
      { term: 'Morphological Variation', meaning: 'Differences in visible physical structure like height or eye colour.' },
      { term: 'Physiological Variation', meaning: 'Differences in body function like blood group or tongue rolling.' },
    ],
    realWorldExamples: [
      'Everyone in a class has a slightly different height (continuous), but each student fits into only A, B, AB, or O blood group (discontinuous).',
    ],
    memoryTips: [
      'Can you be halfway between blood group A and B? No → Discontinuous!',
      'Universal blood donor = O; Universal recipient = AB.',
    ],
    chapterSummary:
      'Continuous traits vary smoothly under genes and environment; discontinuous traits sit in distinct genetic categories useful for medicine and identity.',
    generatedAt: TS,
  },
  {
    topicId: 'bio-genetics',
    subjectId: 'biology',
    topicName: 'Genetics & Patterns of Inheritance',
    chapterTitle: 'Genetics & Patterns of Inheritance',
    subtitle: 'How traits pass from parents to children through genes, DNA, and chromosomes.',
    estimatedReadMinutes: 4,
    introduction:
      'Genetics explains why children inherit eye colour, blood groups, or conditions like sickle-cell anaemia from their parents.',
    sections: [
      {
        heading: 'Core Genetic Words',
        content:
          'Genes sit on chromosomes made of DNA. Every body cell carries two copies (alleles) of most genes—one from each parent.',
        keyPoints: [
          'Dominant allele ($T$) shows its trait even with one copy; recessive ($t$) shows only when two copies meet ($tt$).',
          'Homozygous: same alleles ($TT$ or $tt$). Heterozygous: different alleles ($Tt$).',
          'Genotype is the genetic letter code; phenotype is the visible trait.',
        ],
      },
      {
        heading: 'Simple Mendelian Crosses',
        content:
          'Gregor Mendel used pea plants to discover predictable inheritance ratios.',
        keyPoints: [
          'Crossing two hybrids ($Tt \\times Tt$) gives genotype ratio $1\\,TT : 2\\,Tt : 1\\,tt$.',
          'Phenotype ratio for complete dominance is $3\\,\\text{tall} : 1\\,\\text{short}$.',
          'Humans have 46 chromosomes (23 pairs); XX = female, XY = male (the father’s sperm decides the baby’s sex).',
        ],
      },
      {
        heading: 'Applied Genetics: Sickle Cell',
        content:
          'Knowing genotypes helps families plan safely.',
        keyPoints: [
          'AA = normal; AS = healthy carrier; SS = sickle-cell anaemia.',
          'Crossing $AS \\times AS$ gives 25% AA, 50% AS, and 25% SS chance in every pregnancy.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Gene', meaning: 'A section of DNA carrying instructions for one inherited trait.' },
      { term: 'Allele', meaning: 'Alternative form of the same gene (e.g., tall or short).' },
      { term: 'Genotype', meaning: 'Actual gene combination inside an organism’s cells.' },
      { term: 'Phenotype', meaning: 'Physical appearance or trait you can observe.' },
    ],
    realWorldExamples: [
      'A pre-marital genotype test checks AA, AS, or SS status so couples avoid unexpected risk of sickle-cell disease.',
    ],
    memoryTips: [
      'Monohybrid $Tt \\times Tt$ → Phenotype 3:1, Genotype 1:2:1.',
      'Test cross mixes an unknown dominant with a homozygous recessive ($tt$).',
    ],
    chapterSummary:
      'Traits pass via alleles on chromosomes. Mastering dominant/recessive ratios, sex determination, and sickle-cell crosses unlocks genetics problems effortlessly.',
    generatedAt: TS,
  },
  {
    topicId: 'bio-adaptation',
    subjectId: 'biology',
    topicName: 'Adaptive Features for Survival',
    chapterTitle: 'Adaptive Features for Survival',
    subtitle: 'Special body parts and habits that help organisms survive their habitats.',
    estimatedReadMinutes: 3,
    introduction:
      'An adaptation is any helpful feature that lets an organism survive, feed, hide, and reproduce comfortably in its environment.',
    sections: [
      {
        heading: 'Plant Adaptations',
        content:
          'Plants reshape roots, stems, and leaves to match water levels.',
        keyPoints: [
          'Xerophytes (dry places, cactus): thick waxy cuticle, leaves reduced to spines, fleshy water-storing stems.',
          'Hydrophytes (water, water lily): air spaces for floating, stomata on upper leaf surface.',
          'Mangroves: breathing roots (pneumatophores) rising above waterlogged mud.',
        ],
      },
      {
        heading: 'Animal Adaptations',
        content:
          'Animals adapt for hunting, escaping enemies, and handling heat or cold.',
        keyPoints: [
          'Camouflage: body blends into background (chameleon, grasshopper).',
          'Streamlined body, fins, and gills help fish swim and breathe in water.',
          'Hollow bones, feathers, and wings help birds fly lightly.',
          'Camels store fat in humps, have broad padded feet, and produce very dry waste.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Adaptation', meaning: 'Any structural, functional, or behavioural feature aiding survival.' },
      { term: 'Xerophyte', meaning: 'A plant adapted to survive very dry conditions.' },
      { term: 'Hydrophyte', meaning: 'A plant adapted to live inside or floating on water.' },
      { term: 'Camouflage', meaning: 'Colour or pattern blending with surroundings to hide from predators.' },
    ],
    realWorldExamples: [
      'A tilapia has a darker top and lighter belly (counter-shading) so predators from above or below struggle to spot it.',
    ],
    memoryTips: [
      'Dry plant leaves shrink into spines to cut transpiration loss.',
      'Floating water lilies keep stomata on the TOP surface so air reaches them.',
    ],
    chapterSummary:
      'Adaptations fit each organism tightly to water supply, temperature, feeding, and safety—boosting its chance to survive and reproduce.',
    generatedAt: TS,
  },
  {
    topicId: 'bio-evolution',
    subjectId: 'biology',
    topicName: 'Evolutionary Theories & Mechanisms',
    chapterTitle: 'Evolutionary Theories & Mechanisms',
    subtitle: 'How scientists explain gradual change in living species over long ages.',
    estimatedReadMinutes: 3,
    introduction:
      'Evolution explains how populations gradually change across generations. Two historic thinkers shaped this topic: Jean-Baptiste Lamarck and Charles Darwin.',
    sections: [
      {
        heading: 'Lamarck vs Darwin',
        content:
          'Both agreed species change over time, but disagreed sharply on how.',
        keyPoints: [
          'Lamarck (Use & Disuse): claimed traits gained during life are passed to babies (disproved by genetics—cutting tails does not make tailless pups).',
          'Darwin (Natural Selection): individuals with helpful inherited variations survive better, reproduce more, and pass those good traits onward.',
        ],
      },
      {
        heading: 'Modern Theory & Speciation',
        content:
          'Modern evolution blends Darwin’s natural selection with genetics and mutations.',
        keyPoints: [
          'Over-reproduction → Competition → Variation → Survival of the fittest → Inheritance.',
          'Mutations supply brand-new genetic variation randomly.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Natural Selection', meaning: 'Process where better-adapted individuals survive and pass on more genes.' },
      { term: 'Mutation', meaning: 'A sudden random change in DNA or chromosome structure.' },
      { term: 'Speciation', meaning: 'Formation of a new distinct species from an older population.' },
    ],
    realWorldExamples: [
      'When antibiotics are misused, a few naturally resistant bacteria survive and multiply into a resistant strain.',
    ],
    memoryTips: [
      'Lamarck = Acquired traits (incorrect); Darwin = Inherited variation + Natural Selection (accepted).',
    ],
    chapterSummary:
      'Unlike Lamarck’s disproved use-and-disuse idea, Darwin’s natural selection paired with genetics explains how beneficial traits spread across generations.',
    generatedAt: TS,
  },
  {
    topicId: 'bio-evolution-evidence',
    subjectId: 'biology',
    topicName: 'Scientific Evidence for Evolution',
    chapterTitle: 'Scientific Evidence for Evolution',
    subtitle: 'Fossils, similar bones, embryos, and DNA clues supporting shared ancestry.',
    estimatedReadMinutes: 3,
    introduction:
      'Scientists test evolutionary ideas using real physical evidence collected from rocks, animal skeletons, embryos, and modern DNA.',
    sections: [
      {
        heading: 'Key Lines of Evidence',
        content:
          'Multiple fields point toward common origins and gradual change.',
        keyPoints: [
          'Fossils (palaeontology): preserved ancient remains show simpler forms in deeper older rock layers.',
          'Comparative anatomy: homologous structures (same bone plan, e.g., human arm, bat wing, whale flipper) suggest common ancestry.',
          'Analogous structures perform the same job with different origins (bird wing vs insect wing).',
          'Vestigial organs: tiny leftover parts like the human appendix or wisdom teeth.',
          'Embryology & DNA: closely related species share very similar early embryos and DNA sequences.',
        ],
      },
    ],
    keyDefinitions: [
      { term: 'Fossil', meaning: 'Preserved remains or impression of an organism from a past geological age.' },
      { term: 'Homologous Organ', meaning: 'Same basic internal structure adapted for different uses (common ancestor).' },
      { term: 'Analogous Organ', meaning: 'Different structure serving the same function (convergent adaptation).' },
      { term: 'Vestigial Organ', meaning: 'Reduced body structure with little or no remaining function.' },
    ],
    realWorldExamples: [
      'The pentadactyl (five-fingered) limb pattern appears in frogs, birds, whales, bats, and humans.',
    ],
    memoryTips: [
      'Homologous = same origin, different job. Analogous = different origin, same job.',
    ],
    chapterSummary:
      'Fossils, homologous limbs, vestigial organs, similar embryos, and DNA comparisons all provide measurable evidence for evolution.',
    generatedAt: TS,
  },
];
