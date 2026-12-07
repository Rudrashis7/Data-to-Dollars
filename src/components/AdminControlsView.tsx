import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, RotateCcw, Save, SlidersHorizontal } from 'lucide-react';
import {
  AdminPricingConfig,
  ClientProfile,
  Region,
  TrainedModelResult,
} from '../types/insurance';
import {
  applyAdminPricingRules,
  cloneAdminPricingConfig,
  DEFAULT_ADMIN_PRICING_CONFIG,
} from '../ml/adminPricing';

interface AdminControlsViewProps {
  savedConfig: AdminPricingConfig;
  activeModel: TrainedModelResult;
  onSaveConfig: (next: AdminPricingConfig) => void;
  onResetDefaults: () => void;
  onProceedToPricer: () => void;
}

const REGION_ITEMS: { key: Region; label: string }[] = [
  { key: 'northeast', label: 'Northeast' },
  { key: 'northwest', label: 'Northwest' },
  { key: 'southeast', label: 'Southeast' },
  { key: 'southwest', label: 'Southwest' },
];

const BENCHMARK_PROFILES: {
  id: string;
  title: string;
  subtitle: string;
  profile: ClientProfile;
}[] = [
  {
    id: 'bench-standard',
    title: 'Healthy Non-Smoker (32y)',
    subtitle: 'BMI 23.8 · 1 child · Northeast',
    profile: {
      age: 32,
      sex: 'female',
      bmi: 23.8,
      children: 1,
      smoker: 'no',
      region: 'northeast',
    },
  },
  {
    id: 'bench-high',
    title: 'High-BMI Smoker (46y)',
    subtitle: 'BMI 34.2 · 2 children · Southeast',
    profile: {
      age: 46,
      sex: 'male',
      bmi: 34.2,
      children: 2,
      smoker: 'yes',
      region: 'southeast',
    },
  },
  {
    id: 'bench-senior',
    title: 'Senior Non-Smoker (62y)',
    subtitle: 'BMI 30.8 · 0 children · Southwest',
    profile: {
      age: 62,
      sex: 'female',
      bmi: 30.8,
      children: 0,
      smoker: 'no',
      region: 'southwest',
    },
  },
];

function formatUsd(val: number): string {
  return `$${Math.abs(val).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatSignedUsd(val: number): string {
  return `${val >= 0 ? '+' : '-'}${formatUsd(val)}`;
}

function toFiniteOrZero(raw: string): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

export function AdminControlsView({
  savedConfig,
  activeModel,
  onSaveConfig,
  onResetDefaults,
  onProceedToPricer,
}: AdminControlsViewProps) {
  const [draft, setDraft] = useState<AdminPricingConfig>(() =>
    cloneAdminPricingConfig(savedConfig),
  );
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    setDraft(cloneAdminPricingConfig(savedConfig));
  }, [savedConfig]);

  const hasUnsavedChanges = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(savedConfig),
    [draft, savedConfig],
  );

  const thresholdError =
    draft.highRiskThreshold <= draft.elevatedRiskThreshold
      ? 'High Risk threshold must be greater than the Elevated Risk threshold.'
      : null;

  const benchmarkPreviews = useMemo(
    () =>
      BENCHMARK_PROFILES.map((item) => {
        const mlPred = activeModel.predict(item.profile);
        const adjusted = applyAdminPricingRules(mlPred, item.profile, draft);
        return {
          ...item,
          adjusted,
        };
      }),
    [activeModel, draft],
  );

  const handleSave = () => {
    if (thresholdError) return;
    onSaveConfig(cloneAdminPricingConfig(draft));
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 2200);
  };

  const handleReset = () => {
    const fresh = cloneAdminPricingConfig(DEFAULT_ADMIN_PRICING_CONFIG);
    setDraft(fresh);
    onResetDefaults();
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 2200);
  };

  const updateAgeBracket = (
    id: string,
    field: 'multiplier' | 'surcharge',
    value: number,
  ) => {
    setDraft((prev) => ({
      ...prev,
      ageBrackets: prev.ageBrackets.map((b) =>
        b.id === id ? { ...b, [field]: value } : b,
      ),
    }));
  };

  const updateRegionMultiplier = (region: Region, value: number) => {
    setDraft((prev) => ({
      ...prev,
      regionMultipliers: {
        ...prev.regionMultipliers,
        [region]: value,
      },
    }));
  };

  return (
    <div className="space-y-6">
      {/* Governance Header & Save Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-md bg-teal-50 text-teal-800 border border-teal-200 shrink-0 mt-0.5">
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Admin Pricing &amp; Underwriting Governance
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Override or supplement ML predictions with explicit actuarial base
              rates, risk surcharges, regional multipliers, and risk tier
              cutoffs. Saved rules apply automatically in Client Pricer.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {justSaved && !hasUnsavedChanges && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-800 mr-1">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Rules saved</span>
            </span>
          )}
          {hasUnsavedChanges && (
            <span className="text-xs font-medium text-amber-800 mr-1">
              Unsaved edits
            </span>
          )}
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset to Defaults</span>
          </button>
          <button
            type="button"
            disabled={Boolean(thresholdError)}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Save Pricing Rules</span>
          </button>
          <button
            type="button"
            onClick={onProceedToPricer}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
          >
            Open Client Pricer
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Rule Configuration Forms */}
        <div className="lg:col-span-8 space-y-6">
          {/* 1. Pricing Mode & Global Rate Controls */}
          <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                1. Pricing Mode &amp; Base Rate Controls
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Choose whether underwriting starts from the active regression
                model or from a pure manual rate table.
              </p>
            </div>

            <div
              className="grid grid-cols-1 sm:grid-cols-2 gap-3"
              role="radiogroup"
              aria-label="Pricing calculation mode"
            >
              <button
                type="button"
                role="radio"
                aria-checked={draft.mode === 'hybrid'}
                onClick={() => setDraft((p) => ({ ...p, mode: 'hybrid' }))}
                className={`text-left p-4 rounded-lg border transition-colors ${
                  draft.mode === 'hybrid'
                    ? 'border-teal-700 bg-teal-50/50'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900">
                  Model + Admin Rules (Hybrid)
                </div>
                <div className="text-xs text-slate-600 mt-1">
                  Starts with the {activeModel.name} estimate, then layers your
                  custom surcharges, multipliers, and markups on top.
                </div>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={draft.mode === 'manual'}
                onClick={() => setDraft((p) => ({ ...p, mode: 'manual' }))}
                className={`text-left p-4 rounded-lg border transition-colors ${
                  draft.mode === 'manual'
                    ? 'border-teal-700 bg-teal-50/50'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900">
                  Pure Manual / Admin Rate Table
                </div>
                <div className="text-xs text-slate-600 mt-1">
                  Bypasses ML model output and prices strictly from your Manual
                  Base Rate and structured underwriting rules below.
                </div>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-100">
              <div>
                <label
                  htmlFor="admin-manual-base-rate"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Manual Table Base Rate ($)
                </label>
                <input
                  id="admin-manual-base-rate"
                  type="number"
                  min={0}
                  step={100}
                  value={draft.manualBaseRate}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      manualBaseRate: Math.max(0, toFiniteOrZero(e.target.value)),
                    }))
                  }
                  className={`w-full px-3 py-2 text-xs font-mono tabular-nums border rounded-md ${
                    draft.mode === 'manual'
                      ? 'bg-teal-50/40 border-teal-600 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                />
                <span className="block text-[11px] text-slate-500 mt-1">
                  {draft.mode === 'manual'
                    ? 'Active starting rate'
                    : 'Used in Pure Manual mode'}
                </span>
              </div>

              <div>
                <label
                  htmlFor="admin-flat-fee"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Base Flat Fee / Credit ($)
                </label>
                <input
                  id="admin-flat-fee"
                  type="number"
                  step={50}
                  value={draft.baseFlatAdjustment}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      baseFlatAdjustment: toFiniteOrZero(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md text-slate-900"
                />
                <span className="block text-[11px] text-slate-500 mt-1">
                  + surcharge or − discount
                </span>
              </div>

              <div>
                <label
                  htmlFor="admin-global-pct"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Global Markup / Discount (%)
                </label>
                <input
                  id="admin-global-pct"
                  type="number"
                  min={-90}
                  max={300}
                  step={1}
                  value={draft.globalAdjustmentPercent}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      globalAdjustmentPercent: Math.max(
                        -90,
                        Math.min(300, toFiniteOrZero(e.target.value)),
                      ),
                    }))
                  }
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md text-slate-900"
                />
                <span className="block text-[11px] text-slate-500 mt-1">
                  Applied to adjusted annual rate
                </span>
              </div>

              <div>
                <label
                  htmlFor="admin-monthly-load"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Monthly Admin Load (%)
                </label>
                <input
                  id="admin-monthly-load"
                  type="number"
                  min={0}
                  max={60}
                  step={1}
                  value={draft.monthlyAdminLoadPercent}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      monthlyAdminLoadPercent: Math.max(
                        0,
                        Math.min(60, toFiniteOrZero(e.target.value)),
                      ),
                    }))
                  }
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md text-slate-900"
                />
                <span className="block text-[11px] text-slate-500 mt-1">
                  Default Client Pricer load
                </span>
              </div>
            </div>
          </section>

          {/* 2. Health, Lifestyle & Dependent Surcharges */}
          <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                2. Risk-Factor Surcharges &amp; Dependent Fees
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Configure explicit tobacco, obesity (BMI 30+), and dependent
                underwriting adjustments.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Smoker Surcharge */}
              <div className="p-4 rounded-md bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="admin-smoker-value"
                    className="text-xs font-semibold text-slate-900"
                  >
                    Smoker Surcharge
                  </label>
                  <div
                    className="inline-flex rounded border border-slate-200 bg-white overflow-hidden"
                    role="group"
                    aria-label="Smoker surcharge unit"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((p) => ({ ...p, smokerSurchargeType: 'flat' }))
                      }
                      className={`px-2 py-0.5 text-[11px] font-semibold ${
                        draft.smokerSurchargeType === 'flat'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      $
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((p) => ({
                          ...p,
                          smokerSurchargeType: 'percent',
                        }))
                      }
                      className={`px-2 py-0.5 text-[11px] font-semibold ${
                        draft.smokerSurchargeType === 'percent'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      %
                    </button>
                  </div>
                </div>
                <input
                  id="admin-smoker-value"
                  type="number"
                  step={draft.smokerSurchargeType === 'flat' ? 250 : 5}
                  value={draft.smokerSurchargeValue}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      smokerSurchargeValue: toFiniteOrZero(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md text-slate-900"
                />
                <p className="text-[11px] text-slate-500">
                  {draft.smokerSurchargeType === 'flat'
                    ? 'Flat dollar surcharge for active smokers.'
                    : 'Percentage uplift applied for active smokers.'}
                </p>
              </div>

              {/* Obese BMI (30+) Surcharge */}
              <div className="p-4 rounded-md bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="admin-obese-surcharge"
                    className="text-xs font-semibold text-slate-900"
                  >
                    Obese BMI (30+) Surcharge ($)
                  </label>
                </div>
                <input
                  id="admin-obese-surcharge"
                  type="number"
                  step={100}
                  value={draft.obeseSurcharge}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      obeseSurcharge: toFiniteOrZero(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md text-slate-900"
                />
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                  <label htmlFor="admin-obese-threshold">BMI Cutoff:</label>
                  <input
                    id="admin-obese-threshold"
                    type="number"
                    min={20}
                    max={45}
                    step={0.5}
                    value={draft.obeseBmiThreshold}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        obeseBmiThreshold: Math.max(
                          20,
                          toFiniteOrZero(e.target.value),
                        ),
                      }))
                    }
                    className="w-20 px-2 py-0.5 text-right font-mono tabular-nums bg-white border border-slate-200 rounded"
                  />
                </div>
              </div>

              {/* Per-Dependent Fee */}
              <div className="p-4 rounded-md bg-slate-50 border border-slate-200 space-y-3">
                <label
                  htmlFor="admin-dependent-fee"
                  className="block text-xs font-semibold text-slate-900"
                >
                  Per-Dependent / Child Fee ($)
                </label>
                <input
                  id="admin-dependent-fee"
                  type="number"
                  step={50}
                  value={draft.perDependentFee}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      perDependentFee: toFiniteOrZero(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md text-slate-900"
                />
                <p className="text-[11px] text-slate-500">
                  Multiplied by covered children count (0–5).
                </p>
              </div>
            </div>
          </section>

          {/* 3. Age Bracket Multipliers & Surcharges */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="p-5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                3. Age Bracket Multipliers &amp; Surcharges
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Adjust rate multipliers (1.00 = neutral) and flat bracket
                surcharges across policyholder age bands.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2.5 px-5 font-medium">Age Bracket</th>
                    <th className="py-2.5 px-4 font-medium">Age Range</th>
                    <th className="py-2.5 px-4 font-medium">
                      Rate Multiplier (×)
                    </th>
                    <th className="py-2.5 px-5 font-medium">
                      Flat Surcharge ($)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {draft.ageBrackets.map((b) => (
                    <tr key={b.id} className="h-12">
                      <td className="px-5 font-medium text-slate-900">
                        {b.label}
                      </td>
                      <td className="px-4 font-mono tabular-nums text-slate-600">
                        {b.maxAge === null ? `${b.minAge}+` : `${b.minAge}–${b.maxAge}`}
                      </td>
                      <td className="px-4">
                        <input
                          aria-label={`${b.label} rate multiplier`}
                          type="number"
                          min={0.2}
                          max={5}
                          step={0.05}
                          value={b.multiplier}
                          onChange={(e) =>
                            updateAgeBracket(
                              b.id,
                              'multiplier',
                              Math.max(0.1, toFiniteOrZero(e.target.value)),
                            )
                          }
                          className="w-28 px-2.5 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded text-slate-900"
                        />
                      </td>
                      <td className="px-5">
                        <input
                          aria-label={`${b.label} flat surcharge`}
                          type="number"
                          step={100}
                          value={b.surcharge}
                          onChange={(e) =>
                            updateAgeBracket(
                              b.id,
                              'surcharge',
                              toFiniteOrZero(e.target.value),
                            )
                          }
                          className="w-32 px-2.5 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded text-slate-900"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 4. Regional Rate Multipliers & Risk Tier Cutoffs */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  4. Regional Rate Multipliers
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Scale quotes by geographic rating territory (1.00 = neutral).
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {REGION_ITEMS.map((item) => (
                  <div key={item.key}>
                    <label
                      htmlFor={`region-mult-${item.key}`}
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      {item.label} (×)
                    </label>
                    <input
                      id={`region-mult-${item.key}`}
                      type="number"
                      min={0.2}
                      max={3}
                      step={0.05}
                      value={draft.regionMultipliers[item.key]}
                      onChange={(e) =>
                        updateRegionMultiplier(
                          item.key,
                          Math.max(0.1, toFiniteOrZero(e.target.value)),
                        )
                      }
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md text-slate-900"
                    />
                  </div>
                ))}
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  5. Risk Tier Threshold Cutoffs ($)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Set annual charge boundaries for Standard, Elevated, and High
                  Risk classification.
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="admin-elevated-threshold"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Elevated Risk Cutoff ($)
                  </label>
                  <input
                    id="admin-elevated-threshold"
                    type="number"
                    min={0}
                    step={500}
                    value={draft.elevatedRiskThreshold}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        elevatedRiskThreshold: Math.max(
                          0,
                          toFiniteOrZero(e.target.value),
                        ),
                      }))
                    }
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md text-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-high-threshold"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    High Risk Cutoff ($)
                  </label>
                  <input
                    id="admin-high-threshold"
                    type="number"
                    min={100}
                    step={500}
                    value={draft.highRiskThreshold}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        highRiskThreshold: Math.max(
                          100,
                          toFiniteOrZero(e.target.value),
                        ),
                      }))
                    }
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-md text-slate-900"
                  />
                </div>

                {thresholdError && (
                  <p role="alert" className="text-xs font-medium text-red-700">
                    {thresholdError}
                  </p>
                )}
              </div>
            </section>
          </div>
        </div>

        {/* Right: Live Underwriting Rate Card Preview */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Live Rule Impact Preview
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Active mode:{' '}
                <span className="font-semibold text-slate-800">
                  {draft.mode === 'hybrid'
                    ? 'Model + Admin Rules (Hybrid)'
                    : 'Pure Manual / Admin Rate Table'}
                </span>
              </p>
            </div>

            <div className="space-y-3">
              {benchmarkPreviews.map(({ id, title, subtitle, adjusted }) => {
                const tierColor =
                  adjusted.riskTier === 'High Risk'
                    ? 'text-red-700'
                    : adjusted.riskTier === 'Elevated'
                      ? 'text-amber-700'
                      : 'text-teal-800';
                return (
                  <div
                    key={id}
                    className="p-3.5 rounded-md bg-slate-50 border border-slate-200 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">
                          {title}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {subtitle}
                        </div>
                      </div>
                      <span className={`text-[11px] font-semibold ${tierColor}`}>
                        {adjusted.riskTier}
                      </span>
                    </div>

                    <div className="pt-2 border-t border-slate-200 grid grid-cols-2 gap-2 text-xs tabular-nums">
                      <div>
                        <div className="text-[11px] text-slate-500">
                          ML Base Estimate
                        </div>
                        <div className="font-mono text-slate-700">
                          {formatUsd(adjusted.mlPredictedCharge)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] text-slate-500">
                          Admin-Adjusted Annual
                        </div>
                        <div className="font-mono font-bold text-slate-900">
                          {formatUsd(adjusted.finalAnnualCharge)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-600 tabular-nums">
                      <span>
                        Admin delta:{' '}
                        <span className="font-mono">
                          {formatSignedUsd(adjusted.totalAdminDelta)}
                        </span>
                      </span>
                      <span className="font-mono font-semibold text-slate-800">
                        {formatUsd(adjusted.monthlyPremium)}/mo
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
