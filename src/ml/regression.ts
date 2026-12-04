import {
  ClientPredictionResult,
  ClientProfile,
  ContributionStep,
  FeatureConfig,
  FeatureImportanceItem,
  InsuranceRecord,
  ModelAlgorithm,
  ModelHyperparams,
  PredictionPoint,
  RegressionMetrics,
  TrainedModelResult,
} from '../types/insurance';
import { createSeededRng } from './dataset';

export const DEFAULT_FEATURE_CONFIG: FeatureConfig = {
  testSize: 0.2,
  randomState: 42,
  scaleNumeric: true,
  includeSex: true,
  includeRegion: true,
  includeAgeSquared: false,
  includeSmokerBmiInteraction: true,
  includeObeseSmokerInteraction: true,
};

export const DEFAULT_HYPERPARAMS: ModelHyperparams = {
  algorithm: 'ridge',
  alpha: 1.0,
  nEstimators: 45,
  maxDepth: 3,
  learningRate: 0.12,
};

interface FeatureDescriptor {
  name: string;
  label: string;
  isNumericContinuous: boolean;
  extract: (row: ClientProfile) => number;
}

interface FittedScaler {
  means: number[];
  stds: number[];
}

export function getFeatureDescriptors(config: FeatureConfig): FeatureDescriptor[] {
  const list: FeatureDescriptor[] = [
    {
      name: 'age',
      label: 'Age (years)',
      isNumericContinuous: true,
      extract: (r) => r.age,
    },
    {
      name: 'bmi',
      label: 'Body Mass Index (BMI)',
      isNumericContinuous: true,
      extract: (r) => r.bmi,
    },
    {
      name: 'children',
      label: 'Covered Dependents',
      isNumericContinuous: true,
      extract: (r) => r.children,
    },
    {
      name: 'smoker_yes',
      label: 'Smoker Status (Yes)',
      isNumericContinuous: false,
      extract: (r) => (r.smoker === 'yes' ? 1 : 0),
    },
  ];

  if (config.includeSex) {
    list.push({
      name: 'sex_male',
      label: 'Sex (Male)',
      isNumericContinuous: false,
      extract: (r) => (r.sex === 'male' ? 1 : 0),
    });
  }

  if (config.includeRegion) {
    list.push(
      {
        name: 'region_northwest',
        label: 'Region (Northwest)',
        isNumericContinuous: false,
        extract: (r) => (r.region === 'northwest' ? 1 : 0),
      },
      {
        name: 'region_southeast',
        label: 'Region (Southeast)',
        isNumericContinuous: false,
        extract: (r) => (r.region === 'southeast' ? 1 : 0),
      },
      {
        name: 'region_southwest',
        label: 'Region (Southwest)',
        isNumericContinuous: false,
        extract: (r) => (r.region === 'southwest' ? 1 : 0),
      },
    );
  }

  if (config.includeAgeSquared) {
    list.push({
      name: 'age_sq',
      label: 'Age² (Quadratic Aging)',
      isNumericContinuous: true,
      extract: (r) => r.age * r.age,
    });
  }

  if (config.includeSmokerBmiInteraction) {
    list.push({
      name: 'smoker_x_bmi',
      label: 'Smoker × BMI Interaction',
      isNumericContinuous: true,
      extract: (r) => (r.smoker === 'yes' ? r.bmi : 0),
    });
  }

  if (config.includeObeseSmokerInteraction) {
    list.push(
      {
        name: 'bmi_obese',
        label: 'Obesity Threshold (BMI ≥ 30)',
        isNumericContinuous: false,
        extract: (r) => (r.bmi >= 30 ? 1 : 0),
      },
      {
        name: 'smoker_x_obese',
        label: 'Smoker × Obesity (BMI ≥ 30)',
        isNumericContinuous: false,
        extract: (r) => (r.smoker === 'yes' && r.bmi >= 30 ? 1 : 0),
      },
    );
  }

  return list;
}

export function trainTestSplit(
  records: InsuranceRecord[],
  testSize: number,
  randomState: number,
): { train: InsuranceRecord[]; test: InsuranceRecord[] } {
  const rng = createSeededRng(randomState);
  const indices = records.map((_, idx) => idx);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  const testCount = Math.max(
    1,
    Math.min(records.length - 1, Math.round(records.length * testSize)),
  );
  const testSet = indices.slice(0, testCount).map((i) => records[i]);
  const trainSet = indices.slice(testCount).map((i) => records[i]);
  return { train: trainSet, test: testSet };
}

function fitScaler(
  rows: ClientProfile[],
  descriptors: FeatureDescriptor[],
  scaleNumeric: boolean,
): FittedScaler {
  const n = rows.length;
  const p = descriptors.length;
  const means = new Array(p).fill(0);
  const stds = new Array(p).fill(1);

  if (!scaleNumeric || n === 0) {
    return { means, stds };
  }

  for (let j = 0; j < p; j++) {
    if (!descriptors[j].isNumericContinuous) continue;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      sum += descriptors[j].extract(rows[i]);
    }
    const mean = sum / n;
    let sq = 0;
    for (let i = 0; i < n; i++) {
      const diff = descriptors[j].extract(rows[i]) - mean;
      sq += diff * diff;
    }
    const std = Math.sqrt(sq / n);
    means[j] = mean;
    stds[j] = std > 1e-9 ? std : 1;
  }

  return { means, stds };
}

function transformRows(
  rows: ClientProfile[],
  descriptors: FeatureDescriptor[],
  scaler: FittedScaler,
): number[][] {
  return rows.map((row) =>
    descriptors.map(
      (desc, j) => (desc.extract(row) - scaler.means[j]) / scaler.stds[j],
    ),
  );
}

/**
 * Solves (X_aug^T X_aug + diag([0, alpha, ..., alpha])) w = X_aug^T y
 * using Gaussian elimination with partial pivoting.
 */
function solveRidgeNormalEquations(
  X: number[][],
  y: number[],
  alpha: number,
): { intercept: number; weights: number[] } {
  const n = X.length;
  const p = X[0]?.length ?? 0;
  const dim = p + 1;

  // Build symmetric matrix A of size (p+1) x (p+1) and vector b of size (p+1)
  const A: number[][] = Array.from({ length: dim }, () =>
    new Array(dim).fill(0),
  );
  const b: number[] = new Array(dim).fill(0);

  for (let i = 0; i < n; i++) {
    const row = X[i];
    const yi = y[i];
    A[0][0] += 1;
    b[0] += yi;
    for (let j = 0; j < p; j++) {
      const xj = row[j];
      A[0][j + 1] += xj;
      A[j + 1][0] += xj;
      b[j + 1] += xj * yi;
      for (let k = j; k < p; k++) {
        const prod = xj * row[k];
        A[j + 1][k + 1] += prod;
        if (k !== j) A[k + 1][j + 1] += prod;
      }
    }
  }

  // Regularization penalty on feature coefficients (never intercept)
  const effectiveAlpha = Math.max(1e-6, alpha);
  for (let j = 1; j < dim; j++) {
    A[j][j] += effectiveAlpha;
  }

  // Gaussian elimination with partial pivoting
  for (let col = 0; col < dim; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(A[col][col]);
    for (let r = col + 1; r < dim; r++) {
      const val = Math.abs(A[r][col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = r;
      }
    }
    if (pivotRow !== col) {
      [A[col], A[pivotRow]] = [A[pivotRow], A[col]];
      [b[col], b[pivotRow]] = [b[pivotRow], b[col]];
    }
    const diag = Math.abs(A[col][col]) < 1e-12 ? 1e-12 : A[col][col];
    for (let r = col + 1; r < dim; r++) {
      const factor = A[r][col] / diag;
      if (factor === 0) continue;
      for (let c = col; c < dim; c++) {
        A[r][c] -= factor * A[col][c];
      }
      b[r] -= factor * b[col];
    }
  }

  const w = new Array(dim).fill(0);
  for (let r = dim - 1; r >= 0; r--) {
    let sum = b[r];
    for (let c = r + 1; c < dim; c++) {
      sum -= A[r][c] * w[c];
    }
    const diag = Math.abs(A[r][r]) < 1e-12 ? 1e-12 : A[r][r];
    w[r] = sum / diag;
  }

  return {
    intercept: w[0],
    weights: w.slice(1),
  };
}

interface TreeNode {
  isLeaf: boolean;
  value: number;
  featureIndex?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

function fitRegressionTree(
  X: number[][],
  residuals: number[],
  indices: number[],
  depth: number,
  maxDepth: number,
  minSamplesLeaf: number,
  featureGainAccumulator: number[],
): TreeNode {
  const n = indices.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += residuals[indices[i]];
  const mean = n > 0 ? sum / n : 0;

  if (depth >= maxDepth || n < minSamplesLeaf * 2) {
    return { isLeaf: true, value: mean };
  }

  const numFeatures = X[0]?.length ?? 0;
  const totalSq = sum * sum / n;
  let bestGain = 1e-7;
  let bestFeature = -1;
  let bestThreshold = 0;
  let bestLeftIdx: number[] = [];
  let bestRightIdx: number[] = [];

  for (let f = 0; f < numFeatures; f++) {
    // Sort indices by feature f
    const sorted = [...indices].sort((a, b) => X[a][f] - X[b][f]);
    let leftSum = 0;

    for (let i = 0; i < n - 1; i++) {
      const idx = sorted[i];
      const nextIdx = sorted[i + 1];
      leftSum += residuals[idx];
      const leftCount = i + 1;
      const rightCount = n - leftCount;

      if (leftCount < minSamplesLeaf || rightCount < minSamplesLeaf) continue;
      const val = X[idx][f];
      const nextVal = X[nextIdx][f];
      if (Math.abs(nextVal - val) < 1e-9) continue;

      const rightSum = sum - leftSum;
      const score =
        (leftSum * leftSum) / leftCount +
        (rightSum * rightSum) / rightCount -
        totalSq;

      if (score > bestGain) {
        bestGain = score;
        bestFeature = f;
        bestThreshold = (val + nextVal) / 2;
      }
    }
  }

  if (bestFeature === -1) {
    return { isLeaf: true, value: mean };
  }

  featureGainAccumulator[bestFeature] += bestGain;
  bestLeftIdx = [];
  bestRightIdx = [];
  for (let i = 0; i < n; i++) {
    const idx = indices[i];
    if (X[idx][bestFeature] <= bestThreshold) {
      bestLeftIdx.push(idx);
    } else {
      bestRightIdx.push(idx);
    }
  }

  return {
    isLeaf: false,
    value: mean,
    featureIndex: bestFeature,
    threshold: bestThreshold,
    left: fitRegressionTree(
      X,
      residuals,
      bestLeftIdx,
      depth + 1,
      maxDepth,
      minSamplesLeaf,
      featureGainAccumulator,
    ),
    right: fitRegressionTree(
      X,
      residuals,
      bestRightIdx,
      depth + 1,
      maxDepth,
      minSamplesLeaf,
      featureGainAccumulator,
    ),
  };
}

function predictTree(node: TreeNode, x: number[]): number {
  let curr = node;
  while (!curr.isLeaf) {
    if (x[curr.featureIndex!] <= curr.threshold!) {
      curr = curr.left!;
    } else {
      curr = curr.right!;
    }
  }
  return curr.value;
}

function fitGradientBoosting(
  X: number[][],
  y: number[],
  nEstimators: number,
  maxDepth: number,
  learningRate: number,
): {
  basePrediction: number;
  trees: TreeNode[];
  featureGains: number[];
  predictMatrix: (mat: number[][]) => number[];
} {
  const n = X.length;
  const p = X[0]?.length ?? 0;
  const basePrediction = y.reduce((a, b) => a + b, 0) / Math.max(1, n);
  const currentPreds = new Array(n).fill(basePrediction);
  const allIndices = Array.from({ length: n }, (_, i) => i);
  const trees: TreeNode[] = [];
  const featureGains = new Array(p).fill(0);

  for (let m = 0; m < nEstimators; m++) {
    const residuals = y.map((yi, i) => yi - currentPreds[i]);
    const tree = fitRegressionTree(
      X,
      residuals,
      allIndices,
      0,
      maxDepth,
      8,
      featureGains,
    );
    trees.push(tree);
    for (let i = 0; i < n; i++) {
      currentPreds[i] += learningRate * predictTree(tree, X[i]);
    }
  }

  const predictMatrix = (mat: number[][]) =>
    mat.map((row) => {
      let pred = basePrediction;
      for (let m = 0; m < trees.length; m++) {
        pred += learningRate * predictTree(trees[m], row);
      }
      return Math.max(800, pred);
    });

  return { basePrediction, trees, featureGains, predictMatrix };
}

export function computeMetrics(
  yTrue: number[],
  yPred: number[],
): RegressionMetrics {
  const n = yTrue.length;
  if (n === 0) return { r2: 0, rmse: 0, mae: 0, mape: 0 };

  const meanY = yTrue.reduce((a, b) => a + b, 0) / n;
  let ssRes = 0;
  let ssTot = 0;
  let absErr = 0;
  let pctErr = 0;

  for (let i = 0; i < n; i++) {
    const err = yTrue[i] - yPred[i];
    ssRes += err * err;
    ssTot += (yTrue[i] - meanY) ** 2;
    absErr += Math.abs(err);
    pctErr += Math.abs(err) / Math.max(1, Math.abs(yTrue[i]));
  }

  const r2 = ssTot > 1e-9 ? 1 - ssRes / ssTot : 0;
  const rmse = Math.sqrt(ssRes / n);
  const mae = absErr / n;
  const mape = (pctErr / n) * 100;

  return {
    r2: Number(r2.toFixed(4)),
    rmse: Number(rmse.toFixed(2)),
    mae: Number(mae.toFixed(2)),
    mape: Number(mape.toFixed(2)),
  };
}

function getEffectiveDescriptors(
  featureConfig: FeatureConfig,
  hyperparams: ModelHyperparams,
): FeatureDescriptor[] {
  const effectiveConfig: FeatureConfig =
    hyperparams.algorithm === 'polynomial_ridge'
      ? {
          ...featureConfig,
          includeAgeSquared: true,
          includeSmokerBmiInteraction: true,
        }
      : featureConfig;
  const descriptors = getFeatureDescriptors(effectiveConfig);

  if (hyperparams.algorithm === 'polynomial_ridge') {
    descriptors.push({
      name: 'bmi_sq',
      label: 'BMI² (Curvature)',
      isNumericContinuous: true,
      extract: (r) => r.bmi * r.bmi,
    });
  }

  return descriptors;
}

function fitCoreAlgorithm(
  trainRows: InsuranceRecord[],
  descriptors: FeatureDescriptor[],
  featureConfig: FeatureConfig,
  hyperparams: ModelHyperparams,
): {
  scaler: FittedScaler;
  predictMatrix: (X: number[][]) => number[];
  intercept: number;
  weights: number[] | null;
  featureGains: number[] | null;
} {
  const scaler = fitScaler(trainRows, descriptors, featureConfig.scaleNumeric);
  const XTrain = transformRows(trainRows, descriptors, scaler);
  const yTrain = trainRows.map((r) => r.charges);

  if (hyperparams.algorithm === 'gradient_boosting') {
    const gbrt = fitGradientBoosting(
      XTrain,
      yTrain,
      hyperparams.nEstimators,
      hyperparams.maxDepth,
      hyperparams.learningRate,
    );
    return {
      scaler,
      predictMatrix: gbrt.predictMatrix,
      intercept: gbrt.basePrediction,
      weights: null,
      featureGains: gbrt.featureGains,
    };
  }

  const alpha =
    hyperparams.algorithm === 'linear' ? 1e-6 : Math.max(0.01, hyperparams.alpha);
  const { intercept, weights } = solveRidgeNormalEquations(XTrain, yTrain, alpha);

  const predictMatrix = (X: number[][]) =>
    X.map((row) => {
      let pred = intercept;
      for (let j = 0; j < weights.length; j++) {
        pred += weights[j] * row[j];
      }
      return Math.max(800, pred);
    });

  return {
    scaler,
    predictMatrix,
    intercept,
    weights,
    featureGains: null,
  };
}

export function getAlgorithmDisplayName(algorithm: ModelAlgorithm): string {
  switch (algorithm) {
    case 'linear':
      return 'Ordinary Least Squares (LinearRegression)';
    case 'ridge':
      return 'Ridge Regression (L2 Regularized)';
    case 'polynomial_ridge':
      return 'Polynomial Features (deg=2) + Ridge';
    case 'gradient_boosting':
      return 'Gradient Boosting Regressor';
  }
}

export function trainInsuranceModel(
  records: InsuranceRecord[],
  featureConfig: FeatureConfig,
  hyperparams: ModelHyperparams,
): TrainedModelResult {
  const { train, test } = trainTestSplit(
    records,
    featureConfig.testSize,
    featureConfig.randomState,
  );
  const descriptors = getEffectiveDescriptors(featureConfig, hyperparams);

  const fitted = fitCoreAlgorithm(train, descriptors, featureConfig, hyperparams);

  const XTrain = transformRows(train, descriptors, fitted.scaler);
  const yTrain = train.map((r) => r.charges);
  const trainPreds = fitted.predictMatrix(XTrain);
  const trainMetrics = computeMetrics(yTrain, trainPreds);

  const XTest = transformRows(test, descriptors, fitted.scaler);
  const yTest = test.map((r) => r.charges);
  const testPreds = fitted.predictMatrix(XTest);
  const testMetrics = computeMetrics(yTest, testPreds);

  // 5-Fold Cross-Validation on training set
  const kFolds = 5;
  const foldSize = Math.floor(train.length / kFolds);
  const cvScores: number[] = [];
  for (let f = 0; f < kFolds; f++) {
    const valStart = f * foldSize;
    const valEnd = f === kFolds - 1 ? train.length : valStart + foldSize;
    const cvVal = train.slice(valStart, valEnd);
    const cvTrain = [...train.slice(0, valStart), ...train.slice(valEnd)];
    if (cvVal.length === 0 || cvTrain.length === 0) continue;

    const cvFit = fitCoreAlgorithm(
      cvTrain,
      descriptors,
      featureConfig,
      hyperparams,
    );
    const XCvVal = transformRows(cvVal, descriptors, cvFit.scaler);
    const yCvVal = cvVal.map((r) => r.charges);
    const cvPreds = cvFit.predictMatrix(XCvVal);
    cvScores.push(computeMetrics(yCvVal, cvPreds).r2);
  }

  const cvR2Mean =
    cvScores.reduce((a, b) => a + b, 0) / Math.max(1, cvScores.length);
  const cvR2Std = Math.sqrt(
    cvScores.reduce((s, v) => s + (v - cvR2Mean) ** 2, 0) /
      Math.max(1, cvScores.length),
  );

  // Build feature importances
  let featureImportances: FeatureImportanceItem[] = [];
  if (fitted.weights) {
    // Multiply weight by training column std when unscaled so importance reflects dollar impact
    const absImpacts = fitted.weights.map((w, j) => {
      if (featureConfig.scaleNumeric && descriptors[j].isNumericContinuous) {
        return Math.abs(w);
      }
      // Compute std of column j in training set
      const col = XTrain.map((r) => r[j]);
      const mean = col.reduce((a, b) => a + b, 0) / Math.max(1, col.length);
      const std = Math.sqrt(
        col.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, col.length),
      );
      return Math.abs(w * Math.max(std, 0.25));
    });
    const totalImpact = absImpacts.reduce((a, b) => a + b, 0) || 1;

    featureImportances = descriptors
      .map((desc, j) => ({
        name: desc.name,
        label: desc.label,
        coefficient: Number(fitted.weights![j].toFixed(2)),
        standardizedWeight: Number(
          (fitted.weights![j] >= 0 ? absImpacts[j] : -absImpacts[j]).toFixed(2),
        ),
        importanceShare: absImpacts[j] / totalImpact,
      }))
      .sort((a, b) => b.importanceShare - a.importanceShare);
  } else if (fitted.featureGains) {
    const totalGain = fitted.featureGains.reduce((a, b) => a + b, 0) || 1;
    featureImportances = descriptors
      .map((desc, j) => ({
        name: desc.name,
        label: desc.label,
        coefficient: null,
        standardizedWeight: Number(fitted.featureGains![j].toFixed(2)),
        importanceShare: fitted.featureGains![j] / totalGain,
      }))
      .sort((a, b) => b.importanceShare - a.importanceShare);
  }

  const testPredictions: PredictionPoint[] = test.map((row, idx) => ({
    id: row.id,
    actual: row.charges,
    predicted: Number(testPreds[idx].toFixed(2)),
    residual: Number((row.charges - testPreds[idx]).toFixed(2)),
    smoker: row.smoker,
    age: row.age,
    bmi: row.bmi,
  }));

  // Reference baseline profile for counterfactual explanation on tree models
  const baselineProfile: ClientProfile = {
    age: 39,
    sex: 'female',
    bmi: 28,
    children: 1,
    smoker: 'no',
    region: 'northeast',
  };

  const predict = (client: ClientProfile): ClientPredictionResult => {
    const XClient = transformRows([client], descriptors, fitted.scaler);
    const predictedCharge = Number(fitted.predictMatrix(XClient)[0].toFixed(2));

    let baseRate = fitted.intercept;
    const contributions: ContributionStep[] = [];

    if (fitted.weights) {
      // Exact linear decomposition: intercept + sum(w_j * x_j)
      for (let j = 0; j < descriptors.length; j++) {
        const contrib = fitted.weights[j] * XClient[0][j];
        if (Math.abs(contrib) >= 1) {
          contributions.push({
            label: descriptors[j].label,
            featureKey: descriptors[j].name,
            amount: Number(contrib.toFixed(2)),
          });
        }
      }
      const sumContribs = contributions.reduce((s, c) => s + c.amount, 0);
      // Adjust tiny clamping difference if prediction hit floor
      if (Math.abs(baseRate + sumContribs - predictedCharge) > 1) {
        baseRate = Number((predictedCharge - sumContribs).toFixed(2));
      }
    } else {
      // Sequential counterfactual attribution from baseline profile so waterfall sums exactly
      const XBase = transformRows([baselineProfile], descriptors, fitted.scaler);
      let currentProfile: ClientProfile = { ...baselineProfile };
      let currentPred = fitted.predictMatrix(XBase)[0];
      baseRate = Number(currentPred.toFixed(2));

      const steps: { key: keyof ClientProfile; label: string }[] = [
        { key: 'age', label: 'Age & Aging Curve' },
        { key: 'bmi', label: 'Body Mass Index (BMI)' },
        { key: 'smoker', label: 'Smoking Status & Interactions' },
        { key: 'children', label: 'Covered Dependents' },
        { key: 'sex', label: 'Sex Demographics' },
        { key: 'region', label: 'Geographic Region' },
      ];

      for (const step of steps) {
        const nextProfile = { ...currentProfile, [step.key]: client[step.key] };
        const XNext = transformRows([nextProfile], descriptors, fitted.scaler);
        const nextPred = fitted.predictMatrix(XNext)[0];
        const delta = nextPred - currentPred;
        if (Math.abs(delta) >= 1) {
          contributions.push({
            label: step.label,
            featureKey: step.key,
            amount: Number(delta.toFixed(2)),
          });
        }
        currentProfile = nextProfile;
        currentPred = nextPred;
      }
    }

    contributions.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));

    const bandHalfWidth = Math.max(950, testMetrics.rmse * 1.15);
    const lowerBound = Number(Math.max(800, predictedCharge - bandHalfWidth).toFixed(2));
    const upperBound = Number((predictedCharge + bandHalfWidth).toFixed(2));
    const monthlyPremium = Number(((predictedCharge * 1.12) / 12).toFixed(2));

    let riskTier: 'Standard' | 'Elevated' | 'High Risk' = 'Standard';
    if (predictedCharge >= 24000) riskTier = 'High Risk';
    else if (predictedCharge >= 12000) riskTier = 'Elevated';

    return {
      predictedCharge,
      lowerBound,
      upperBound,
      monthlyPremium,
      riskTier,
      baseRate: Number(baseRate.toFixed(2)),
      contributions,
    };
  };

  return {
    id: `${hyperparams.algorithm}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    name: getAlgorithmDisplayName(hyperparams.algorithm),
    algorithm: hyperparams.algorithm,
    hyperparams: { ...hyperparams },
    featureConfig: { ...featureConfig },
    featureNames: descriptors.map((d) => d.name),
    trainSize: train.length,
    testSize: test.length,
    trainMetrics,
    testMetrics,
    cvR2Mean: Number(cvR2Mean.toFixed(4)),
    cvR2Std: Number(cvR2Std.toFixed(4)),
    intercept: Number(fitted.intercept.toFixed(2)),
    featureImportances,
    testPredictions,
    trainedAt: new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    predict,
  };
}
