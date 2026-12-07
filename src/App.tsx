import { useCallback, useMemo, useRef, useState } from 'react';
import {
  AdminPricingConfig,
  ClientProfile,
  FeatureConfig,
  InsuranceRecord,
  ManualRecordInput,
  ModelAlgorithm,
  ModelHyperparams,
  OutlierReport,
  SavedQuote,
  TrainedModelResult,
  WorkspaceStage,
} from './types/insurance';
import {
  createManualPolicyRecord,
  detectDatasetOutliers,
  generateInsuranceDataset,
  parseInsuranceCsv,
} from './ml/dataset';
import {
  DEFAULT_FEATURE_CONFIG,
  DEFAULT_HYPERPARAMS,
  trainInsuranceModel,
} from './ml/regression';
import {
  applyAdminPricingRules,
  cloneAdminPricingConfig,
  DEFAULT_ADMIN_PRICING_CONFIG,
} from './ml/adminPricing';
import { TopBar } from './components/TopBar';
import { GuidedBanner, GuidedMilestone } from './components/GuidedBanner';
import { ExplorationView } from './components/ExplorationView';
import { FeatureEngineeringView } from './components/FeatureEngineeringView';
import { ModelLabView } from './components/ModelLabView';
import { DiagnosticsView } from './components/DiagnosticsView';
import { AdminControlsView } from './components/AdminControlsView';
import { ClientPricerView } from './components/ClientPricerView';

const INITIAL_DATASET = generateInsuranceDataset(1338, 42);
const INITIAL_MODEL = trainInsuranceModel(
  INITIAL_DATASET,
  DEFAULT_FEATURE_CONFIG,
  DEFAULT_HYPERPARAMS,
);

const INITIAL_QUOTES: SavedQuote[] = [
  {
    id: 'seed-1',
    clientName: 'Scenario A — Healthy Non-Smoker',
    profile: {
      age: 32,
      sex: 'female',
      bmi: 23.8,
      children: 1,
      smoker: 'no',
      region: 'northeast',
    },
    modelName: INITIAL_MODEL.name,
    marginPercent: 12,
    prediction: INITIAL_MODEL.predict({
      age: 32,
      sex: 'female',
      bmi: 23.8,
      children: 1,
      smoker: 'no',
      region: 'northeast',
    }),
    createdAt: 'Baseline',
  },
  {
    id: 'seed-2',
    clientName: 'Scenario B — High-BMI Smoker',
    profile: {
      age: 46,
      sex: 'male',
      bmi: 34.2,
      children: 2,
      smoker: 'yes',
      region: 'southeast',
    },
    modelName: INITIAL_MODEL.name,
    marginPercent: 12,
    prediction: INITIAL_MODEL.predict({
      age: 46,
      sex: 'male',
      bmi: 34.2,
      children: 2,
      smoker: 'yes',
      region: 'southeast',
    }),
    createdAt: 'Baseline',
  },
];

export default function App() {
  const [activeStage, setActiveStage] = useState<WorkspaceStage>('exploration');
  const [records, setRecords] = useState<InsuranceRecord[]>(INITIAL_DATASET);
  const [isCustomDataset, setIsCustomDataset] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [outlierReport, setOutlierReport] = useState<OutlierReport | null>(
    null,
  );

  const [featureConfig, setFeatureConfig] = useState<FeatureConfig>(
    DEFAULT_FEATURE_CONFIG,
  );
  const [hyperparams, setHyperparams] = useState<ModelHyperparams>(
    DEFAULT_HYPERPARAMS,
  );

  const [leaderboard, setLeaderboard] = useState<TrainedModelResult[]>([
    INITIAL_MODEL,
  ]);
  const [activeModelId, setActiveModelId] = useState<string>(INITIAL_MODEL.id);
  const [savedQuotes, setSavedQuotes] = useState<SavedQuote[]>(INITIAL_QUOTES);
  const [adminConfig, setAdminConfig] = useState<AdminPricingConfig>(() =>
    cloneAdminPricingConfig(DEFAULT_ADMIN_PRICING_CONFIG),
  );

  // Track real milestone completion
  const [exploredData, setExploredData] = useState(false);
  const [configuredFeatures, setConfiguredFeatures] = useState(false);
  const [createdQuoteCount, setCreatedQuoteCount] = useState(0);
  const [selectedClient, setSelectedClient] = useState<{
    record: InsuranceRecord;
    key: number;
  } | null>(null);
  const selectionSeqRef = useRef(0);

  const activeModel = useMemo(
    () => leaderboard.find((m) => m.id === activeModelId) ?? leaderboard[0],
    [leaderboard, activeModelId],
  );

  const handleUploadCsv = useCallback(
    (csvText: string) => {
      const parsed = parseInsuranceCsv(csvText);
      if (parsed.error) {
        setUploadError(parsed.error);
        return;
      }
      setUploadError(null);
      setRecords(parsed.records);
      setIsCustomDataset(true);
      setOutlierReport(detectDatasetOutliers(parsed.records));

      const retrained = trainInsuranceModel(
        parsed.records,
        featureConfig,
        hyperparams,
      );
      setLeaderboard([retrained]);
      setActiveModelId(retrained.id);
    },
    [featureConfig, hyperparams],
  );

  const handleResetDataset = useCallback(() => {
    setUploadError(null);
    setOutlierReport(null);
    setRecords(INITIAL_DATASET);
    setIsCustomDataset(false);
    const retrained = trainInsuranceModel(
      INITIAL_DATASET,
      featureConfig,
      hyperparams,
    );
    setLeaderboard([retrained]);
    setActiveModelId(retrained.id);
  }, [featureConfig, hyperparams]);

  const handleEstimateCharges = useCallback(
    (profile: ClientProfile) => activeModel.predict(profile).predictedCharge,
    [activeModel],
  );

  const handleAddClientRecord = useCallback(
    (input: ManualRecordInput) => {
      const wasEstimated =
        typeof input.charges !== 'number' || !Number.isFinite(input.charges);
      const record = createManualPolicyRecord(
        records,
        input,
        handleEstimateCharges,
      );
      setRecords((prev) => [...prev, record]);
      setExploredData(true);
      return { record, wasEstimated };
    },
    [records, handleEstimateCharges],
  );

  const handleInspectClientInPricer = useCallback((record: InsuranceRecord) => {
    selectionSeqRef.current += 1;
    setSelectedClient({ record, key: selectionSeqRef.current });
    setExploredData(true);
    setActiveStage('pricer');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const handleApplyFeaturesAndRetrain = useCallback(() => {
    setConfiguredFeatures(true);
    const trained = trainInsuranceModel(records, featureConfig, hyperparams);
    setLeaderboard((prev) => [trained, ...prev].slice(0, 12));
    setActiveModelId(trained.id);
  }, [records, featureConfig, hyperparams]);

  const handleTrainModel = useCallback(() => {
    const trained = trainInsuranceModel(records, featureConfig, hyperparams);
    setLeaderboard((prev) => [trained, ...prev].slice(0, 12));
    setActiveModelId(trained.id);
  }, [records, featureConfig, hyperparams]);

  const handleTrainAllBenchmarks = useCallback(() => {
    const algos: ModelAlgorithm[] = [
      'linear',
      'ridge',
      'polynomial_ridge',
      'gradient_boosting',
    ];
    const results = algos.map((algorithm) =>
      trainInsuranceModel(records, featureConfig, {
        ...hyperparams,
        algorithm,
      }),
    );
    // Activate the highest Test R² model
    const best = [...results].sort(
      (a, b) => b.testMetrics.r2 - a.testMetrics.r2,
    )[0];
    setLeaderboard(results);
    setActiveModelId(best.id);
    setHyperparams((prev) => ({ ...prev, algorithm: best.algorithm }));
  }, [records, featureConfig, hyperparams]);

  const handleSaveQuote = useCallback(
    (
      clientName: string,
      profile: ClientProfile,
      marginPercent: number,
      manualOverrideAnnual: number | null,
    ) => {
      const basePrediction = activeModel.predict(profile);
      const adjusted = applyAdminPricingRules(
        basePrediction,
        profile,
        adminConfig,
        {
          adminLoadOverridePercent: marginPercent,
          manualOverrideAnnual,
        },
      );
      const quote: SavedQuote = {
        id: `q-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        clientName,
        profile: { ...profile },
        modelName: activeModel.name,
        marginPercent,
        prediction: {
          ...basePrediction,
          predictedCharge: adjusted.finalAnnualCharge,
          lowerBound: adjusted.lowerBound,
          upperBound: adjusted.upperBound,
          monthlyPremium: adjusted.monthlyPremium,
          riskTier: adjusted.riskTier,
        },
        pricingMode: adjusted.mode,
        mlPredictedCharge: adjusted.mlPredictedCharge,
        isManualOverride: adjusted.isManualOverride,
        manualOverrideAnnual: adjusted.manualOverrideAnnual,
        createdAt: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };
      setSavedQuotes((prev) => [quote, ...prev]);
      setCreatedQuoteCount((c) => c + 1);
    },
    [activeModel, adminConfig],
  );

  const handleDeleteQuote = useCallback((id: string) => {
    setSavedQuotes((prev) => prev.filter((q) => q.id !== id));
  }, []);

  const milestones: GuidedMilestone[] = useMemo(
    () => [
      {
        id: 'eda',
        stage: 'exploration',
        title: 'Explore Risk Drivers',
        hint: 'Inspect smoker & BMI clusters in the scatter plot or filters.',
        completed: exploredData,
      },
      {
        id: 'features',
        stage: 'features',
        title: 'Engineer Interactions',
        hint: 'Apply smoker × bmi and train/test preprocessing.',
        completed: configuredFeatures,
      },
      {
        id: 'model',
        stage: 'model',
        title: 'Benchmark Regressors',
        hint: 'Compare 2+ Scikit-learn models on Holdout R² & RMSE.',
        completed: leaderboard.length >= 2,
      },
      {
        id: 'pricer',
        stage: 'pricer',
        title: 'Price Client Quote',
        hint: 'Estimate & save a personalized premium quote.',
        completed: createdQuoteCount >= 1,
      },
    ],
    [exploredData, configuredFeatures, leaderboard.length, createdQuoteCount],
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeStage={activeStage}
        onSelectStage={setActiveStage}
      />

      <GuidedBanner
        activeStage={activeStage}
        recordCount={records.length}
        activeModelName={activeModel.name}
        activeModelR2={activeModel.testMetrics.r2}
        milestones={milestones}
        onSelectStage={setActiveStage}
      />

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-8">
        {activeStage === 'exploration' && (
          <ExplorationView
            records={records}
            isCustomDataset={isCustomDataset}
            uploadError={uploadError}
            outlierReport={outlierReport}
            activeModelName={activeModel.name}
            onEstimateCharges={handleEstimateCharges}
            onAddClientRecord={handleAddClientRecord}
            onInspectClient={handleInspectClientInPricer}
            onDismissOutliers={() => setOutlierReport(null)}
            onUploadCsv={handleUploadCsv}
            onResetDataset={handleResetDataset}
            onExploreInteraction={() => setExploredData(true)}
            onProceedToFeatures={() => setActiveStage('features')}
          />
        )}

        {activeStage === 'features' && (
          <FeatureEngineeringView
            records={records}
            featureConfig={featureConfig}
            activeModel={activeModel}
            onUpdateFeatureConfig={(next) => {
              setFeatureConfig(next);
              setConfiguredFeatures(true);
            }}
            onApplyAndRetrain={handleApplyFeaturesAndRetrain}
            onProceedToModelLab={() => setActiveStage('model')}
          />
        )}

        {activeStage === 'model' && (
          <ModelLabView
            hyperparams={hyperparams}
            activeModel={activeModel}
            leaderboard={leaderboard}
            onChangeHyperparams={setHyperparams}
            onTrainModel={handleTrainModel}
            onTrainAllBenchmarks={handleTrainAllBenchmarks}
            onSelectActiveModel={setActiveModelId}
            onProceedToDiagnostics={() => setActiveStage('diagnostics')}
          />
        )}

        {activeStage === 'diagnostics' && (
          <DiagnosticsView
            activeModel={activeModel}
            onProceedToPricer={() => setActiveStage('pricer')}
          />
        )}

        {activeStage === 'admin' && (
          <AdminControlsView
            savedConfig={adminConfig}
            activeModel={activeModel}
            onSaveConfig={(next) => setAdminConfig(cloneAdminPricingConfig(next))}
            onResetDefaults={() =>
              setAdminConfig(
                cloneAdminPricingConfig(DEFAULT_ADMIN_PRICING_CONFIG),
              )
            }
            onProceedToPricer={() => setActiveStage('pricer')}
          />
        )}

        {activeStage === 'pricer' && (
          <ClientPricerView
            activeModel={activeModel}
            adminConfig={adminConfig}
            savedQuotes={savedQuotes}
            selectedClient={selectedClient}
            onOpenAdminControls={() => setActiveStage('admin')}
            onSaveQuote={handleSaveQuote}
            onDeleteQuote={handleDeleteQuote}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>
            From Data to Dollars — Health Insurance Charge Regression Project
          </span>
          <span>
            Built for interactive Scikit-learn regression analysis & actuarial
            pricing
          </span>
        </div>
      </footer>
    </div>
  );
}
