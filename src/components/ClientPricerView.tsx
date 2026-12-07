import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Plus,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  AdminPricingConfig,
  ClientProfile,
  InsuranceRecord,
  Region,
  SavedQuote,
  Sex,
  SmokerStatus,
  TrainedModelResult,
} from '../types/insurance';
import { applyAdminPricingRules } from '../ml/adminPricing';

interface ClientPricerViewProps {
  activeModel: TrainedModelResult;
  adminConfig: AdminPricingConfig;
  savedQuotes: SavedQuote[];
  selectedClient?: {
    record: InsuranceRecord;
    key: number;
  } | null;
  onOpenAdminControls: () => void;
  onSaveQuote: (
    clientName: string,
    profile: ClientProfile,
    marginPercent: number,
    manualOverrideAnnual: number | null,
  ) => void;
  onDeleteQuote: (id: string) => void;
}

const DEFAULT_PROFILE: ClientProfile = {
  age: 38,
  sex: 'female',
  bmi: 27.4,
  children: 1,
  smoker: 'no',
  region: 'northeast',
};

function formatUsd(val: number): string {
  return `$${Math.abs(val).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatSignedUsd(val: number): string {
  return `${val >= 0 ? '+' : '-'}${formatUsd(val)}`;
}

export function ClientPricerView({
  activeModel,
  adminConfig,
  savedQuotes,
  selectedClient,
  onOpenAdminControls,
  onSaveQuote,
  onDeleteQuote,
}: ClientPricerViewProps) {
  const [clientName, setClientName] = useState(
    () => selectedClient?.record.name ?? 'Scenario C — Custom Client',
  );
  const [nameError, setNameError] = useState<string | null>(null);
  const [profile, setProfile] = useState<ClientProfile>(() =>
    selectedClient?.record
      ? {
          age: selectedClient.record.age,
          sex: selectedClient.record.sex,
          bmi: selectedClient.record.bmi,
          children: selectedClient.record.children,
          smoker: selectedClient.record.smoker,
          region: selectedClient.record.region,
        }
      : DEFAULT_PROFILE,
  );
  const [inspectedRecord, setInspectedRecord] =
    useState<InsuranceRecord | null>(() => selectedClient?.record ?? null);
  const [marginPercent, setMarginPercent] = useState(
    () => adminConfig.monthlyAdminLoadPercent,
  );
  const [overrideEnabled, setOverrideEnabled] = useState(false);
  const [overrideInput, setOverrideInput] = useState('');
  const [showBmiHelper, setShowBmiHelper] = useState(false);
  const [heightCm, setHeightCm] = useState(172);
  const [weightKg, setWeightKg] = useState(81);

  useEffect(() => {
    setMarginPercent(adminConfig.monthlyAdminLoadPercent);
  }, [adminConfig.monthlyAdminLoadPercent]);

  useEffect(() => {
    if (!selectedClient) return;
    const rec = selectedClient.record;
    setClientName(rec.name);
    setNameError(null);
    setProfile({
      age: rec.age,
      sex: rec.sex,
      bmi: rec.bmi,
      children: rec.children,
      smoker: rec.smoker,
      region: rec.region,
    });
    setInspectedRecord(rec);
    setOverrideEnabled(false);
    setOverrideInput('');
  }, [selectedClient]);

  const prediction = useMemo(
    () => activeModel.predict(profile),
    [activeModel, profile],
  );

  const parsedOverride = useMemo(() => {
    if (!overrideEnabled) return null;
    const n = Number(overrideInput);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }, [overrideEnabled, overrideInput]);

  const adjusted = useMemo(
    () =>
      applyAdminPricingRules(prediction, profile, adminConfig, {
        adminLoadOverridePercent: marginPercent,
        manualOverrideAnnual: parsedOverride,
      }),
    [prediction, profile, adminConfig, marginPercent, parsedOverride],
  );

  const maxAbsContribution = useMemo(
    () =>
      Math.max(
        1000,
        prediction.baseRate,
        ...prediction.contributions.map((c) => Math.abs(c.amount)),
      ),
    [prediction],
  );

  const handleToggleOverride = (checked: boolean) => {
    setOverrideEnabled(checked);
    if (checked && overrideInput.trim() === '') {
      setOverrideInput(adjusted.preOverrideAnnualCharge.toFixed(2));
    }
  };

  const handleApplyCalculatedBmi = () => {
    if (heightCm <= 0 || weightKg <= 0) return;
    const m = heightCm / 100;
    const calc = Number(
      Math.max(16, Math.min(52, weightKg / (m * m))).toFixed(1),
    );
    setProfile((prev) => ({ ...prev, bmi: calc }));
  };

  const handleSave = () => {
    const trimmed = clientName.trim();
    if (!trimmed) {
      setNameError('Enter a client label before saving this quote.');
      return;
    }
    setNameError(null);
    onSaveQuote(trimmed, profile, marginPercent, parsedOverride);
  };

  const handleExportCsv = () => {
    if (savedQuotes.length === 0) return;
    const header =
      'Client,Age,Sex,BMI,Children,Smoker,Region,Model,PricingMode,MLBaseEstimate,FinalAnnualCharge,ManualOverride,MarginPct,MonthlyPremium,RiskTier';
    const rows = savedQuotes.map((q) => {
      const monthly =
        q.prediction.monthlyPremium ||
        (q.prediction.predictedCharge * (1 + q.marginPercent / 100)) / 12;
      return [
        `"${q.clientName.replace(/"/g, '""')}"`,
        q.profile.age,
        q.profile.sex,
        q.profile.bmi.toFixed(1),
        q.profile.children,
        q.profile.smoker,
        q.profile.region,
        `"${q.modelName}"`,
        q.pricingMode ?? 'hybrid',
        (q.mlPredictedCharge ?? q.prediction.predictedCharge).toFixed(2),
        q.prediction.predictedCharge.toFixed(2),
        q.isManualOverride ? 'yes' : 'no',
        q.marginPercent,
        monthly.toFixed(2),
        q.prediction.riskTier,
      ].join(',');
    });
    const blob = new Blob([[header, ...rows].join('\n')], {
      type: 'text/csv',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'insurance_client_quotes.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const RiskIcon =
    adjusted.riskTier === 'High Risk'
      ? ShieldAlert
      : adjusted.riskTier === 'Elevated'
        ? AlertTriangle
        : CheckCircle2;

  const riskStyles =
    adjusted.riskTier === 'High Risk'
      ? 'bg-red-50 border-red-200 text-red-900'
      : adjusted.riskTier === 'Elevated'
        ? 'bg-amber-50 border-amber-200 text-amber-900'
        : 'bg-teal-50 border-teal-200 text-teal-900';

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Client Attribute Controls */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Client Risk Profile
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Adjust attributes to price coverage using {activeModel.name} and
              active Admin Controls.
            </p>
          </div>

          {/* Client Name */}
          <div>
            <label
              htmlFor="client-name-input"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Quote / Scenario Label
            </label>
            <input
              id="client-name-input"
              type="text"
              value={clientName}
              onChange={(e) => {
                setClientName(e.target.value);
                if (nameError) setNameError(null);
              }}
              placeholder="e.g. Applicant #402"
              className={`w-full px-3 py-2 text-xs bg-slate-50 border rounded-md text-slate-900 focus:outline-2 focus:outline-teal-700 ${
                nameError ? 'border-red-500' : 'border-slate-200'
              }`}
            />
            {nameError && (
              <p role="alert" className="mt-1 text-xs text-red-700">
                {nameError}
              </p>
            )}
          </div>

          {/* Age Slider */}
          <div>
            <div className="flex justify-between text-xs font-medium text-slate-700 mb-1">
              <label htmlFor="client-age-slider">Age</label>
              <span className="font-mono tabular-nums text-slate-900">
                {profile.age} years
              </span>
            </div>
            <input
              id="client-age-slider"
              type="range"
              min={Math.min(18, profile.age)}
              max={Math.max(64, profile.age)}
              step={1}
              value={profile.age}
              onChange={(e) =>
                setProfile((p) => ({ ...p, age: Number(e.target.value) }))
              }
              className="w-full accent-teal-700"
            />
          </div>

          {/* BMI Slider + Optional Calculator */}
          <div>
            <div className="flex justify-between items-center text-xs font-medium text-slate-700 mb-1">
              <label htmlFor="client-bmi-slider">Body Mass Index (BMI)</label>
              <span className="font-mono tabular-nums text-slate-900">
                {profile.bmi.toFixed(1)} kg/m²
                {profile.bmi >= adminConfig.obeseBmiThreshold
                  ? ` (≥ ${adminConfig.obeseBmiThreshold} Obese)`
                  : ''}
              </span>
            </div>
            <input
              id="client-bmi-slider"
              type="range"
              min={Math.min(16, Math.floor(profile.bmi))}
              max={Math.max(50, Math.ceil(profile.bmi))}
              step={0.1}
              value={profile.bmi}
              onChange={(e) =>
                setProfile((p) => ({ ...p, bmi: Number(e.target.value) }))
              }
              className="w-full accent-teal-700"
            />
            <button
              type="button"
              onClick={() => setShowBmiHelper((s) => !s)}
              className="mt-1.5 text-[11px] font-medium text-teal-800 hover:underline"
            >
              {showBmiHelper
                ? 'Hide height/weight calculator'
                : 'Calculate BMI from height & weight'}
            </button>

            {showBmiHelper && (
              <div className="mt-2 p-3 bg-slate-50 border border-slate-200 rounded-md grid grid-cols-3 gap-2 items-end">
                <div>
                  <label
                    htmlFor="bmi-height"
                    className="block text-[11px] text-slate-600 mb-1"
                  >
                    Height (cm)
                  </label>
                  <input
                    id="bmi-height"
                    type="number"
                    min={120}
                    max={230}
                    value={heightCm}
                    onChange={(e) => setHeightCm(Number(e.target.value))}
                    className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-200 rounded"
                  />
                </div>
                <div>
                  <label
                    htmlFor="bmi-weight"
                    className="block text-[11px] text-slate-600 mb-1"
                  >
                    Weight (kg)
                  </label>
                  <input
                    id="bmi-weight"
                    type="number"
                    min={35}
                    max={200}
                    value={weightKg}
                    onChange={(e) => setWeightKg(Number(e.target.value))}
                    className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-200 rounded"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleApplyCalculatedBmi}
                  className="px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded whitespace-nowrap"
                >
                  Apply BMI
                </button>
              </div>
            )}
          </div>

          {/* Smoker Toggle */}
          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">
              Tobacco / Smoking Status
            </span>
            <div
              className="grid grid-cols-2 gap-2"
              role="group"
              aria-label="Smoker status"
            >
              {(
                [
                  { id: 'no', label: 'Non-Smoker (No)' },
                  { id: 'yes', label: 'Active Smoker (Yes)' },
                ] as { id: SmokerStatus; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setProfile((p) => ({ ...p, smoker: opt.id }))
                  }
                  className={`py-2 px-3 text-xs font-semibold rounded-md border transition-colors ${
                    profile.smoker === opt.id
                      ? opt.id === 'yes'
                        ? 'bg-red-50 border-red-600 text-red-900'
                        : 'bg-teal-50 border-teal-700 text-teal-900'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Dependents */}
          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">
              Covered Dependents (children)
            </span>
            <div
              className="grid grid-cols-6 gap-1.5"
              role="group"
              aria-label="Number of covered children"
            >
              {[0, 1, 2, 3, 4, 5].map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setProfile((p) => ({ ...p, children: cnt }))}
                  className={`py-1.5 text-xs font-mono font-semibold rounded border transition-colors ${
                    profile.children === cnt
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {cnt}
                </button>
              ))}
            </div>
          </div>

          {/* Sex & Region */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="client-sex-select"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Sex
              </label>
              <select
                id="client-sex-select"
                value={profile.sex}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, sex: e.target.value as Sex }))
                }
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900"
              >
                <option value="female">Female</option>
                <option value="male">Male</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="client-region-select"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Region
              </label>
              <select
                id="client-region-select"
                value={profile.region}
                onChange={(e) =>
                  setProfile((p) => ({
                    ...p,
                    region: e.target.value as Region,
                  }))
                }
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900"
              >
                <option value="northeast">Northeast</option>
                <option value="northwest">Northwest</option>
                <option value="southeast">Southeast</option>
                <option value="southwest">Southwest</option>
              </select>
            </div>
          </div>

          {/* Admin / Risk Margin */}
          <div className="pt-3 border-t border-slate-100">
            <div className="flex justify-between text-xs font-medium text-slate-700 mb-1">
              <label htmlFor="margin-slider">
                Underwriting Margin &amp; Admin Load
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {marginPercent}%
              </span>
            </div>
            <input
              id="margin-slider"
              type="range"
              min={0}
              max={60}
              step={1}
              value={marginPercent}
              onChange={(e) => setMarginPercent(Number(e.target.value))}
              className="w-full accent-teal-700"
            />
          </div>

          {/* Direct Manual Final Price Override */}
          <div className="p-3.5 rounded-md bg-slate-50 border border-slate-200 space-y-2.5">
            <label className="flex items-center justify-between gap-2 text-xs font-medium text-slate-900 cursor-pointer">
              <span>Direct Manual Final Price Override</span>
              <input
                type="checkbox"
                checked={overrideEnabled}
                onChange={(e) => handleToggleOverride(e.target.checked)}
                className="h-4 w-4 accent-teal-700 rounded"
              />
            </label>
            {overrideEnabled ? (
              <div className="space-y-1.5">
                <label
                  htmlFor="manual-final-override-input"
                  className="block text-[11px] text-slate-600"
                >
                  Override Annual Quote Amount ($)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="manual-final-override-input"
                    type="number"
                    min={0}
                    step={100}
                    value={overrideInput}
                    onChange={(e) => setOverrideInput(e.target.value)}
                    className="flex-1 px-3 py-1.5 text-xs font-mono tabular-nums bg-white border border-teal-600 rounded text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setOverrideEnabled(false);
                      setOverrideInput('');
                    }}
                    className="px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded whitespace-nowrap"
                  >
                    Clear
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">
                Enable to set a custom final annual quote directly for this
                individual client.
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={handleSave}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Save Quote to Ledger</span>
          </button>
        </div>

        {/* Right: Actuarial Prediction, Admin Breakdown & Cost Waterfall */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6">
            {/* Active Governance Mode Strip */}
            <div className="pb-4 mb-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-slate-600">
                Active Pricing Mode:{' '}
                <span className="font-semibold text-slate-900">
                  {adjusted.mode === 'hybrid'
                    ? 'Model + Admin Rules (Hybrid)'
                    : 'Pure Manual / Admin Rate Table'}
                </span>
                {adjusted.isManualOverride && (
                  <span className="ml-2 font-semibold text-amber-800">
                    · Manual Price Override Active
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onOpenAdminControls}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded transition-colors whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
                <span>Edit Admin Rules</span>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-500">
                  {adjusted.isManualOverride
                    ? 'Final Overridden Annual Medical Charge'
                    : adjusted.mode === 'manual' ||
                        adjusted.adminAdjustments.length > 0
                      ? 'Admin-Adjusted Annual Medical Charge'
                      : 'Predicted Annual Medical Charge'}
                </div>
                <div
                  data-testid="predicted-annual-charge"
                  className="mt-1 text-3xl sm:text-4xl font-bold font-mono text-slate-900 tabular-nums"
                >
                  {formatUsd(adjusted.finalAnnualCharge)}
                </div>
                <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums space-y-0.5">
                  <div>
                    ML Base Estimate: {formatUsd(adjusted.mlPredictedCharge)}
                    {adjusted.totalAdminDelta !== 0 &&
                      ` · Admin Delta: ${formatSignedUsd(adjusted.totalAdminDelta)}`}
                  </div>
                  <div>
                    Estimated Range: {formatUsd(adjusted.lowerBound)} –{' '}
                    {formatUsd(adjusted.upperBound)}
                  </div>
                </div>
              </div>

              <div className="flex flex-col items-start sm:items-end gap-2 shrink-0">
                <div
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border rounded-md ${riskStyles}`}
                >
                  <RiskIcon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Risk Tier: {adjusted.riskTier}</span>
                </div>
                <div className="text-xs text-slate-600 tabular-nums sm:text-right">
                  Monthly Premium ({marginPercent}% load):{' '}
                  <span
                    data-testid="recommended-monthly-premium"
                    className="font-mono font-bold text-slate-900"
                  >
                    {formatUsd(adjusted.monthlyPremium)}/mo
                  </span>
                </div>
              </div>
            </div>

            {inspectedRecord && (
              <div
                data-testid="recorded-charge-comparison"
                className="mt-5 px-4 py-3 bg-slate-50 border border-slate-200 rounded-md flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="text-slate-700 tabular-nums">
                  Dataset Record{' '}
                  <span className="font-mono font-semibold text-slate-900">
                    #{inspectedRecord.id}
                  </span>{' '}
                  <span className="font-semibold text-slate-900">
                    {inspectedRecord.name}
                  </span>{' '}
                  · Recorded Annual Charges:{' '}
                  <span className="font-mono font-bold text-slate-900">
                    {formatUsd(inspectedRecord.charges)}
                  </span>
                </div>
                {inspectedRecord.age === profile.age &&
                inspectedRecord.sex === profile.sex &&
                Math.abs(inspectedRecord.bmi - profile.bmi) < 0.05 &&
                inspectedRecord.children === profile.children &&
                inspectedRecord.smoker === profile.smoker &&
                inspectedRecord.region === profile.region ? (
                  <div className="font-mono tabular-nums text-slate-700">
                    Quote vs. Recorded:{' '}
                    <span className="font-semibold text-slate-900">
                      {formatSignedUsd(
                        adjusted.finalAnnualCharge - inspectedRecord.charges,
                      )}
                    </span>
                  </div>
                ) : (
                  <div className="text-slate-500">
                    Profile adjusted from recorded attributes
                  </div>
                )}
              </div>
            )}

            {/* Admin Rules & Manual Adjustments Breakdown */}
            <div
              data-testid="admin-adjustments-breakdown"
              className="mt-6 pt-5 border-t border-slate-100"
            >
              <h3 className="text-sm font-semibold text-slate-900">
                Admin Controls &amp; Quote Adjustment Breakdown
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Line-item reconciliation from{' '}
                {adjusted.mode === 'hybrid'
                  ? 'the ML model base estimate'
                  : 'the Manual Base Rate Table'}{' '}
                to the final quoted premium.
              </p>

              <div className="mt-3 rounded-md border border-slate-200 divide-y divide-slate-100 text-xs">
                <div className="px-4 py-2.5 flex items-center justify-between gap-4 bg-slate-50">
                  <div>
                    <span className="font-medium text-slate-900">
                      {adjusted.startingLabel}
                    </span>
                    <span className="ml-2 text-slate-500">
                      {adjusted.mode === 'hybrid'
                        ? activeModel.name
                        : `ML reference: ${formatUsd(adjusted.mlPredictedCharge)}`}
                    </span>
                  </div>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatUsd(adjusted.startingRate)}
                  </span>
                </div>

                {adjusted.adminAdjustments.length === 0 ? (
                  <div className="px-4 py-2.5 text-slate-500 flex items-center justify-between">
                    <span>No active admin surcharges or multipliers applied</span>
                    <span className="font-mono tabular-nums">$0.00</span>
                  </div>
                ) : (
                  adjusted.adminAdjustments.map((step) => (
                    <div
                      key={step.key}
                      className="px-4 py-2.5 flex items-center justify-between gap-4"
                    >
                      <div>
                        <span className="font-medium text-slate-800">
                          {step.label}
                        </span>
                        <span className="ml-2 text-[11px] text-slate-500">
                          ({step.detail})
                        </span>
                      </div>
                      <span
                        className={`font-mono font-medium tabular-nums ${
                          step.amount >= 0 ? 'text-red-700' : 'text-teal-800'
                        }`}
                      >
                        {formatSignedUsd(step.amount)}
                      </span>
                    </div>
                  ))
                )}

                {adjusted.isManualOverride && (
                  <div className="px-4 py-2.5 flex items-center justify-between gap-4 bg-amber-50/70">
                    <div>
                      <span className="font-semibold text-amber-900">
                        Direct Manual Final Price Override
                      </span>
                      <span className="ml-2 text-[11px] text-amber-800">
                        (Overrides calculated{' '}
                        {formatUsd(adjusted.preOverrideAnnualCharge)})
                      </span>
                    </div>
                    <span className="font-mono font-semibold text-amber-900 tabular-nums">
                      {formatSignedUsd(
                        adjusted.finalAnnualCharge -
                          adjusted.preOverrideAnnualCharge,
                      )}
                    </span>
                  </div>
                )}

                <div className="px-4 py-2.5 flex items-center justify-between gap-4 bg-slate-50 font-semibold text-slate-900">
                  <span>Final Annual Charge</span>
                  <span className="font-mono tabular-nums">
                    {formatUsd(adjusted.finalAnnualCharge)}
                  </span>
                </div>
              </div>
            </div>

            {/* ML Feature Attribution Waterfall */}
            <div className="mt-6 pt-5 border-t border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">
                Dollar-Level Feature Attribution Waterfall
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {adjusted.mode === 'hybrid'
                  ? 'Shows how each client attribute shifts the ML base estimate before Admin Controls are applied.'
                  : 'Reference ML regression attribution (bypassed while Pure Manual / Admin Rate Table mode is active).'}
              </p>

              <div className="mt-4 space-y-2.5">
                <div className="grid grid-cols-12 items-center gap-3 text-xs py-1">
                  <div className="col-span-5 font-medium text-slate-700">
                    Model Baseline / Intercept
                  </div>
                  <div className="col-span-4">
                    <div className="h-2.5 bg-slate-100 rounded-sm overflow-hidden">
                      <div
                        className="h-full bg-slate-400 rounded-sm"
                        style={{
                          width: `${Math.min(
                            100,
                            (Math.abs(prediction.baseRate) /
                              maxAbsContribution) *
                              100,
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                  <div className="col-span-3 text-right font-mono tabular-nums text-slate-800">
                    {formatUsd(prediction.baseRate)}
                  </div>
                </div>

                {prediction.contributions.map((step) => {
                  const isIncrease = step.amount >= 0;
                  const widthPct = Math.max(
                    2,
                    (Math.abs(step.amount) / maxAbsContribution) * 100,
                  );
                  return (
                    <div
                      key={step.featureKey}
                      className="grid grid-cols-12 items-center gap-3 text-xs py-1"
                    >
                      <div className="col-span-5 text-slate-700">
                        {step.label}
                      </div>
                      <div className="col-span-4">
                        <div className="h-2.5 bg-slate-100 rounded-sm overflow-hidden">
                          <div
                            className={`h-full rounded-sm ${
                              isIncrease ? 'bg-red-600' : 'bg-teal-700'
                            }`}
                            style={{ width: `${Math.min(100, widthPct)}%` }}
                          />
                        </div>
                      </div>
                      <div
                        className={`col-span-3 text-right font-mono tabular-nums font-medium ${
                          isIncrease ? 'text-red-700' : 'text-teal-800'
                        }`}
                      >
                        {formatSignedUsd(step.amount)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Saved Quotes Comparison Ledger */}
          <div className="bg-white border border-slate-200 rounded-lg">
            <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Saved Client Quotes Ledger ({savedQuotes.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Compare actuarial scenarios side-by-side or reload a profile.
                </p>
              </div>
              <button
                type="button"
                disabled={savedQuotes.length === 0}
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2.5 px-4 font-medium">Scenario</th>
                    <th className="py-2.5 px-3 font-medium">Attributes</th>
                    <th className="py-2.5 px-3 font-medium">Risk Tier</th>
                    <th className="py-2.5 px-3 text-right font-medium">
                      Annual Charge
                    </th>
                    <th className="py-2.5 px-3 text-right font-medium">
                      Monthly Premium
                    </th>
                    <th className="py-2.5 px-4 text-right font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {savedQuotes.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-8 text-center text-slate-500"
                      >
                        No saved quotes yet. Configure a client profile and
                        click Save Quote to Ledger.
                      </td>
                    </tr>
                  ) : (
                    savedQuotes.map((q) => {
                      const monthly =
                        q.prediction.monthlyPremium ||
                        (q.prediction.predictedCharge *
                          (1 + q.marginPercent / 100)) /
                          12;
                      return (
                        <tr key={q.id} className="h-12 hover:bg-slate-50">
                          <td className="px-4 font-medium text-slate-900">
                            <div>{q.clientName}</div>
                            <div className="text-[11px] text-slate-500">
                              {q.createdAt}
                              {q.isManualOverride
                                ? ' · Manual Override'
                                : q.pricingMode === 'manual'
                                  ? ' · Pure Manual'
                                  : ''}
                            </div>
                          </td>
                          <td className="px-3 text-slate-600 font-mono tabular-nums">
                            {q.profile.age}y · BMI {q.profile.bmi.toFixed(1)} ·{' '}
                            {q.profile.smoker === 'yes'
                              ? 'Smoker'
                              : 'Non-smoker'}
                          </td>
                          <td className="px-3">
                            <span
                              className={`font-semibold ${
                                q.prediction.riskTier === 'High Risk'
                                  ? 'text-red-700'
                                  : q.prediction.riskTier === 'Elevated'
                                    ? 'text-amber-700'
                                    : 'text-teal-800'
                              }`}
                            >
                              {q.prediction.riskTier}
                            </span>
                          </td>
                          <td className="px-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                            {formatUsd(q.prediction.predictedCharge)}
                          </td>
                          <td className="px-3 text-right font-mono text-slate-700 tabular-nums">
                            {formatUsd(monthly)}/mo
                          </td>
                          <td className="px-4 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setProfile(q.profile);
                                  setClientName(q.clientName);
                                  setMarginPercent(q.marginPercent);
                                  setInspectedRecord(null);
                                  if (
                                    q.isManualOverride &&
                                    typeof q.manualOverrideAnnual === 'number'
                                  ) {
                                    setOverrideEnabled(true);
                                    setOverrideInput(
                                      q.manualOverrideAnnual.toFixed(2),
                                    );
                                  } else {
                                    setOverrideEnabled(false);
                                    setOverrideInput('');
                                  }
                                }}
                                className="px-2 py-1 text-[11px] font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-100"
                              >
                                Load
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${q.clientName}`}
                                onClick={() => onDeleteQuote(q.id)}
                                className="p-1 text-slate-400 hover:text-red-700 rounded"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
