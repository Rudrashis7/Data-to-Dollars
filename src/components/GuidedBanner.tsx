import { useState } from 'react';
import { CheckCircle2, Circle, ChevronDown, ChevronUp } from 'lucide-react';
import { WorkspaceStage } from '../types/insurance';

export interface GuidedMilestone {
  id: string;
  stage: WorkspaceStage;
  title: string;
  hint: string;
  completed: boolean;
}

interface GuidedBannerProps {
  activeStage: WorkspaceStage;
  recordCount: number;
  activeModelName: string;
  activeModelR2: number;
  milestones: GuidedMilestone[];
  onSelectStage: (stage: WorkspaceStage) => void;
}

const STAGE_HEADERS: Record<
  WorkspaceStage,
  { number: string; title: string; subtitle: string }
> = {
  exploration: {
    number: '01.',
    title: 'Exploratory Data Analysis',
    subtitle:
      'Inspect policy distributions, cost drivers, and smoker-BMI non-linearity before modeling.',
  },
  features: {
    number: '02.',
    title: 'Feature Engineering & Data Split',
    subtitle:
      'Configure Scikit-learn ColumnTransformer encoding, scaling, and domain interaction terms.',
  },
  model: {
    number: '03.',
    title: 'Regression Model Lab',
    subtitle:
      'Train OLS, Ridge, Polynomial, and Gradient Boosting regressors with 5-fold cross-validation.',
  },
  diagnostics: {
    number: '04.',
    title: 'Residual Diagnostics & Feature Attribution',
    subtitle:
      'Validate holdout predictions, inspect residual variance, and quantify actuarial cost drivers.',
  },
  admin: {
    number: '05.',
    title: 'Admin Pricing & Underwriting Controls',
    subtitle:
      'Configure hybrid or pure manual rate tables, risk surcharges, regional multipliers, and tier thresholds.',
  },
  pricer: {
    number: '06.',
    title: 'Client Premium Pricer',
    subtitle:
      'Simulate personalized insurance quotes combining ML estimates, admin underwriting rules, and margin control.',
  },
};

export function GuidedBanner({
  activeStage,
  recordCount,
  activeModelName,
  activeModelR2,
  milestones,
  onSelectStage,
}: GuidedBannerProps) {
  const [showGuide, setShowGuide] = useState(true);
  const info = STAGE_HEADERS[activeStage];
  const completedCount = milestones.filter((m) => m.completed).length;

  return (
    <section className="border-b border-slate-200 bg-white">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1.5 tabular-nums">
              <span>Health Insurance Pricing Project</span>
              <span aria-hidden="true">·</span>
              <span>{recordCount.toLocaleString()} policy records</span>
              <span aria-hidden="true">·</span>
              <span>Active model: {activeModelName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-700">
                Test R² = {activeModelR2.toFixed(4)}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
              <span className="text-teal-700 mr-1.5">{info.number}</span>{' '}
              {info.title}
            </h1>
            <p className="mt-1.5 text-sm sm:text-base text-slate-600">
              {info.subtitle}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowGuide((prev) => !prev)}
            aria-expanded={showGuide}
            className="self-start lg:self-end inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <span className="tabular-nums">
              Guided Checklist ({completedCount}/{milestones.length})
            </span>
            {showGuide ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        {showGuide && (
          <div className="mt-5 pt-5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {milestones.map((m, idx) => {
              const isCurrent = activeStage === m.stage;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectStage(m.stage)}
                  className={`text-left p-3 rounded-lg border transition-colors flex items-start gap-2.5 ${
                    isCurrent
                      ? 'border-teal-600 bg-teal-50/40'
                      : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50'
                  }`}
                >
                  {m.completed ? (
                    <CheckCircle2
                      className="w-4 h-4 text-teal-700 mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <Circle
                      className="w-4 h-4 text-slate-400 mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900">
                      Step {idx + 1}: {m.title}
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      {m.hint}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
