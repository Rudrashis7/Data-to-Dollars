import { useState } from 'react';
import { PredictionPoint, TrainedModelResult } from '../types/insurance';

interface DiagnosticsViewProps {
  activeModel: TrainedModelResult;
  onProceedToPricer: () => void;
}

function formatSignedUsd(val: number): string {
  const abs = Math.abs(val).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${val >= 0 ? '+' : '-'}$${abs}`;
}

export function DiagnosticsView({
  activeModel,
  onProceedToPricer,
}: DiagnosticsViewProps) {
  const [hoveredPoint, setHoveredPoint] = useState<PredictionPoint | null>(
    null,
  );

  const points = activeModel.testPredictions;
  const maxVal = Math.max(
    45000,
    ...points.map((p) => Math.max(p.actual, p.predicted)),
  );
  const axisMax = Math.ceil(maxVal / 5000) * 5000;

  const maxAbsResidual = Math.max(
    6000,
    ...points.map((p) => Math.abs(p.residual)),
  );
  const resBound = Math.ceil(maxAbsResidual / 2000) * 2000;

  // Shared SVG geometry
  const width = 540;
  const height = 320;
  const pad = { top: 20, right: 20, bottom: 42, left: 64 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const toX = (val: number) => pad.left + (val / Math.max(1, axisMax)) * plotW;
  const toY = (val: number) =>
    pad.top + plotH - (val / Math.max(1, axisMax)) * plotH;

  const toResY = (res: number) =>
    pad.top + plotH / 2 - (res / Math.max(1, resBound)) * (plotH / 2);

  return (
    <div className="space-y-8">
      {/* Diagnostic Plots Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Actual vs Predicted */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
          <div className="mb-3">
            <h2 className="text-base font-semibold text-slate-900">
              Actual vs. Predicted Charges (Holdout Set)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Points aligned along the dashed 45° line indicate exact pricing
              accuracy (n={points.length}).
            </p>
          </div>

          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto"
            role="img"
            aria-label="Actual versus predicted insurance charges scatter plot"
          >
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const v = axisMax * t;
              const y = toY(v);
              const x = toX(v);
              return (
                <g key={t}>
                  <line
                    x1={pad.left}
                    y1={y}
                    x2={width - pad.right}
                    y2={y}
                    stroke="#e2e8f0"
                    strokeDasharray={t === 0 ? undefined : '3 3'}
                  />
                  <text
                    x={pad.left - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-500 text-[10px] font-mono"
                  >
                    ${Math.round(v / 1000)}k
                  </text>
                  <text
                    x={x}
                    y={pad.top + plotH + 16}
                    textAnchor="middle"
                    className="fill-slate-500 text-[10px] font-mono"
                  >
                    ${Math.round(v / 1000)}k
                  </text>
                </g>
              );
            })}

            {/* 45 degree identity line */}
            <line
              x1={toX(0)}
              y1={toY(0)}
              x2={toX(axisMax)}
              y2={toY(axisMax)}
              stroke="#0f172a"
              strokeWidth={1.5}
              strokeDasharray="5 4"
            />

            <text
              x={pad.left + plotW / 2}
              y={height - 6}
              textAnchor="middle"
              className="fill-slate-600 text-[11px] font-medium"
            >
              Predicted Annual Charges (USD)
            </text>

            {points.map((pt) => (
              <circle
                key={pt.id}
                cx={toX(pt.predicted)}
                cy={toY(pt.actual)}
                r={hoveredPoint?.id === pt.id ? 5.5 : 3.2}
                fill={pt.smoker === 'yes' ? '#dc2626' : '#0f766e'}
                fillOpacity={0.68}
                stroke={hoveredPoint?.id === pt.id ? '#0f172a' : 'none'}
                strokeWidth={1.5}
                onMouseEnter={() => setHoveredPoint(pt)}
                onMouseLeave={() => setHoveredPoint(null)}
                className="cursor-pointer"
              />
            ))}
          </svg>

          <div className="mt-2 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-teal-700 inline-block" />
                Non-Smoker
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block" />
                Smoker
              </span>
            </div>
            <span className="font-mono tabular-nums">
              {hoveredPoint
                ? `Actual $${hoveredPoint.actual.toLocaleString()} vs Pred $${hoveredPoint.predicted.toLocaleString()}`
                : `R² = ${activeModel.testMetrics.r2.toFixed(4)}`}
            </span>
          </div>
        </div>

        {/* Residuals Plot */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
          <div className="mb-3">
            <h2 className="text-base font-semibold text-slate-900">
              Residuals vs. Predicted Charges
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Random scatter around $0 indicates well-captured non-linearities.
            </p>
          </div>

          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto"
            role="img"
            aria-label="Residuals versus predicted charges scatter plot"
          >
            {[-1, -0.5, 0, 0.5, 1].map((t) => {
              const rVal = resBound * t;
              const y = toResY(rVal);
              return (
                <g key={t}>
                  <line
                    x1={pad.left}
                    y1={y}
                    x2={width - pad.right}
                    y2={y}
                    stroke={t === 0 ? '#0f172a' : '#e2e8f0'}
                    strokeWidth={t === 0 ? 1.5 : 1}
                    strokeDasharray={t === 0 ? '5 4' : '3 3'}
                  />
                  <text
                    x={pad.left - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-500 text-[10px] font-mono"
                  >
                    {rVal === 0
                      ? '$0'
                      : `${rVal > 0 ? '+' : '-'}$${Math.abs(Math.round(rVal / 1000))}k`}
                  </text>
                </g>
              );
            })}

            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const v = axisMax * t;
              const x = toX(v);
              return (
                <text
                  key={t}
                  x={x}
                  y={pad.top + plotH + 16}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px] font-mono"
                >
                  ${Math.round(v / 1000)}k
                </text>
              );
            })}

            <text
              x={pad.left + plotW / 2}
              y={height - 6}
              textAnchor="middle"
              className="fill-slate-600 text-[11px] font-medium"
            >
              Predicted Annual Charges (USD)
            </text>

            {points.map((pt) => (
              <circle
                key={pt.id}
                cx={toX(pt.predicted)}
                cy={toResY(pt.residual)}
                r={hoveredPoint?.id === pt.id ? 5.5 : 3.2}
                fill={pt.smoker === 'yes' ? '#dc2626' : '#0f766e'}
                fillOpacity={0.68}
                stroke={hoveredPoint?.id === pt.id ? '#0f172a' : 'none'}
                strokeWidth={1.5}
                onMouseEnter={() => setHoveredPoint(pt)}
                onMouseLeave={() => setHoveredPoint(null)}
                className="cursor-pointer"
              />
            ))}
          </svg>

          <div className="mt-2 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>RMSE: ${activeModel.testMetrics.rmse.toLocaleString('en-US')}</span>
            <span className="font-mono tabular-nums">
              {hoveredPoint
                ? `Residual: ${hoveredPoint.residual >= 0 ? '+' : ''}$${hoveredPoint.residual.toLocaleString()}`
                : `MAE: $${activeModel.testMetrics.mae.toLocaleString('en-US')}`}
            </span>
          </div>
        </div>
      </div>

      {/* Feature Importance & Coefficients */}
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Actuarial Feature Importance & Learned Weights
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Relative explanatory weight of each attribute in{' '}
              {activeModel.name}.
            </p>
          </div>
          <button
            type="button"
            onClick={onProceedToPricer}
            className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap"
          >
            Simulate Client Quote
          </button>
        </div>

        <div className="space-y-3">
          {activeModel.featureImportances.map((item) => {
            const pct = Math.max(1, item.importanceShare * 100);
            const isNegative =
              item.coefficient !== null && item.coefficient < 0;
            return (
              <div
                key={item.name}
                className="grid grid-cols-1 sm:grid-cols-12 items-center gap-3 text-xs"
              >
                <div className="sm:col-span-4">
                  <div className="font-medium text-slate-900">{item.label}</div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {item.name}
                  </div>
                </div>

                <div className="sm:col-span-5">
                  <div className="w-full h-3 bg-slate-100 rounded-sm overflow-hidden">
                    <div
                      className={`h-full rounded-sm ${
                        isNegative ? 'bg-amber-600' : 'bg-teal-700'
                      }`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>

                <div className="sm:col-span-3 text-right font-mono tabular-nums text-slate-800">
                  <span className="font-semibold">
                    {(item.importanceShare * 100).toFixed(1)}%
                  </span>
                  {item.coefficient !== null && (
                    <span className="text-slate-500 ml-2">
                      ({formatSignedUsd(item.coefficient)})
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
