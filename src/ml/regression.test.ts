import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCorrelationMatrix,
  computeDatasetStats,
  createManualPolicyRecord,
  detectDatasetOutliers,
  generateInsuranceDataset,
  parseInsuranceCsv,
} from './dataset';
import {
  DEFAULT_FEATURE_CONFIG,
  DEFAULT_HYPERPARAMS,
  trainInsuranceModel,
  trainTestSplit,
} from './regression';
import { generatePythonScript } from './pythonCodeGen';

test('generateInsuranceDataset produces 1338 realistic deterministic records with names', () => {
  const ds1 = generateInsuranceDataset(1338, 42);
  const ds2 = generateInsuranceDataset(1338, 42);
  assert.equal(ds1.length, 1338);
  assert.deepEqual(ds1[0], ds2[0]);
  assert.ok(ds1[0].name.includes(' '));

  const stats = computeDatasetStats(ds1);
  assert.equal(stats.count, 1338);
  assert.ok(stats.smokerMeanCharge > stats.nonSmokerMeanCharge * 2.5);
  assert.ok(stats.meanAge >= 35 && stats.meanAge <= 45);
});

test('computeCorrelationMatrix identifies smoker as strongest positive driver', () => {
  const ds = generateInsuranceDataset(1338, 42);
  const corr = computeCorrelationMatrix(ds);
  const smokerCharge = corr.cells.find(
    (c) => c.row === 'smoker' && c.col === 'charges',
  );
  assert.ok(smokerCharge && smokerCharge.value > 0.7);
});

test('parseInsuranceCsv handles optional name column and preserves capitalization', () => {
  const csvWithoutName = [
    'age,sex,bmi,children,smoker,region,charges',
    ...Array.from({ length: 25 }, (_, i) =>
      `${25 + i},female,${(24 + i * 0.3).toFixed(1)},1,${i % 4 === 0 ? 'yes' : 'no'},northeast,${3200 + i * 400}`,
    ),
  ].join('\n');
  const resNoName = parseInsuranceCsv(csvWithoutName);
  assert.equal(resNoName.error, undefined);
  assert.equal(resNoName.records.length, 25);
  assert.ok(resNoName.records[0].name.length > 2);

  const csvWithName = [
    'name,age,sex,bmi,children,smoker,region,charges',
    'Clara Vance,34,female,24.2,1,no,northeast,4100',
    ...Array.from({ length: 24 }, (_, i) =>
      `Client ${i + 2},${25 + i},male,${(24 + i * 0.3).toFixed(1)},1,no,northeast,${3200 + i * 400}`,
    ),
  ].join('\n');
  const resWithName = parseInsuranceCsv(csvWithName);
  assert.equal(resWithName.error, undefined);
  assert.equal(resWithName.records[0].name, 'Clara Vance');

  const badRes = parseInsuranceCsv('foo,bar\n1,2');
  assert.ok(badRes.error);
});

test('detectDatasetOutliers flags significant outliers in charges and bmi', () => {
  const cleanCsv = [
    'age,sex,bmi,children,smoker,region,charges',
    ...Array.from({ length: 25 }, (_, i) =>
      `${25 + i},female,${(24 + i * 0.2).toFixed(1)},1,no,northeast,${4000 + i * 250}`,
    ),
  ].join('\n');
  const cleanRecords = parseInsuranceCsv(cleanCsv).records;
  const cleanReport = detectDatasetOutliers(cleanRecords);
  assert.equal(cleanReport.hasSignificantOutliers, false);

  const outlierCsv = [
    'age,sex,bmi,children,smoker,region,charges',
    ...Array.from({ length: 24 }, (_, i) =>
      `${25 + i},female,${(24 + i * 0.2).toFixed(1)},1,no,northeast,${4000 + i * 250}`,
    ),
    '52,male,64.5,2,yes,southeast,185000',
  ].join('\n');
  const outlierRecords = parseInsuranceCsv(outlierCsv).records;
  const outlierReport = detectDatasetOutliers(outlierRecords);
  assert.equal(outlierReport.hasSignificantOutliers, true);
  assert.equal(outlierReport.charges.isSignificant, true);
  assert.equal(outlierReport.bmi.isSignificant, true);
  assert.equal(outlierReport.charges.maxOutlier, 185000);
  assert.equal(outlierReport.bmi.maxOutlier, 64.5);
});

test('createManualPolicyRecord appends sequential ID and estimates charges when blank', () => {
  const ds = generateInsuranceDataset(100, 42);
  const model = trainInsuranceModel(ds, DEFAULT_FEATURE_CONFIG, DEFAULT_HYPERPARAMS);

  const estimatedRec = createManualPolicyRecord(
    ds,
    {
      name: '  Maya Thompson  ',
      age: 42,
      sex: 'female',
      bmi: 31.4,
      children: 2,
      smoker: 'yes',
      region: 'southeast',
      charges: null,
    },
    (p) => model.predict(p).predictedCharge,
  );
  assert.equal(estimatedRec.id, 101);
  assert.equal(estimatedRec.name, 'Maya Thompson');
  assert.ok(estimatedRec.charges > 25000);

  const explicitRec = createManualPolicyRecord(
    [...ds, estimatedRec],
    {
      name: 'Liam OConnor',
      age: 31,
      sex: 'male',
      bmi: 24.5,
      children: 0,
      smoker: 'no',
      region: 'northeast',
      charges: 19250.5,
    },
    (p) => model.predict(p).predictedCharge,
  );
  assert.equal(explicitRec.id, 102);
  assert.equal(explicitRec.charges, 19250.5);
});

test('trainTestSplit partitions deterministically with exact counts', () => {
  const ds = generateInsuranceDataset(100, 42);
  const { train, test: testRows } = trainTestSplit(ds, 0.2, 42);
  assert.equal(train.length, 80);
  assert.equal(testRows.length, 20);
});

test('Ridge with interaction features achieves high test R2 and accurate client attribution', () => {
  const ds = generateInsuranceDataset(1338, 42);
  const model = trainInsuranceModel(ds, DEFAULT_FEATURE_CONFIG, DEFAULT_HYPERPARAMS);

  assert.ok(
    model.testMetrics.r2 > 0.85,
    `Expected R2 > 0.85, got ${model.testMetrics.r2}`,
  );
  assert.ok(model.cvR2Mean > 0.83);

  const nonSmoker = model.predict({
    age: 35,
    sex: 'female',
    bmi: 24.5,
    children: 1,
    smoker: 'no',
    region: 'northeast',
  });
  const obeseSmoker = model.predict({
    age: 35,
    sex: 'female',
    bmi: 34.5,
    children: 1,
    smoker: 'yes',
    region: 'northeast',
  });

  assert.ok(obeseSmoker.predictedCharge > nonSmoker.predictedCharge * 2.5);
  assert.equal(obeseSmoker.riskTier, 'High Risk');
  assert.equal(nonSmoker.riskTier, 'Standard');

  const sumContribs =
    obeseSmoker.baseRate +
    obeseSmoker.contributions.reduce((s, c) => s + c.amount, 0);
  assert.ok(Math.abs(sumContribs - obeseSmoker.predictedCharge) < 2.0);
});

test('GradientBoostingRegressor trains and improves over baseline', () => {
  const ds = generateInsuranceDataset(1338, 42);
  const gbrt = trainInsuranceModel(ds, DEFAULT_FEATURE_CONFIG, {
    ...DEFAULT_HYPERPARAMS,
    algorithm: 'gradient_boosting',
    nEstimators: 35,
    maxDepth: 3,
    learningRate: 0.14,
  });

  assert.ok(
    gbrt.testMetrics.r2 > 0.84,
    `Expected GBRT R2 > 0.84, got ${gbrt.testMetrics.r2}`,
  );
  const sample = gbrt.predict({
    age: 48,
    sex: 'male',
    bmi: 31.2,
    children: 2,
    smoker: 'yes',
    region: 'southeast',
  });
  const sum =
    sample.baseRate + sample.contributions.reduce((s, c) => s + c.amount, 0);
  assert.ok(Math.abs(sum - sample.predictedCharge) < 2.0);
});

test('generatePythonScript reflects active model and interaction features', () => {
  const script = generatePythonScript(DEFAULT_FEATURE_CONFIG, {
    ...DEFAULT_HYPERPARAMS,
    algorithm: 'gradient_boosting',
  });
  assert.ok(script.includes('GradientBoostingRegressor'));
  assert.ok(script.includes('smoker_x_bmi'));
});
