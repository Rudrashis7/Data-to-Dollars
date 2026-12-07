export type Sex = 'female' | 'male';
export type SmokerStatus = 'yes' | 'no';
export type Region = 'northeast' | 'northwest' | 'southeast' | 'southwest';

export interface InsuranceRecord {
  id: number;
  name: string;
  age: number;
  sex: Sex;
  bmi: number;
  children: number;
  smoker: SmokerStatus;
  region: Region;
  charges: number;
}

export interface ClientProfile {
  age: number;
  sex: Sex;
  bmi: number;
  children: number;
  smoker: SmokerStatus;
  region: Region;
}

export interface ManualRecordInput extends ClientProfile {
  name: string;
  charges?: number | null;
}

export interface FeatureConfig {
  testSize: number; // 0.1 to 0.4
  randomState: number;
  scaleNumeric: boolean;
  includeSex: boolean;
  includeRegion: boolean;
  includeAgeSquared: boolean;
  includeSmokerBmiInteraction: boolean;
  includeObeseSmokerInteraction: boolean;
}

export type ModelAlgorithm =
  | 'linear'
  | 'ridge'
  | 'polynomial_ridge'
  | 'gradient_boosting';

export interface ModelHyperparams {
  algorithm: ModelAlgorithm;
  alpha: number; // Ridge L2 penalty
  nEstimators: number; // GBRT trees
  maxDepth: number; // GBRT tree depth
  learningRate: number; // GBRT learning rate
}

export interface RegressionMetrics {
  r2: number;
  rmse: number;
  mae: number;
  mape: number;
}

export interface FeatureImportanceItem {
  name: string;
  label: string;
  coefficient: number | null; // null for tree models
  standardizedWeight: number; // signed for linear, non-negative for trees
  importanceShare: number; // 0..1 normalized absolute contribution
}

export interface PredictionPoint {
  id: number;
  actual: number;
  predicted: number;
  residual: number;
  smoker: SmokerStatus;
  age: number;
  bmi: number;
}

export interface ContributionStep {
  label: string;
  featureKey: string;
  amount: number;
}

export interface ClientPredictionResult {
  predictedCharge: number;
  lowerBound: number;
  upperBound: number;
  monthlyPremium: number;
  riskTier: 'Standard' | 'Elevated' | 'High Risk';
  baseRate: number;
  contributions: ContributionStep[];
}

export interface TrainedModelResult {
  id: string;
  name: string;
  algorithm: ModelAlgorithm;
  hyperparams: ModelHyperparams;
  featureConfig: FeatureConfig;
  featureNames: string[];
  trainSize: number;
  testSize: number;
  trainMetrics: RegressionMetrics;
  testMetrics: RegressionMetrics;
  cvR2Mean: number;
  cvR2Std: number;
  intercept: number;
  featureImportances: FeatureImportanceItem[];
  testPredictions: PredictionPoint[];
  trainedAt: string;
  predict: (client: ClientProfile) => ClientPredictionResult;
}

export type AdminPricingMode = 'hybrid' | 'manual';
export type SmokerSurchargeType = 'flat' | 'percent';

export interface AgeBracketRule {
  id: string;
  label: string;
  minAge: number;
  maxAge: number | null;
  multiplier: number;
  surcharge: number;
}

export interface AdminPricingConfig {
  mode: AdminPricingMode;
  manualBaseRate: number;
  baseFlatAdjustment: number;
  globalAdjustmentPercent: number;
  monthlyAdminLoadPercent: number;
  smokerSurchargeType: SmokerSurchargeType;
  smokerSurchargeValue: number;
  obeseBmiThreshold: number;
  obeseSurcharge: number;
  ageBrackets: AgeBracketRule[];
  perDependentFee: number;
  regionMultipliers: Record<Region, number>;
  elevatedRiskThreshold: number;
  highRiskThreshold: number;
}

export interface AdminAdjustmentStep {
  key: string;
  label: string;
  detail: string;
  amount: number;
}

export interface AdminAdjustedPricingResult {
  mode: AdminPricingMode;
  mlPredictedCharge: number;
  startingRate: number;
  startingLabel: string;
  adminAdjustments: AdminAdjustmentStep[];
  totalAdminDelta: number;
  preOverrideAnnualCharge: number;
  manualOverrideAnnual: number | null;
  isManualOverride: boolean;
  finalAnnualCharge: number;
  lowerBound: number;
  upperBound: number;
  monthlyPremium: number;
  adminLoadPercent: number;
  riskTier: 'Standard' | 'Elevated' | 'High Risk';
}

export interface SavedQuote {
  id: string;
  clientName: string;
  profile: ClientProfile;
  modelName: string;
  marginPercent: number;
  prediction: ClientPredictionResult;
  pricingMode?: AdminPricingMode;
  mlPredictedCharge?: number;
  isManualOverride?: boolean;
  manualOverrideAnnual?: number | null;
  createdAt: string;
}

export interface DatasetStats {
  count: number;
  meanCharge: number;
  medianCharge: number;
  stdCharge: number;
  minCharge: number;
  maxCharge: number;
  smokerRate: number;
  smokerMeanCharge: number;
  nonSmokerMeanCharge: number;
  meanAge: number;
  meanBmi: number;
  obeseRate: number;
}

export interface CorrelationCell {
  row: string;
  col: string;
  value: number;
}

export interface ColumnOutlierSummary {
  column: 'charges' | 'bmi';
  outlierCount: number;
  extremeCount: number;
  lowerFence: number;
  upperFence: number;
  maxOutlier: number | null;
  minOutlier: number | null;
  isSignificant: boolean;
}

export interface OutlierReport {
  totalRecords: number;
  hasSignificantOutliers: boolean;
  charges: ColumnOutlierSummary;
  bmi: ColumnOutlierSummary;
}

export type WorkspaceStage =
  | 'exploration'
  | 'features'
  | 'model'
  | 'diagnostics'
  | 'admin'
  | 'pricer';

