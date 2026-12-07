import {
  AdminAdjustedPricingResult,
  AdminAdjustmentStep,
  AdminPricingConfig,
  AgeBracketRule,
  ClientPredictionResult,
  ClientProfile,
  Region,
} from '../types/insurance';

const REGION_LABELS: Record<Region, string> = {
  northeast: 'Northeast',
  northwest: 'Northwest',
  southeast: 'Southeast',
  southwest: 'Southwest',
};

export const DEFAULT_AGE_BRACKETS: AgeBracketRule[] = [
  {
    id: '18-29',
    label: 'Young Adult (18–29)',
    minAge: 18,
    maxAge: 29,
    multiplier: 1.0,
    surcharge: 0,
  },
  {
    id: '30-44',
    label: 'Adult (30–44)',
    minAge: 30,
    maxAge: 44,
    multiplier: 1.0,
    surcharge: 0,
  },
  {
    id: '45-59',
    label: 'Middle-Aged (45–59)',
    minAge: 45,
    maxAge: 59,
    multiplier: 1.0,
    surcharge: 0,
  },
  {
    id: '60-plus',
    label: 'Senior (60+)',
    minAge: 60,
    maxAge: null,
    multiplier: 1.0,
    surcharge: 0,
  },
];

export const DEFAULT_ADMIN_PRICING_CONFIG: AdminPricingConfig = {
  mode: 'hybrid',
  manualBaseRate: 6200,
  baseFlatAdjustment: 0,
  globalAdjustmentPercent: 0,
  monthlyAdminLoadPercent: 12,
  smokerSurchargeType: 'flat',
  smokerSurchargeValue: 0,
  obeseBmiThreshold: 30,
  obeseSurcharge: 0,
  ageBrackets: DEFAULT_AGE_BRACKETS.map((b) => ({ ...b })),
  perDependentFee: 0,
  regionMultipliers: {
    northeast: 1.0,
    northwest: 1.0,
    southeast: 1.0,
    southwest: 1.0,
  },
  elevatedRiskThreshold: 12000,
  highRiskThreshold: 24000,
};

export function cloneAdminPricingConfig(
  config: AdminPricingConfig,
): AdminPricingConfig {
  return {
    ...config,
    ageBrackets: config.ageBrackets.map((b) => ({ ...b })),
    regionMultipliers: { ...config.regionMultipliers },
  };
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

export function resolveAgeBracket(
  age: number,
  brackets: AgeBracketRule[],
): AgeBracketRule | null {
  if (brackets.length === 0) return null;
  const matched = brackets.find(
    (b) => age >= b.minAge && (b.maxAge === null || age <= b.maxAge),
  );
  if (matched) return matched;
  if (age < brackets[0].minAge) return brackets[0];
  return brackets[brackets.length - 1];
}

export function evaluateRiskTier(
  annualCharge: number,
  config: Pick<AdminPricingConfig, 'elevatedRiskThreshold' | 'highRiskThreshold'>,
): 'Standard' | 'Elevated' | 'High Risk' {
  const elevated = Math.max(0, config.elevatedRiskThreshold);
  const high = Math.max(elevated + 1, config.highRiskThreshold);
  if (annualCharge >= high) return 'High Risk';
  if (annualCharge >= elevated) return 'Elevated';
  return 'Standard';
}

export function hasNonDefaultAdminRules(config: AdminPricingConfig): boolean {
  if (config.mode !== DEFAULT_ADMIN_PRICING_CONFIG.mode) return true;
  if (config.baseFlatAdjustment !== 0) return true;
  if (config.globalAdjustmentPercent !== 0) return true;
  if (config.monthlyAdminLoadPercent !== DEFAULT_ADMIN_PRICING_CONFIG.monthlyAdminLoadPercent) {
    return true;
  }
  if (config.smokerSurchargeValue !== 0) return true;
  if (config.obeseSurcharge !== 0) return true;
  if (config.perDependentFee !== 0) return true;
  if (
    config.elevatedRiskThreshold !== DEFAULT_ADMIN_PRICING_CONFIG.elevatedRiskThreshold ||
    config.highRiskThreshold !== DEFAULT_ADMIN_PRICING_CONFIG.highRiskThreshold
  ) {
    return true;
  }
  if (config.ageBrackets.some((b) => b.multiplier !== 1 || b.surcharge !== 0)) {
    return true;
  }
  if (Object.values(config.regionMultipliers).some((m) => m !== 1)) {
    return true;
  }
  return false;
}

export function applyAdminPricingRules(
  mlPrediction: ClientPredictionResult,
  profile: ClientProfile,
  config: AdminPricingConfig,
  options?: {
    adminLoadOverridePercent?: number | null;
    manualOverrideAnnual?: number | null;
  },
): AdminAdjustedPricingResult {
  const mlPredictedCharge = round2(mlPrediction.predictedCharge);
  const startingRate =
    config.mode === 'hybrid'
      ? mlPredictedCharge
      : round2(Math.max(0, config.manualBaseRate));
  const startingLabel =
    config.mode === 'hybrid'
      ? 'ML Model Base Estimate'
      : 'Manual Admin Base Rate Table';

  const adminAdjustments: AdminAdjustmentStep[] = [];
  let running = startingRate;

  // 1. Base flat fee adjustment ($)
  if (config.baseFlatAdjustment !== 0) {
    const amount = round2(config.baseFlatAdjustment);
    adminAdjustments.push({
      key: 'base_flat',
      label: 'Base Rate / Flat Fee Adjustment',
      detail: amount >= 0 ? 'Flat annual fee' : 'Flat annual credit',
      amount,
    });
    running += amount;
  }

  // 2. Age bracket multiplier & surcharge
  const bracket = resolveAgeBracket(profile.age, config.ageBrackets);
  if (bracket && (bracket.multiplier !== 1 || bracket.surcharge !== 0)) {
    const multDelta = running * (bracket.multiplier - 1);
    const amount = round2(multDelta + bracket.surcharge);
    const parts: string[] = [];
    if (bracket.multiplier !== 1) parts.push(`${bracket.multiplier.toFixed(2)}x`);
    if (bracket.surcharge !== 0) {
      parts.push(
        `${bracket.surcharge >= 0 ? '+' : '-'}$${Math.abs(bracket.surcharge).toLocaleString('en-US')}`,
      );
    }
    adminAdjustments.push({
      key: 'age_bracket',
      label: `Age Bracket (${bracket.label})`,
      detail: parts.join(' '),
      amount,
    });
    running += amount;
  }

  // 3. Obese BMI surcharge ($)
  if (profile.bmi >= config.obeseBmiThreshold && config.obeseSurcharge !== 0) {
    const amount = round2(config.obeseSurcharge);
    adminAdjustments.push({
      key: 'obese_bmi',
      label: `Obese BMI (≥ ${config.obeseBmiThreshold}) Adjustment`,
      detail: `BMI ${profile.bmi.toFixed(1)}`,
      amount,
    });
    running += amount;
  }

  // 4. Smoker surcharge ($ or %)
  if (profile.smoker === 'yes' && config.smokerSurchargeValue !== 0) {
    const amount =
      config.smokerSurchargeType === 'flat'
        ? round2(config.smokerSurchargeValue)
        : round2(running * (config.smokerSurchargeValue / 100));
    adminAdjustments.push({
      key: 'smoker_surcharge',
      label: 'Smoker Risk Surcharge',
      detail:
        config.smokerSurchargeType === 'flat'
          ? 'Flat tobacco surcharge'
          : `${config.smokerSurchargeValue >= 0 ? '+' : ''}${config.smokerSurchargeValue}% tobacco rate`,
      amount,
    });
    running += amount;
  }

  // 5. Per-dependent / child fee ($)
  if (profile.children > 0 && config.perDependentFee !== 0) {
    const amount = round2(profile.children * config.perDependentFee);
    adminAdjustments.push({
      key: 'dependents_fee',
      label: 'Covered Dependents Fee',
      detail: `${profile.children} × $${Math.abs(config.perDependentFee).toLocaleString('en-US')}`,
      amount,
    });
    running += amount;
  }

  // 6. Regional rate multiplier
  const regMult = config.regionMultipliers[profile.region] ?? 1;
  if (regMult !== 1) {
    const amount = round2(running * (regMult - 1));
    adminAdjustments.push({
      key: 'region_multiplier',
      label: `Regional Rate (${REGION_LABELS[profile.region]})`,
      detail: `${regMult.toFixed(2)}x multiplier`,
      amount,
    });
    running += amount;
  }

  // 7. Global percentage markup / discount (%)
  if (config.globalAdjustmentPercent !== 0) {
    const amount = round2(running * (config.globalAdjustmentPercent / 100));
    adminAdjustments.push({
      key: 'global_markup',
      label: 'Global Markup / Discount',
      detail: `${config.globalAdjustmentPercent >= 0 ? '+' : ''}${config.globalAdjustmentPercent}%`,
      amount,
    });
    running += amount;
  }

  const preOverrideAnnualCharge = round2(Math.max(0, running));
  const totalAdminDelta = round2(preOverrideAnnualCharge - startingRate);

  const manualOverrideVal = options?.manualOverrideAnnual;
  const isManualOverride =
    typeof manualOverrideVal === 'number' &&
    Number.isFinite(manualOverrideVal) &&
    manualOverrideVal >= 0;

  const finalAnnualCharge = isManualOverride
    ? round2(manualOverrideVal)
    : preOverrideAnnualCharge;

  const adminLoadPercent =
    typeof options?.adminLoadOverridePercent === 'number' &&
    Number.isFinite(options.adminLoadOverridePercent)
      ? options.adminLoadOverridePercent
      : config.monthlyAdminLoadPercent;

  const monthlyPremium = round2(
    (finalAnnualCharge * (1 + adminLoadPercent / 100)) / 12,
  );
  const riskTier = evaluateRiskTier(finalAnnualCharge, config);

  const bandHalfWidth = Math.max(
    450,
    (mlPrediction.upperBound - mlPrediction.lowerBound) / 2,
  );
  const lowerBound =
    config.mode === 'hybrid' && !isManualOverride
      ? round2(Math.max(0, finalAnnualCharge - bandHalfWidth))
      : round2(Math.max(0, finalAnnualCharge * 0.92));
  const upperBound =
    config.mode === 'hybrid' && !isManualOverride
      ? round2(finalAnnualCharge + bandHalfWidth)
      : round2(finalAnnualCharge * 1.08);

  return {
    mode: config.mode,
    mlPredictedCharge,
    startingRate,
    startingLabel,
    adminAdjustments,
    totalAdminDelta,
    preOverrideAnnualCharge,
    manualOverrideAnnual: isManualOverride ? finalAnnualCharge : null,
    isManualOverride,
    finalAnnualCharge,
    lowerBound,
    upperBound,
    monthlyPremium,
    adminLoadPercent,
    riskTier,
  };
}
