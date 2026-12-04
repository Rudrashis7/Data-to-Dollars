import { ChangeEvent, FormEvent, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  RotateCcw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import {
  ClientProfile,
  CorrelationCell,
  DatasetStats,
  InsuranceRecord,
  ManualRecordInput,
  OutlierReport,
  Region,
  Sex,
  SmokerStatus,
} from '../types/insurance';
import { computeCorrelationMatrix, computeDatasetStats } from '../ml/dataset';

interface ExplorationViewProps {
  records: InsuranceRecord[];
  isCustomDataset: boolean;
  uploadError: string | null;
  outlierReport: OutlierReport | null;
  activeModelName: string;
  onEstimateCharges: (profile: ClientProfile) => number;
  onAddClientRecord: (input: ManualRecordInput) => {
    record: InsuranceRecord;
    wasEstimated: boolean;
  };
  onInspectClient: (record: InsuranceRecord) => void;
  onDismissOutliers: () => void;
  onUploadCsv: (csvText: string) => void;
  onResetDataset: () => void;
  onExploreInteraction: () => void;
  onProceedToFeatures: () => void;
}

type ScatterXKey = 'age' | 'bmi' | 'children';

function formatUsd(val: number): string {
  return `$${val.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

function correlationBg(val: number): string {
  if (val >= 0.7) return 'bg-teal-700 text-white';
  if (val >= 0.35) return 'bg-teal-100 text-teal-950';
  if (val >= 0.1) return 'bg-teal-50 text-teal-900';
  if (val <= -0.35) return 'bg-amber-100 text-amber-950';
  return 'bg-slate-50 text-slate-700';
}

export function ExplorationView({
  records,
  isCustomDataset,
  uploadError,
  outlierReport,
  activeModelName,
  onEstimateCharges,
  onAddClientRecord,
  onInspectClient,
  onDismissOutliers,
  onUploadCsv,
  onResetDataset,
  onExploreInteraction,
  onProceedToFeatures,
}: ExplorationViewProps) {
  const [scatterX, setScatterX] = useState<ScatterXKey>('bmi');
  const [smokerFilter, setSmokerFilter] = useState<'all' | 'yes' | 'no'>('all');
  const [regionFilter, setRegionFilter] = useState<'all' | Region>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [hoveredRecord, setHoveredRecord] = useState<InsuranceRecord | null>(
    null,
  );
  const [addedRecordIds, setAddedRecordIds] = useState<number[]>([]);
  const [isAddFormOpen, setIsAddFormOpen] = useState(false);
  const [lastAddedBanner, setLastAddedBanner] = useState<{
    id: number;
    name: string;
    charges: number;
    wasEstimated: boolean;
  } | null>(null);

  // Manual record form state
  const [formName, setFormName] = useState('');
  const [formAge, setFormAge] = useState('35');
  const [formSex, setFormSex] = useState<Sex>('female');
  const [formBmi, setFormBmi] = useState('26.5');
  const [formChildren, setFormChildren] = useState('0');
  const [formSmoker, setFormSmoker] = useState<SmokerStatus>('no');
  const [formRegion, setFormRegion] = useState<Region>('northeast');
  const [formCharges, setFormCharges] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (smokerFilter !== 'all' && r.smoker !== smokerFilter) return false;
      if (regionFilter !== 'all' && r.region !== regionFilter) return false;
      if (q.length > 0) {
        const hay = `${r.id} ${r.name} ${r.age} ${r.sex} ${r.bmi} ${r.region} ${r.smoker} ${r.charges}`;
        if (!hay.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [records, smokerFilter, regionFilter, searchQuery]);

  const stats: DatasetStats = useMemo(
    () => computeDatasetStats(filteredRecords),
    [filteredRecords],
  );

  const correlation = useMemo(
    () => computeCorrelationMatrix(records),
    [records],
  );

  const pageSize = 12;
  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filteredRecords.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  // Sample up to 420 points deterministically for fast, crisp SVG rendering,
  // while always retaining any manually added records.
  const addedIdSet = useMemo(() => new Set(addedRecordIds), [addedRecordIds]);

  const scatterSample = useMemo(() => {
    const step = Math.max(1, Math.floor(filteredRecords.length / 420));
    return filteredRecords.filter(
      (rec, idx) => idx % step === 0 || addedIdSet.has(rec.id),
    );
  }, [filteredRecords, addedIdSet]);

  const liveEstimatedCharge = useMemo(() => {
    const age = Number(formAge);
    const bmi = Number(formBmi);
    const children = Number(formChildren);
    if (
      !Number.isFinite(age) ||
      !Number.isFinite(bmi) ||
      !Number.isFinite(children)
    ) {
      return null;
    }
    return onEstimateCharges({
      age: Math.min(100, Math.max(18, Math.round(age))),
      sex: formSex,
      bmi: Math.min(80, Math.max(10, bmi)),
      children: Math.max(0, Math.round(children)),
      smoker: formSmoker,
      region: formRegion,
    });
  }, [
    formAge,
    formSex,
    formBmi,
    formChildren,
    formSmoker,
    formRegion,
    onEstimateCharges,
  ]);

  const handleAddRecordSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = formName.trim();
    if (trimmedName.length === 0) {
      setFormError('Please enter a client name.');
      return;
    }

    const age = Number(formAge);
    if (!Number.isFinite(age) || age < 18 || age > 100) {
      setFormError('Age must be between 18 and 100.');
      return;
    }

    const bmi = Number(formBmi);
    if (!Number.isFinite(bmi) || bmi < 10 || bmi > 80) {
      setFormError('BMI must be between 10 and 80.');
      return;
    }

    const children = Number(formChildren);
    if (!Number.isFinite(children) || children < 0 || children > 15) {
      setFormError('Children must be between 0 and 15.');
      return;
    }

    const trimmedCharges = formCharges.trim();
    let explicitCharges: number | null = null;
    if (trimmedCharges.length > 0) {
      const parsed = Number(trimmedCharges);
      if (!Number.isFinite(parsed) || parsed < 0) {
        setFormError('Annual Charges must be a valid non-negative dollar amount.');
        return;
      }
      explicitCharges = parsed;
    }

    setFormError(null);
    const { record, wasEstimated } = onAddClientRecord({
      name: trimmedName,
      age,
      sex: formSex,
      bmi,
      children,
      smoker: formSmoker,
      region: formRegion,
      charges: explicitCharges,
    });

    setAddedRecordIds((prev) => [...prev, record.id]);
    setLastAddedBanner({
      id: record.id,
      name: record.name,
      charges: record.charges,
      wasEstimated,
    });
    setFormName('');
    setFormCharges('');
    setIsAddFormOpen(false);

    if (
      searchQuery.trim() === '' &&
      (smokerFilter === 'all' || smokerFilter === record.smoker) &&
      (regionFilter === 'all' || regionFilter === record.region)
    ) {
      setPage(Math.max(1, Math.ceil((filteredRecords.length + 1) / pageSize)));
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUploadCsv(reader.result);
        setAddedRecordIds([]);
        setLastAddedBanner(null);
        setPage(1);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // SVG Scatter geometry
  const width = 640;
  const height = 340;
  const pad = { top: 20, right: 24, bottom: 44, left: 68 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const xValues = scatterSample.map((r) => r[scatterX]);
  const xMin =
    scatterX === 'children'
      ? -0.3
      : Math.floor(Math.min(...(xValues.length ? xValues : [18])) - 2);
  const xMax =
    scatterX === 'children'
      ? 5.3
      : Math.ceil(Math.max(...(xValues.length ? xValues : [65])) + 2);
  const yMax = Math.max(
    45000,
    Math.ceil(Math.max(...scatterSample.map((r) => r.charges), 45000) / 5000) *
      5000,
  );

  const toSvgX = (val: number) =>
    pad.left + ((val - xMin) / Math.max(1e-6, xMax - xMin)) * plotW;
  const toSvgY = (val: number) =>
    pad.top + plotH - (val / Math.max(1, yMax)) * plotH;

  const smokerRatio =
    stats.nonSmokerMeanCharge > 0
      ? (stats.smokerMeanCharge / stats.nonSmokerMeanCharge).toFixed(1)
      : '0.0';

  return (
    <div className="space-y-8">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">
            Filtered Policy Count
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {stats.count.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Mean age {stats.meanAge.toFixed(1)} yrs · Mean BMI{' '}
            {stats.meanBmi.toFixed(1)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">
            Mean Annual Charge
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatUsd(stats.meanCharge)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Median {formatUsd(stats.medianCharge)} · SD {formatUsd(stats.stdCharge)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">
            Smoker Cohort Mean
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-red-700 font-mono tabular-nums">
            {stats.smokerMeanCharge > 0
              ? formatUsd(stats.smokerMeanCharge)
              : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {(stats.smokerRate * 100).toFixed(1)}% prevalence · {smokerRatio}x
            non-smoker
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">
            Non-Smoker Cohort Mean
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-teal-800 font-mono tabular-nums">
            {stats.nonSmokerMeanCharge > 0
              ? formatUsd(stats.nonSmokerMeanCharge)
              : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Obesity rate (BMI ≥ 30): {(stats.obeseRate * 100).toFixed(1)}%
          </div>
        </div>
      </div>

      {/* Main EDA Visualizations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Scatter Plot */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Charge Distribution by Attribute
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Observe the sharp bimodal split for smokers above BMI 30.
              </p>
            </div>
            <div
              className="flex items-center gap-1 p-1 bg-slate-100 rounded-md"
              role="group"
              aria-label="Scatter plot x-axis feature"
            >
              {(
                [
                  { key: 'bmi', label: 'BMI' },
                  { key: 'age', label: 'Age' },
                  { key: 'children', label: 'Children' },
                ] as { key: ScatterXKey; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setScatterX(opt.key);
                    onExploreInteraction();
                  }}
                  className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    scatterX === opt.key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative flex-1 min-h-[300px]">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-auto"
              role="img"
              aria-label={`Scatter plot of ${scatterX} versus annual insurance charges`}
            >
              {/* Y Gridlines */}
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const yVal = yMax * t;
                const y = toSvgY(yVal);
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
                      x={pad.left - 10}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-500 text-[11px] font-mono"
                    >
                      ${Math.round(yVal / 1000)}k
                    </text>
                  </g>
                );
              })}

              {/* X Axis ticks */}
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const xVal =
                  scatterX === 'children'
                    ? Math.round(t * 5)
                    : Math.round(xMin + t * (xMax - xMin));
                const x = toSvgX(xVal);
                return (
                  <g key={t}>
                    <line
                      x1={x}
                      y1={pad.top + plotH}
                      x2={x}
                      y2={pad.top + plotH + 5}
                      stroke="#94a3b8"
                    />
                    <text
                      x={x}
                      y={pad.top + plotH + 18}
                      textAnchor="middle"
                      className="fill-slate-500 text-[11px] font-mono"
                    >
                      {xVal}
                    </text>
                  </g>
                );
              })}

              {/* Obesity reference line when BMI is selected */}
              {scatterX === 'bmi' && (
                <g>
                  <line
                    x1={toSvgX(30)}
                    y1={pad.top}
                    x2={toSvgX(30)}
                    y2={pad.top + plotH}
                    stroke="#d97706"
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                  />
                  <text
                    x={toSvgX(30) + 5}
                    y={pad.top + 12}
                    className="fill-amber-700 text-[10px] font-medium"
                  >
                    BMI 30 Threshold
                  </text>
                </g>
              )}

              {/* Axis Labels */}
              <text
                x={pad.left + plotW / 2}
                y={height - 6}
                textAnchor="middle"
                className="fill-slate-600 text-[11px] font-medium"
              >
                {scatterX === 'bmi'
                  ? 'Body Mass Index (BMI)'
                  : scatterX === 'age'
                    ? 'Client Age (Years)'
                    : 'Covered Children'}
              </text>

              {/* Points */}
              {scatterSample.map((rec) => {
                const cx = toSvgX(rec[scatterX]);
                const cy = toSvgY(rec.charges);
                const isSmoker = rec.smoker === 'yes';
                const isManuallyAdded = addedIdSet.has(rec.id);
                return (
                  <circle
                    key={rec.id}
                    cx={cx}
                    cy={cy}
                    r={
                      hoveredRecord?.id === rec.id
                        ? 6
                        : isManuallyAdded
                          ? 4.8
                          : 3.4
                    }
                    fill={isSmoker ? '#dc2626' : '#0f766e'}
                    fillOpacity={isManuallyAdded ? 0.95 : isSmoker ? 0.72 : 0.45}
                    stroke={
                      hoveredRecord?.id === rec.id || isManuallyAdded
                        ? '#0f172a'
                        : 'none'
                    }
                    strokeWidth={hoveredRecord?.id === rec.id ? 1.5 : 1.2}
                    onMouseEnter={() => setHoveredRecord(rec)}
                    onMouseLeave={() => setHoveredRecord(null)}
                    className="cursor-pointer transition-opacity"
                  />
                );
              })}
            </svg>
          </div>

          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-full bg-teal-700 inline-block"
                />
                Non-Smoker (No)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block"
                />
                Smoker (Yes)
              </span>
            </div>
            <div className="font-mono tabular-nums text-slate-700">
              {hoveredRecord
                ? `#${hoveredRecord.id} ${hoveredRecord.name} · Age ${hoveredRecord.age} · BMI ${hoveredRecord.bmi} · Smoker: ${hoveredRecord.smoker} · ${formatUsd(hoveredRecord.charges)}`
                : 'Hover any policy point to inspect attributes'}
            </div>
          </div>
        </div>

        {/* Correlation Matrix */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Pearson Correlation Matrix
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Linear correlation coefficients (r) across core numeric & binary
              attributes.
            </p>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr>
                    <th className="p-2 text-left font-medium text-slate-500">
                      Feature
                    </th>
                    {correlation.labels.map((col) => (
                      <th
                        key={col}
                        className="p-2 text-center font-mono font-medium text-slate-600"
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {correlation.labels.map((rowLabel) => (
                    <tr key={rowLabel} className="border-t border-slate-100">
                      <td className="p-2 font-mono font-medium text-slate-700">
                        {rowLabel}
                      </td>
                      {correlation.labels.map((colLabel) => {
                        const cell: CorrelationCell | undefined =
                          correlation.cells.find(
                            (c) => c.row === rowLabel && c.col === colLabel,
                          );
                        const val = cell?.value ?? 0;
                        return (
                          <td key={colLabel} className="p-1 text-center">
                            <div
                              className={`py-2 px-1 rounded font-mono tabular-nums font-medium ${correlationBg(
                                val,
                              )}`}
                            >
                              {val.toFixed(2)}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-600 leading-relaxed">
              Smoking status correlates strongest with charges, while BMI alone
              appears weak linearly until interacted with smoking.
            </p>
            <button
              type="button"
              onClick={onProceedToFeatures}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Configure Features
            </button>
          </div>
        </div>
      </div>

      {/* Dataset Explorer Table */}
      <div className="bg-white border border-slate-200 rounded-lg">
        <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Policyholder Dataset Explorer
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Showing {filteredRecords.length.toLocaleString()} of{' '}
              {records.length.toLocaleString()} records
              {isCustomDataset ? ' (Custom CSV loaded)' : ' (Standard Actuarial Cohort)'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search name, age, region, charges..."
                aria-label="Search dataset rows"
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-2 focus:outline-teal-700 w-full sm:w-[270px]"
              />
            </div>

            <div
              className="flex items-center gap-1 p-1 bg-slate-100 rounded-md"
              role="group"
              aria-label="Filter by smoker status"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'yes', label: 'Smoker: Yes' },
                  { id: 'no', label: 'Smoker: No' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setSmokerFilter(opt.id);
                    setPage(1);
                    onExploreInteraction();
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    smokerFilter === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter by region"
              value={regionFilter}
              onChange={(e) => {
                setRegionFilter(e.target.value as 'all' | Region);
                setPage(1);
                onExploreInteraction();
              }}
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-800"
            >
              <option value="all">All Regions</option>
              <option value="northeast">Northeast</option>
              <option value="northwest">Northwest</option>
              <option value="southeast">Southeast</option>
              <option value="southwest">Southwest</option>
            </select>

            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap shrink-0">
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Upload CSV</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              onClick={() => {
                setIsAddFormOpen((open) => !open);
                setFormError(null);
              }}
              aria-expanded={isAddFormOpen}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                isAddFormOpen
                  ? 'bg-slate-900 text-white hover:bg-slate-800'
                  : 'bg-teal-700 text-white hover:bg-teal-800'
              }`}
            >
              <span>+ Add Client Record</span>
            </button>

            {isCustomDataset && (
              <button
                type="button"
                onClick={() => {
                  onResetDataset();
                  setAddedRecordIds([]);
                  setLastAddedBanner(null);
                  setPage(1);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset Default</span>
              </button>
            )}
          </div>
        </div>

        {isAddFormOpen && (
          <form
            onSubmit={handleAddRecordSubmit}
            className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 space-y-4"
            aria-label="Add client policy record"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  New Policyholder Record
                </h3>
                <p className="text-xs text-slate-500">
                  Enter client attributes. Leave Annual Charges blank to estimate automatically using {activeModelName}.
                </p>
              </div>
              {liveEstimatedCharge !== null && (
                <div className="text-xs text-slate-600 tabular-nums">
                  Active model estimate:{' '}
                  <span className="font-mono font-semibold text-teal-800">
                    ${liveEstimatedCharge.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label
                  htmlFor="add-client-name"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Client Name
                </label>
                <input
                  id="add-client-name"
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g., Jordan Alvarez"
                  required
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-2 focus:outline-teal-700"
                />
              </div>

              <div>
                <label
                  htmlFor="add-client-age"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Age
                </label>
                <input
                  id="add-client-age"
                  type="number"
                  min={18}
                  max={100}
                  step={1}
                  value={formAge}
                  onChange={(e) => setFormAge(e.target.value)}
                  required
                  className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-2 focus:outline-teal-700"
                />
              </div>

              <div>
                <label
                  htmlFor="add-client-sex"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Sex
                </label>
                <select
                  id="add-client-sex"
                  value={formSex}
                  onChange={(e) => setFormSex(e.target.value as Sex)}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-2 focus:outline-teal-700"
                >
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="add-client-bmi"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  BMI
                </label>
                <input
                  id="add-client-bmi"
                  type="number"
                  min={10}
                  max={80}
                  step={0.1}
                  value={formBmi}
                  onChange={(e) => setFormBmi(e.target.value)}
                  required
                  className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-2 focus:outline-teal-700"
                />
              </div>

              <div>
                <label
                  htmlFor="add-client-children"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Children
                </label>
                <input
                  id="add-client-children"
                  type="number"
                  min={0}
                  max={15}
                  step={1}
                  value={formChildren}
                  onChange={(e) => setFormChildren(e.target.value)}
                  required
                  className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-2 focus:outline-teal-700"
                />
              </div>

              <div>
                <label
                  htmlFor="add-client-smoker"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Smoker
                </label>
                <select
                  id="add-client-smoker"
                  value={formSmoker}
                  onChange={(e) => setFormSmoker(e.target.value as SmokerStatus)}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-2 focus:outline-teal-700"
                >
                  <option value="no">No</option>
                  <option value="yes">Yes</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="add-client-region"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Region
                </label>
                <select
                  id="add-client-region"
                  value={formRegion}
                  onChange={(e) => setFormRegion(e.target.value as Region)}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-2 focus:outline-teal-700"
                >
                  <option value="northeast">Northeast</option>
                  <option value="northwest">Northwest</option>
                  <option value="southeast">Southeast</option>
                  <option value="southwest">Southwest</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="add-client-charges"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Annual Charges ($ optional)
                </label>
                <input
                  id="add-client-charges"
                  type="number"
                  min={0}
                  step="0.01"
                  value={formCharges}
                  onChange={(e) => setFormCharges(e.target.value)}
                  placeholder="Leave blank to auto-estimate"
                  className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-2 focus:outline-teal-700"
                />
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                className="text-xs text-red-700 font-medium"
              >
                {formError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setIsAddFormOpen(false);
                  setFormError(null);
                }}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                Save Client Record
              </button>
            </div>
          </form>
        )}

        {lastAddedBanner && (
          <div
            role="status"
            className="mx-5 mt-4 px-3.5 py-2.5 text-xs text-teal-950 bg-teal-50 border border-teal-200 rounded-md flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2 tabular-nums">
              <CheckCircle2
                className="w-4 h-4 text-teal-700 shrink-0"
                aria-hidden="true"
              />
              <span>
                Added record <span className="font-mono font-semibold">#{lastAddedBanner.id}</span>{' '}
                <span className="font-semibold">{lastAddedBanner.name}</span> with Annual Charges{' '}
                <span className="font-mono font-semibold">
                  ${lastAddedBanner.charges.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </span>
                {lastAddedBanner.wasEstimated
                  ? ` (estimated via ${activeModelName})`
                  : ' (manual entry)'}
                .
              </span>
            </div>
            <button
              type="button"
              onClick={() => setLastAddedBanner(null)}
              aria-label="Dismiss added record notice"
              className="p-1 text-teal-800 hover:text-teal-950 hover:bg-teal-100 rounded transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {uploadError && (
          <div
            role="alert"
            className="mx-5 mt-4 p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md"
          >
            CSV Upload Error: {uploadError}
          </div>
        )}

        {outlierReport && outlierReport.hasSignificantOutliers && (
          <div
            role="alert"
            className="mx-5 mt-4 p-4 text-xs text-amber-950 bg-amber-50 border border-amber-200 rounded-md flex items-start justify-between gap-4"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className="w-4 h-4 text-amber-700 mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <div className="font-semibold text-amber-950">
                  Significant Outliers Detected in Uploaded Dataset ({outlierReport.totalRecords.toLocaleString()} records)
                </div>
                <div className="text-amber-900 space-y-0.5 tabular-nums">
                  {outlierReport.charges.isSignificant && (
                    <div>
                      <span className="font-mono font-semibold">charges</span>:{' '}
                      {outlierReport.charges.outlierCount} record
                      {outlierReport.charges.outlierCount === 1 ? '' : 's'} outside
                      IQR fences (${outlierReport.charges.lowerFence.toLocaleString()} – $
                      {outlierReport.charges.upperFence.toLocaleString()})
                      {outlierReport.charges.maxOutlier !== null
                        ? `, peak $${outlierReport.charges.maxOutlier.toLocaleString()}`
                        : ''}
                      .
                    </div>
                  )}
                  {outlierReport.bmi.isSignificant && (
                    <div>
                      <span className="font-mono font-semibold">bmi</span>:{' '}
                      {outlierReport.bmi.outlierCount} record
                      {outlierReport.bmi.outlierCount === 1 ? '' : 's'} outside IQR
                      fences ({outlierReport.bmi.lowerFence.toFixed(1)} –{' '}
                      {outlierReport.bmi.upperFence.toFixed(1)})
                      {outlierReport.bmi.maxOutlier !== null
                        ? `, peak ${outlierReport.bmi.maxOutlier.toFixed(1)}`
                        : ''}
                      .
                    </div>
                  )}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissOutliers}
              aria-label="Dismiss outlier alert"
              className="p-1 text-amber-800 hover:text-amber-950 hover:bg-amber-100 rounded transition-colors shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4">ID</th>
                <th className="py-2.5 px-4">Client Name</th>
                <th className="py-2.5 px-4 text-right">Age</th>
                <th className="py-2.5 px-4">Sex</th>
                <th className="py-2.5 px-4 text-right">BMI</th>
                <th className="py-2.5 px-4 text-right">Children</th>
                <th className="py-2.5 px-4">Smoker</th>
                <th className="py-2.5 px-4">Region</th>
                <th className="py-2.5 px-4 text-right">Annual Charges</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="py-10 text-center text-sm text-slate-500"
                  >
                    No policy records match your active search or filters.
                  </td>
                </tr>
              ) : (
                pageRows.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => onInspectClient(row)}
                    className="hover:bg-teal-50/50 transition-colors h-11 cursor-pointer group"
                  >
                    <td className="px-4 font-mono text-xs text-slate-500 tabular-nums">
                      #{row.id}
                    </td>
                    <td className="px-4 text-xs font-medium text-slate-900 group-hover:text-teal-800 whitespace-nowrap transition-colors">
                      {row.name}
                    </td>
                    <td className="px-4 text-right font-mono text-xs text-slate-900 tabular-nums">
                      {row.age}
                    </td>
                    <td className="px-4 text-xs text-slate-700 capitalize">
                      {row.sex}
                    </td>
                    <td className="px-4 text-right font-mono text-xs text-slate-900 tabular-nums">
                      {row.bmi.toFixed(2)}
                    </td>
                    <td className="px-4 text-right font-mono text-xs text-slate-900 tabular-nums">
                      {row.children}
                    </td>
                    <td className="px-4 text-xs">
                      <span
                        className={
                          row.smoker === 'yes'
                            ? 'font-semibold text-red-700'
                            : 'text-slate-600'
                        }
                      >
                        {row.smoker === 'yes' ? 'Yes' : 'No'}
                      </span>
                    </td>
                    <td className="px-4 text-xs text-slate-700 capitalize">
                      {row.region}
                    </td>
                    <td className="px-4 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      ${row.charges.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </td>
                    <td className="px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInspectClient(row);
                        }}
                        aria-label={`Price quote for ${row.name}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50/70 group-hover:bg-teal-700 group-hover:text-white border border-teal-200 group-hover:border-teal-700 rounded transition-colors whitespace-nowrap shrink-0"
                      >
                        <span>Price Quote</span>
                        <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span className="tabular-nums">
            Page {currentPage} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 border border-slate-200 rounded-md bg-white hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 border border-slate-200 rounded-md bg-white hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
