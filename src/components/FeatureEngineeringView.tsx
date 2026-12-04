import { useMemo } from 'react';
import {
  FeatureConfig,
  InsuranceRecord,
  TrainedModelResult,
} from '../types/insurance';
import { getFeatureDescriptors, trainTestSplit } from '../ml/regression';

interface FeatureEngineeringViewProps {
  records: InsuranceRecord[];
  featureConfig: FeatureConfig;
  activeModel: TrainedModelResult;
  onUpdateFeatureConfig: (next: FeatureConfig) => void;
  onApplyAndRetrain: () => void;
  onProceedToModelLab: () => void;
}

export function FeatureEngineeringView({
  records,
  featureConfig,
  activeModel,
  onUpdateFeatureConfig,
  onApplyAndRetrain,
  onProceedToModelLab,
}: FeatureEngineeringViewProps) {
  const split = useMemo(
    () =>
      trainTestSplit(
        records,
        featureConfig.testSize,
        featureConfig.randomState,
      ),
    [records, featureConfig.testSize, featureConfig.randomState],
  );

  const descriptors = useMemo(
    () => getFeatureDescriptors(featureConfig),
    [featureConfig],
  );

  const previewRows = split.train.slice(0, 6);

  const updateField = <K extends keyof FeatureConfig>(
    key: K,
    value: FeatureConfig[K],
  ) => {
    onUpdateFeatureConfig({ ...featureConfig, [key]: value });
  };

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Preprocessing & Split Controls */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-6">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Scikit-learn Preprocessing & Split
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Configure train_test_split and domain-engineered features before
              fitting your estimator.
            </p>
          </div>

          {/* Train / Test Split */}
          <div className="space-y-4 pt-4 border-t border-slate-100">
            <div>
              <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-1.5">
                <label htmlFor="test-size-slider">
                  Holdout Test Split (test_size)
                </label>
                <span className="font-mono tabular-nums text-slate-900">
                  {Math.round(featureConfig.testSize * 100)}% ({split.test.length}{' '}
                  rows)
                </span>
              </div>
              <input
                id="test-size-slider"
                type="range"
                min={0.1}
                max={0.4}
                step={0.05}
                value={featureConfig.testSize}
                onChange={(e) =>
                  updateField('testSize', Number(e.target.value))
                }
                className="w-full accent-teal-700"
              />
              <div className="flex justify-between text-[11px] text-slate-500 mt-1 tabular-nums">
                <span>Train: {split.train.length} rows</span>
                <span>Test: {split.test.length} rows</span>
              </div>
            </div>

            <div>
              <label
                htmlFor="random-state-input"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Random Seed (random_state)
              </label>
              <input
                id="random-state-input"
                type="number"
                min={0}
                max={9999}
                value={featureConfig.randomState}
                onChange={(e) =>
                  updateField(
                    'randomState',
                    Math.max(0, Number(e.target.value) || 0),
                  )
                }
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-2 focus:outline-teal-700"
              />
            </div>
          </div>

          {/* ColumnTransformer & Feature Engineering Toggles */}
          <div className="space-y-3 pt-4 border-t border-slate-100">
            <h3 className="text-xs font-semibold text-slate-800">
              ColumnTransformer & Interaction Terms
            </h3>

            <label className="flex items-start gap-3 p-3 rounded-md border border-slate-200 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={featureConfig.scaleNumeric}
                onChange={(e) => updateField('scaleNumeric', e.target.checked)}
                className="mt-0.5 accent-teal-700"
              />
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  StandardScaler on Continuous Features
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Zero-mean, unit-variance scaling fit strictly on X_train to
                  prevent leakage.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-md border border-slate-200 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={featureConfig.includeSmokerBmiInteraction}
                onChange={(e) =>
                  updateField('includeSmokerBmiInteraction', e.target.checked)
                }
                className="mt-0.5 accent-teal-700"
              />
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  Interaction: smoker × bmi
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Captures the steep BMI cost slope specific to active smokers.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-md border border-slate-200 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={featureConfig.includeObeseSmokerInteraction}
                onChange={(e) =>
                  updateField('includeObeseSmokerInteraction', e.target.checked)
                }
                className="mt-0.5 accent-teal-700"
              />
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  Clinical Threshold: bmi ≥ 30 & smoker × obese
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Models the sharp step-change in claims above the obesity
                  threshold.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-md border border-slate-200 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={featureConfig.includeAgeSquared}
                onChange={(e) =>
                  updateField('includeAgeSquared', e.target.checked)
                }
                className="mt-0.5 accent-teal-700"
              />
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  Quadratic Aging Term (age²)
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Captures accelerating medical expenses in older cohorts.
                </div>
              </div>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex items-center gap-2.5 p-2.5 rounded-md border border-slate-200 hover:bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={featureConfig.includeSex}
                  onChange={(e) => updateField('includeSex', e.target.checked)}
                  className="accent-teal-700"
                />
                <span className="text-xs font-medium text-slate-800">
                  OneHot: sex
                </span>
              </label>

              <label className="flex items-center gap-2.5 p-2.5 rounded-md border border-slate-200 hover:bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={featureConfig.includeRegion}
                  onChange={(e) =>
                    updateField('includeRegion', e.target.checked)
                  }
                  className="accent-teal-700"
                />
                <span className="text-xs font-medium text-slate-800">
                  OneHot: region
                </span>
              </label>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onApplyAndRetrain}
              className="flex-1 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap"
            >
              Apply Features & Retrain
            </button>
            <button
              type="button"
              onClick={onProceedToModelLab}
              className="px-4 py-2.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
            >
              Open Model Lab
            </button>
          </div>
        </div>

        {/* Right: Feature Matrix & Impact Summary */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Engineered Feature Schema ({descriptors.length} columns)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Active model ({activeModel.name}) Test R²:{' '}
                  <span className="font-mono font-semibold text-slate-800 tabular-nums">
                    {activeModel.testMetrics.r2.toFixed(4)}
                  </span>{' '}
                  · RMSE:{' '}
                  <span className="font-mono font-semibold text-slate-800 tabular-nums">
                    ${activeModel.testMetrics.rmse.toLocaleString('en-US')}
                  </span>
                </p>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2 px-3 font-medium">Column Name</th>
                    <th className="py-2 px-3 font-medium">Description</th>
                    <th className="py-2 px-3 font-medium">Transformer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {descriptors.map((d) => (
                    <tr key={d.name} className="h-9">
                      <td className="px-3 font-mono font-medium text-teal-800">
                        {d.name}
                      </td>
                      <td className="px-3 text-slate-700">{d.label}</td>
                      <td className="px-3 font-mono text-slate-500">
                        {d.isNumericContinuous
                          ? featureConfig.scaleNumeric
                            ? 'StandardScaler'
                            : 'passthrough'
                          : 'OneHot / Binary'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-6">
            <h2 className="text-base font-semibold text-slate-900">
              Training Sample Preview (X_train head)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Raw feature values extracted for the first 6 training records.
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2 px-2.5 font-mono">id</th>
                    {descriptors.slice(0, 7).map((d) => (
                      <th
                        key={d.name}
                        className="py-2 px-2.5 text-right font-mono whitespace-nowrap"
                      >
                        {d.name}
                      </th>
                    ))}
                    <th className="py-2 px-2.5 text-right font-mono">
                      charges
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {previewRows.map((row) => (
                    <tr key={row.id} className="h-9">
                      <td className="px-2.5 font-mono text-slate-500 tabular-nums">
                        #{row.id}
                      </td>
                      {descriptors.slice(0, 7).map((d) => (
                        <td
                          key={d.name}
                          className="px-2.5 text-right font-mono text-slate-800 tabular-nums"
                        >
                          {Number(d.extract(row).toFixed(2))}
                        </td>
                      ))}
                      <td className="px-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        ${row.charges.toLocaleString('en-US', {
                          maximumFractionDigits: 0,
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
