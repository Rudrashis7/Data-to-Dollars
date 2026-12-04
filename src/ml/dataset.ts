import {
  ClientProfile,
  ColumnOutlierSummary,
  CorrelationCell,
  DatasetStats,
  InsuranceRecord,
  ManualRecordInput,
  OutlierReport,
  Region,
  Sex,
  SmokerStatus,
} from '../types/insurance';

const REGIONS: Region[] = ['northeast', 'northwest', 'southeast', 'southwest'];

const FEMALE_FIRST_NAMES = [
  'Hannah', 'Maya', 'Elena', 'Sophia', 'Claire', 'Nadia', 'Olivia', 'Priya',
  'Rachel', 'Lauren', 'Grace', 'Chloe', 'Natalie', 'Amara', 'Zoe', 'Audrey',
  'Camila', 'Tessa', 'Simone', 'Julia', 'Leah', 'Victoria', 'Nina', 'Rebecca',
  'Isabel', 'Miriam', 'Gabriela', 'Samantha', 'Valerie', 'Monica', 'Alicia', 'Erin',
];

const MALE_FIRST_NAMES = [
  'Marcus', 'David', 'Liam', 'Daniel', 'Noah', 'Ethan', 'Lucas', 'Omar',
  'Benjamin', 'Samuel', 'Julian', 'Carlos', 'Owen', 'Nathan', 'Gabriel', 'Isaac',
  'Trevor', 'Adrian', 'Victor', 'Caleb', 'Malcolm', 'Henry', 'Jordan', 'Patrick',
  'Rafael', 'Vincent', 'Derrick', 'Thomas', 'Kenneth', 'Eric', 'Gregory', 'Kevin',
];

const LAST_NAMES = [
  'Patel', 'Bennett', 'Kim', 'Rodriguez', 'Chen', 'Okafor', 'Sullivan', 'Nguyen',
  'Mercer', 'Alvarez', 'Brooks', 'Kowalski', 'Harrison', 'Singh', 'Morales', 'Hayes',
  'Nakamura', 'Foster', 'Delgado', 'Wallace', 'Park', 'Gallagher', 'Rivera', 'Cole',
  'Bhatia', 'Dixon', 'Mendoza', 'Carter', 'Lin', 'Fleming', 'Sato', 'henderson',
  'Porter', 'Cruz', 'Reynolds', 'Keller', 'Vargas', 'Morgan', 'Shah', 'Turner',
  'Rossi', 'Howard', 'Castillo', 'Grant', 'Cho', 'Griffin', 'Navarro', 'Bishop',
].map((n) => n.charAt(0).toUpperCase() + n.slice(1));

export function generateClientName(sex: Sex, index: number, seedOffset = 0): string {
  const firstPool = sex === 'female' ? FEMALE_FIRST_NAMES : MALE_FIRST_NAMES;
  const firstIdx = Math.abs((index * 7 + seedOffset * 13) % firstPool.length);
  const lastIdx = Math.abs((index * 11 + seedOffset * 17 + 3) % LAST_NAMES.length);
  return `${firstPool[firstIdx]} ${LAST_NAMES[lastIdx]}`;
}

export function createManualPolicyRecord(
  existingRecords: InsuranceRecord[],
  input: ManualRecordInput,
  estimateCharge: (profile: ClientProfile) => number,
): InsuranceRecord {
  const nextId =
    existingRecords.reduce((maxId, rec) => Math.max(maxId, rec.id), 0) + 1;

  const trimmedName = input.name.trim();
  const profile: ClientProfile = {
    age: Math.round(input.age),
    sex: input.sex,
    bmi: Number(input.bmi.toFixed(2)),
    children: Math.max(0, Math.round(input.children)),
    smoker: input.smoker,
    region: input.region,
  };

  const hasExplicitCharge =
    typeof input.charges === 'number' && Number.isFinite(input.charges);
  const resolvedCharges = hasExplicitCharge
    ? input.charges!
    : estimateCharge(profile);

  return {
    id: nextId,
    name: trimmedName,
    ...profile,
    charges: Number(Math.max(0, resolvedCharges).toFixed(2)),
  };
}

/**
 * Mulberry32 deterministic PRNG so dataset generation and splits are 100% reproducible.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleNormal(rng: () => number, mean: number, std: number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  const z0 = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  return mean + z0 * std;
}

/**
 * Generates a realistic 1,338-record health insurance dataset modeled after the
 * classic Medical Cost Personal Dataset (age, sex, bmi, children, smoker, region, charges).
 */
export function generateInsuranceDataset(
  count = 1338,
  seed = 42,
): InsuranceRecord[] {
  const rng = createSeededRng(seed);
  const nameRng = createSeededRng(seed + 1009);
  const records: InsuranceRecord[] = [];

  for (let i = 0; i < count; i++) {
    // Age 18..64 with realistic slightly higher mass in 18-22 & uniform spread
    const age =
      rng() < 0.1
        ? Math.floor(18 + rng() * 3)
        : Math.floor(18 + rng() * 47);

    const sex: Sex = rng() < 0.505 ? 'male' : 'female';
    const regionIdx = Math.min(3, Math.floor(rng() * 4));
    const region = REGIONS[regionIdx];

    // BMI centered around 30.6 with std ~6.1, slightly higher in southeast
    const regionBmiShift = region === 'southeast' ? 2.1 : region === 'northeast' ? -1.1 : 0;
    const rawBmi = sampleNormal(rng, 30.2 + regionBmiShift, 5.9);
    const bmi = Number(Math.max(16.0, Math.min(53.1, rawBmi)).toFixed(2));

    // Children distribution matching 0..5
    const cr = rng();
    let children = 0;
    if (cr < 0.43) children = 0;
    else if (cr < 0.67) children = 1;
    else if (cr < 0.85) children = 2;
    else if (cr < 0.96) children = 3;
    else if (cr < 0.985) children = 4;
    else children = 5;

    // Smoker rate ~20.5%
    const smoker: SmokerStatus =
      rng() < (sex === 'male' ? 0.235 : 0.175) ? 'yes' : 'no';

    // Actuarial charge structure:
    // Non-smokers follow quadratic age curve + modest BMI/children effect + noise
    // Smokers exhibit sharp jump + strong BMI >= 30 & smoker*BMI interaction
    const ageComponent = 165 * age + 2.45 * age * age;
    const childrenComponent = 475 * children;
    const sexComponent = sex === 'male' ? -120 : 110;
    const regionComponent =
      region === 'northeast'
        ? 480
        : region === 'northwest'
          ? 120
          : region === 'southeast'
            ? -220
            : -360;

    let smokerComponent = 0;
    let bmiComponent = 85 * Math.max(0, bmi - 22);
    if (smoker === 'yes') {
      const obeseStep = bmi >= 30 ? 11800 : 0;
      const linearBmiSlope = 680 * Math.max(0, bmi - 20);
      smokerComponent = 13200 + obeseStep + linearBmiSlope;
      bmiComponent = 0;
    }

    // Occasional high-claim tail noise for realism
    const tailShock = rng() < 0.03 ? sampleNormal(rng, 4200, 1400) : 0;
    const noise = sampleNormal(rng, 0, smoker === 'yes' ? 2600 : 1450);

    const rawCharges =
      1250 +
      ageComponent +
      bmiComponent +
      childrenComponent +
      sexComponent +
      regionComponent +
      smokerComponent +
      tailShock +
      noise;

    const charges = Number(Math.max(1121.87, rawCharges).toFixed(2));
    const firstPool = sex === 'female' ? FEMALE_FIRST_NAMES : MALE_FIRST_NAMES;
    const firstName = firstPool[Math.floor(nameRng() * firstPool.length)];
    const lastName = LAST_NAMES[Math.floor(nameRng() * LAST_NAMES.length)];

    records.push({
      id: i + 1,
      name: `${firstName} ${lastName}`,
      age,
      sex,
      bmi,
      children,
      smoker,
      region,
      charges,
    });
  }

  return records;
}

export function parseInsuranceCsv(csvText: string): {
  records: InsuranceRecord[];
  error?: string;
} {
  const lines = csvText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length < 20) {
    return {
      records: [],
      error: 'CSV must contain a header row and at least 20 valid policy records.',
    };
  }

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const required = ['age', 'sex', 'bmi', 'children', 'smoker', 'region', 'charges'];
  const missing = required.filter((col) => !headers.includes(col));
  if (missing.length > 0) {
    return {
      records: [],
      error: `Missing required columns: ${missing.join(', ')}`,
    };
  }

  const idx = Object.fromEntries(headers.map((h, i) => [h, i]));
  const nameColIdx =
    idx.name ?? idx.client_name ?? idx['client name'] ?? idx.full_name ?? -1;
  const parsed: InsuranceRecord[] = [];

  for (let i = 1; i < lines.length; i++) {
    const rawCols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (rawCols.length < required.length) continue;

    const age = Number(rawCols[idx.age]);
    const bmi = Number(rawCols[idx.bmi]);
    const children = Number(rawCols[idx.children]);
    const charges = Number(rawCols[idx.charges]);
    const sex = rawCols[idx.sex]?.toLowerCase();
    const smoker = rawCols[idx.smoker]?.toLowerCase();
    const region = rawCols[idx.region]?.toLowerCase();

    if (
      !Number.isFinite(age) ||
      !Number.isFinite(bmi) ||
      !Number.isFinite(children) ||
      !Number.isFinite(charges) ||
      (sex !== 'male' && sex !== 'female') ||
      (smoker !== 'yes' && smoker !== 'no') ||
      !REGIONS.includes(region as Region)
    ) {
      continue;
    }

    const rawName = nameColIdx >= 0 ? rawCols[nameColIdx]?.trim() : '';
    const clientName =
      rawName && rawName.length > 0
        ? rawName
        : generateClientName(sex, parsed.length, 3);

    parsed.push({
      id: parsed.length + 1,
      name: clientName,
      age: Math.round(age),
      sex,
      bmi: Number(bmi.toFixed(2)),
      children: Math.max(0, Math.round(children)),
      smoker,
      region: region as Region,
      charges: Number(charges.toFixed(2)),
    });
  }

  if (parsed.length < 20) {
    return {
      records: [],
      error: 'Could not parse at least 20 valid insurance records from CSV.',
    };
  }

  return { records: parsed };
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function analyzeColumnOutliers(
  values: number[],
  column: 'charges' | 'bmi',
): ColumnOutlierSummary {
  const n = values.length;
  if (n < 4) {
    return {
      column,
      outlierCount: 0,
      extremeCount: 0,
      lowerFence: 0,
      upperFence: 0,
      maxOutlier: null,
      minOutlier: null,
      isSignificant: false,
    };
  }

  const sorted = [...values].sort((a, b) => a - b);
  const q1 = quantile(sorted, 0.25);
  const q3 = quantile(sorted, 0.75);
  const iqr = Math.max(1e-6, q3 - q1);

  const lowerFence = Number((q1 - 1.5 * iqr).toFixed(2));
  const upperFence = Number((q3 + 1.5 * iqr).toFixed(2));
  const extremeLower = q1 - 3.0 * iqr;
  const extremeUpper = q3 + 3.0 * iqr;

  const mean = values.reduce((a, b) => a + b, 0) / n;
  const std = Math.sqrt(
    values.reduce((s, v) => s + (v - mean) ** 2, 0) / n,
  );

  const outliers = values.filter((v) => v < lowerFence || v > upperFence);
  const extremes = values.filter(
    (v) =>
      v < extremeLower ||
      v > extremeUpper ||
      (std > 1e-6 && Math.abs((v - mean) / std) >= 2.8),
  );

  const maxOutlier = outliers.length > 0 ? Math.max(...outliers) : null;
  const minOutlier = outliers.length > 0 ? Math.min(...outliers) : null;
  const isSignificant =
    extremes.length > 0 || outliers.length / n >= 0.03;

  return {
    column,
    outlierCount: outliers.length,
    extremeCount: extremes.length,
    lowerFence,
    upperFence,
    maxOutlier,
    minOutlier,
    isSignificant,
  };
}

export function detectDatasetOutliers(
  records: InsuranceRecord[],
): OutlierReport {
  const charges = analyzeColumnOutliers(
    records.map((r) => r.charges),
    'charges',
  );
  const bmi = analyzeColumnOutliers(
    records.map((r) => r.bmi),
    'bmi',
  );

  return {
    totalRecords: records.length,
    hasSignificantOutliers: charges.isSignificant || bmi.isSignificant,
    charges,
    bmi,
  };
}

export function computeDatasetStats(records: InsuranceRecord[]): DatasetStats {
  if (records.length === 0) {
    return {
      count: 0,
      meanCharge: 0,
      medianCharge: 0,
      stdCharge: 0,
      minCharge: 0,
      maxCharge: 0,
      smokerRate: 0,
      smokerMeanCharge: 0,
      nonSmokerMeanCharge: 0,
      meanAge: 0,
      meanBmi: 0,
      obeseRate: 0,
    };
  }

  const charges = records.map((r) => r.charges).sort((a, b) => a - b);
  const count = records.length;
  const meanCharge = charges.reduce((s, c) => s + c, 0) / count;
  const medianCharge =
    count % 2 === 0
      ? (charges[count / 2 - 1] + charges[count / 2]) / 2
      : charges[Math.floor(count / 2)];
  const variance =
    charges.reduce((s, c) => s + (c - meanCharge) ** 2, 0) / count;
  const stdCharge = Math.sqrt(variance);

  const smokers = records.filter((r) => r.smoker === 'yes');
  const nonSmokers = records.filter((r) => r.smoker === 'no');
  const smokerMeanCharge =
    smokers.length > 0
      ? smokers.reduce((s, r) => s + r.charges, 0) / smokers.length
      : 0;
  const nonSmokerMeanCharge =
    nonSmokers.length > 0
      ? nonSmokers.reduce((s, r) => s + r.charges, 0) / nonSmokers.length
      : 0;

  const meanAge = records.reduce((s, r) => s + r.age, 0) / count;
  const meanBmi = records.reduce((s, r) => s + r.bmi, 0) / count;
  const obeseCount = records.filter((r) => r.bmi >= 30).length;

  return {
    count,
    meanCharge,
    medianCharge,
    stdCharge,
    minCharge: charges[0],
    maxCharge: charges[count - 1],
    smokerRate: smokers.length / count,
    smokerMeanCharge,
    nonSmokerMeanCharge,
    meanAge,
    meanBmi,
    obeseRate: obeseCount / count,
  };
}

function pearsonCorrelation(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  return den === 0 ? 0 : num / den;
}

export function computeCorrelationMatrix(
  records: InsuranceRecord[],
): { labels: string[]; cells: CorrelationCell[] } {
  const features: { key: string; extract: (r: InsuranceRecord) => number }[] = [
    { key: 'age', extract: (r) => r.age },
    { key: 'bmi', extract: (r) => r.bmi },
    { key: 'children', extract: (r) => r.children },
    { key: 'smoker', extract: (r) => (r.smoker === 'yes' ? 1 : 0) },
    { key: 'charges', extract: (r) => r.charges },
  ];

  const vectors = features.map((f) => records.map(f.extract));
  const cells: CorrelationCell[] = [];

  for (let i = 0; i < features.length; i++) {
    for (let j = 0; j < features.length; j++) {
      cells.push({
        row: features[i].key,
        col: features[j].key,
        value: Number(pearsonCorrelation(vectors[i], vectors[j]).toFixed(3)),
      });
    }
  }

  return {
    labels: features.map((f) => f.key),
    cells,
  };
}
