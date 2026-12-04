import { useMemo, useState } from 'react';
import { Check, Copy, Download, Play, Layers } from 'lucide-react';
import {
  FeatureConfig,
  ModelAlgorithm,
  ModelHyperparams,
  TrainedModelResult,
} from '../types/insurance';
import { generateNotebookJson, generatePythonScript } from '../ml/pythonCodeGen';

interface ModelLabViewProps {
  featureConfig: FeatureConfig;
  hyperparams: ModelHyperparams;
  activeModel: TrainedModelResult;
  leaderboard: TrainedModelResult[];
  onChangeHyperparams: (next: ModelHyperparams) => void;
  onTrainModel: () => void;
  onTrainAllBenchmarks: () => void;
  onSelectActiveModel: (modelId: string) => void;
  onProceedToDiagnostics: () => void;
}

const ALGORITHMS: {
  id: ModelAlgorithm;
  title: string;
  desc: string;
}[] = [
  {
    id: 'linear',
    title: 'LinearRegression (OLS)',
    desc: 'Closed-form ordinary least squares baseline.',
  },
  {
    id: 'ridge',
    title: 'Ridge Regression (L2)',
    desc: 'L2-penalized linear fit stabilizing correlated interaction terms.',
  },
  {
    id: 'polynomial_ridge',
    title: 'Polynomial (deg=2) + Ridge',
    desc: 'Adds quadratic age² and bmi² curvature alongside interactions.',
  },
  {
    id: 'gradient_boosting',
    title: 'GradientBoostingRegressor',
    desc: 'Sequential CART regression trees capturing non-linear thresholds.',
  },
];

export function ModelLabView({
  featureConfig,
  hyperparams,
  activeModel,
  leaderboard,
  onChangeHyperparams,
  onTrainModel,
  onTrainAllBenchmarks,
  onSelectActiveModel,
  onProceedToDiagnostics,
}: ModelLabViewProps) {
  const [copied, setCopied] = useState(false);

  const pythonScript = useMemo(
    () => generatePythonScript(featureConfig, hyperparams),
    [featureConfig, hyperparams],
  );

  const handleCopyPython = async () => {
    try {
      await navigator.clipboard.writeText(pythonScript);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleDownloadNotebook = () => {
    const content = generateNotebookJson(featureConfig, hyperparams);
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'predicting_insurance_charges.ipynb';
    a.click();
    URL.revokeObjectURL(url);
  };

  const updateParam = <K extends keyof ModelHyperparams>(
    key: K,
    value: ModelHyperparams[K],
  ) => {
    onChangeHyperparams({ ...hyperparams, [key]: value });
  };

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Algorithm & Hyperparameters */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Scikit-learn Estimator Configuration
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select a regression algorithm, tune hyperparameters, and evaluate
              on the holdout split.
            </p>
          </div>

          <div className="space-y-2">
            {ALGORITHMS.map((alg) => {
              const selected = hyperparams.algorithm === alg.id;
              return (
                <button
                  key={alg.id}
                  type="button"
                  onClick={() => updateParam('algorithm', alg.id)}
                  className={`w-full text-left p-3.5 rounded-lg border transition-colors ${
                    selected
                      ? 'border-teal-700 bg-teal-50/50'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900">
                    {alg.title}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">{alg.desc}</div>
                </button>
              );
            })}
          </div>

          {/* Contextual Hyperparameters */}
          {(hyperparams.algorithm === 'ridge' ||
            hyperparams.algorithm === 'polynomial_ridge') && (
            <div className="pt-4 border-t border-slate-100 space-y-2">
              <div className="flex justify-between text-xs font-medium text-slate-700">
                <label htmlFor="ridge-alpha">
                  Regularization Strength (alpha)
                </label>
                <span className="font-mono tabular-nums text-slate-900">
                  {hyperparams.alpha.toFixed(1)}
                </span>
              </div>
              <input
                id="ridge-alpha"
                type="range"
                min={0.1}
                max={25}
                step={0.5}
                value={hyperparams.alpha}
                onChange={(e) => updateParam('alpha', Number(e.target.value))}
                className="w-full accent-teal-700"
              />
            </div>
          )}

          {hyperparams.algorithm === 'gradient_boosting' && (
            <div className="pt-4 border-t border-slate-100 space-y-4">
              <div>
                <div className="flex justify-between text-xs font-medium text-slate-700 mb-1">
                  <label htmlFor="gbrt-trees">
                    Boosting Trees (n_estimators)
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {hyperparams.nEstimators}
                  </span>
                </div>
                <input
                  id="gbrt-trees"
                  type="range"
                  min={15}
                  max={75}
                  step={5}
                  value={hyperparams.nEstimators}
                  onChange={(e) =>
                    updateParam('nEstimators', Number(e.target.value))
                  }
                  className="w-full accent-teal-700"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-medium text-slate-700 mb-1">
                  <label htmlFor="gbrt-depth">Max Tree Depth (max_depth)</label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {hyperparams.maxDepth}
                  </span>
                </div>
                <input
                  id="gbrt-depth"
                  type="range"
                  min={2}
                  max={4}
                  step={1}
                  value={hyperparams.maxDepth}
                  onChange={(e) =>
                    updateParam('maxDepth', Number(e.target.value))
                  }
                  className="w-full accent-teal-700"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-medium text-slate-700 mb-1">
                  <label htmlFor="gbrt-lr">Learning Rate (learning_rate)</label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {hyperparams.learningRate.toFixed(2)}
                  </span>
                </div>
                <input
                  id="gbrt-lr"
                  type="range"
                  min={0.05}
                  max={0.25}
                  step={0.01}
                  value={hyperparams.learningRate}
                  onChange={(e) =>
                    updateParam('learningRate', Number(e.target.value))
                  }
                  className="w-full accent-teal-700"
                />
              </div>
            </div>
          )}

          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={onTrainModel}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Train & Evaluate Model</span>
            </button>
            <button
              type="button"
              onClick={onTrainAllBenchmarks}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Run All 4 Benchmarks</span>
            </button>
          </div>
        </div>

        {/* Active Evaluation Metrics & Leaderboard */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Active Model Evaluation: {activeModel.name}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  Train n={activeModel.trainSize} · Holdout Test n=
                  {activeModel.testSize} · Features:{' '}
                  {activeModel.featureNames.length}
                </p>
              </div>
              <button
                type="button"
                onClick={onProceedToDiagnostics}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
              >
                Inspect Diagnostics
              </button>
            </div>

            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-md bg-slate-50 border border-slate-200">
                <div className="text-[11px] font-medium text-slate-500">
                  Holdout R²
                </div>
                <div className="mt-1 text-xl font-semibold font-mono text-teal-800 tabular-nums">
                  {activeModel.testMetrics.r2.toFixed(4)}
                </div>
                <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                  Train: {activeModel.trainMetrics.r2.toFixed(4)}
                </div>
              </div>

              <div className="p-3.5 rounded-md bg-slate-50 border border-slate-200">
                <div className="text-[11px] font-medium text-slate-500">
                  5-Fold CV R²
                </div>
                <div className="mt-1 text-xl font-semibold font-mono text-slate-900 tabular-nums">
                  {activeModel.cvR2Mean.toFixed(4)}
                </div>
                <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                  ± {activeModel.cvR2Std.toFixed(4)}
                </div>
              </div>

              <div className="p-3.5 rounded-md bg-slate-50 border border-slate-200">
                <div className="text-[11px] font-medium text-slate-500">
                  Holdout RMSE
                </div>
                <div className="mt-1 text-xl font-semibold font-mono text-slate-900 tabular-nums">
                  ${activeModel.testMetrics.rmse.toLocaleString('en-US', {
                    maximumFractionDigits: 0,
                  })}
                </div>
                <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                  Root Mean Sq Error
                </div>
              </div>

              <div className="p-3.5 rounded-md bg-slate-50 border border-slate-200">
                <div className="text-[11px] font-medium text-slate-500">
                  Holdout MAE
                </div>
                <div className="mt-1 text-xl font-semibold font-mono text-slate-900 tabular-nums">
                  ${activeModel.testMetrics.mae.toLocaleString('en-US', {
                    maximumFractionDigits: 0,
                  })}
                </div>
                <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                  MAPE: {activeModel.testMetrics.mape.toFixed(1)}%
                </div>
              </div>
            </div>
          </div>

          {/* Model Leaderboard */}
          <div className="bg-white border border-slate-200 rounded-lg">
            <div className="p-5 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                Trained Model Leaderboard
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Click any trained run to set it as the active model for
                diagnostics and client pricing.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2.5 px-4 font-medium">Estimator</th>
                    <th className="py-2.5 px-3 text-right font-medium">
                      Test R²
                    </th>
                    <th className="py-2.5 px-3 text-right font-medium">
                      CV R²
                    </th>
                    <th className="py-2.5 px-3 text-right font-medium">RMSE</th>
                    <th className="py-2.5 px-3 text-right font-medium">MAE</th>
                    <th className="py-2.5 px-4 text-right font-medium">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {leaderboard.map((m) => {
                    const isSelected = m.id === activeModel.id;
                    return (
                      <tr
                        key={m.id}
                        className={`h-11 transition-colors ${
                          isSelected ? 'bg-teal-50/40' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-4 font-medium text-slate-900">
                          <div>{m.name}</div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {m.featureNames.length} features · {m.trainedAt}
                          </div>
                        </td>
                        <td className="px-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {m.testMetrics.r2.toFixed(4)}
                        </td>
                        <td className="px-3 text-right font-mono text-slate-700 tabular-nums">
                          {m.cvR2Mean.toFixed(4)}
                        </td>
                        <td className="px-3 text-right font-mono text-slate-700 tabular-nums">
                          ${m.testMetrics.rmse.toLocaleString('en-US', {
                            maximumFractionDigits: 0,
                          })}
                        </td>
                        <td className="px-3 text-right font-mono text-slate-700 tabular-nums">
                          ${m.testMetrics.mae.toLocaleString('en-US', {
                            maximumFractionDigits: 0,
                          })}
                        </td>
                        <td className="px-4 text-right">
                          {isSelected ? (
                            <span className="font-semibold text-teal-800">
                              Active
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onSelectActiveModel(m.id)}
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded"
                            >
                              Activate
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Live Scikit-learn Python Code */}
      <div className="bg-slate-900 text-slate-100 rounded-lg border border-slate-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Synchronized Python & Scikit-learn Pipeline
            </h2>
            <p className="text-xs text-slate-400">
              Reflects your current feature engineering, train_test_split, and
              estimator hyperparameters.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyPython}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md transition-colors whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-teal-400" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy Code</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownloadNotebook}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-teal-400 hover:bg-teal-300 rounded-md transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download .ipynb</span>
            </button>
          </div>
        </div>
        <pre className="p-5 overflow-x-auto text-xs leading-relaxed font-mono text-slate-200">
          <code>{pythonScript}</code>
        </pre>
      </div>
    </div>
  );
}
