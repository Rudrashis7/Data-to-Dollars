import { FeatureConfig, ModelHyperparams } from '../types/insurance';

export function generatePythonScript(
  featureConfig: FeatureConfig,
  hyperparams: ModelHyperparams,
): string {
  const numCols = ['age', 'bmi', 'children'];
  const catCols: string[] = ['smoker'];
  if (featureConfig.includeSex) catCols.push('sex');
  if (featureConfig.includeRegion) catCols.push('region');

  const engineeredLines: string[] = [];
  if (featureConfig.includeAgeSquared || hyperparams.algorithm === 'polynomial_ridge') {
    engineeredLines.push(`df["age_sq"] = df["age"] ** 2`);
    numCols.push('age_sq');
  }
  if (hyperparams.algorithm === 'polynomial_ridge') {
    engineeredLines.push(`df["bmi_sq"] = df["bmi"] ** 2`);
    numCols.push('bmi_sq');
  }
  if (
    featureConfig.includeSmokerBmiInteraction ||
    hyperparams.algorithm === 'polynomial_ridge'
  ) {
    engineeredLines.push(
      `df["smoker_x_bmi"] = (df["smoker"] == "yes").astype(int) * df["bmi"]`,
    );
    numCols.push('smoker_x_bmi');
  }
  if (featureConfig.includeObeseSmokerInteraction) {
    engineeredLines.push(`df["bmi_obese"] = (df["bmi"] >= 30).astype(int)`);
    engineeredLines.push(
      `df["smoker_x_obese"] = ((df["smoker"] == "yes") & (df["bmi"] >= 30)).astype(int)`,
    );
    catCols.push('bmi_obese', 'smoker_x_obese');
  }

  let modelImport = '';
  let modelInstantiation = '';

  switch (hyperparams.algorithm) {
    case 'linear':
      modelImport = 'from sklearn.linear_model import LinearRegression';
      modelInstantiation = 'LinearRegression()';
      break;
    case 'ridge':
      modelImport = 'from sklearn.linear_model import Ridge';
      modelInstantiation = `Ridge(alpha=${hyperparams.alpha.toFixed(2)}, random_state=${featureConfig.randomState})`;
      break;
    case 'polynomial_ridge':
      modelImport =
        'from sklearn.linear_model import Ridge\nfrom sklearn.preprocessing import PolynomialFeatures';
      modelInstantiation = `Ridge(alpha=${hyperparams.alpha.toFixed(2)}, random_state=${featureConfig.randomState})`;
      break;
    case 'gradient_boosting':
      modelImport = 'from sklearn.ensemble import GradientBoostingRegressor';
      modelInstantiation = `GradientBoostingRegressor(\n    n_estimators=${hyperparams.nEstimators},\n    max_depth=${hyperparams.maxDepth},\n    learning_rate=${hyperparams.learningRate.toFixed(2)},\n    random_state=${featureConfig.randomState}\n)`;
      break;
  }

  const numTransformer = featureConfig.scaleNumeric
    ? 'StandardScaler()'
    : '"passthrough"';

  return `"""
From Data to Dollars: Predicting Health Insurance Charges
Reproducible Scikit-learn Regression Pipeline
"""
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.model_selection import train_test_split, cross_val_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.metrics import r2_score, root_mean_squared_error, mean_absolute_error
${modelImport}

# 1. Load dataset
df = pd.read_csv("insurance.csv")

# 2. Domain feature engineering
${engineeredLines.length > 0 ? engineeredLines.join('\n') : '# Using base demographic & health attributes'}

numeric_features = ${JSON.stringify(numCols)}
categorical_features = ${JSON.stringify(catCols)}

X = df[numeric_features + categorical_features]
y = df["charges"]

# 3. Deterministic Train / Test Split
X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=${featureConfig.testSize.toFixed(2)}, random_state=${featureConfig.randomState}
)

# 4. Preprocessing & Model Pipeline
preprocessor = ColumnTransformer(
    transformers=[
        ("num", ${numTransformer}, numeric_features),
        ("cat", OneHotEncoder(drop="first", handle_unknown="ignore"), categorical_features),
    ]
)

pipeline = Pipeline(
    steps=[
        ("preprocessor", preprocessor),
        ("regressor", ${modelInstantiation}),
    ]
)

# 5. Train & Evaluate via 5-Fold Cross-Validation + Holdout Test Set
cv_scores = cross_val_score(pipeline, X_train, y_train, cv=5, scoring="r2")
pipeline.fit(X_train, y_train)
y_pred = pipeline.predict(X_test)

print(f"5-Fold CV R2:  {cv_scores.mean():.4f} (+/- {cv_scores.std():.4f})")
print(f"Holdout R2:    {r2_score(y_test, y_pred):.4f}")
print(f"Holdout RMSE:  \${root_mean_squared_error(y_test, y_pred):,.2f}")
print(f"Holdout MAE:   \${mean_absolute_error(y_test, y_pred):,.2f}")
`;
}

export function generateNotebookJson(
  featureConfig: FeatureConfig,
  hyperparams: ModelHyperparams,
): string {
  const script = generatePythonScript(featureConfig, hyperparams);
  const sections = script.split('\n# ');
  const cells = sections.map((sec, idx) => {
    const sourceText = idx === 0 ? sec : `# ${sec}`;
    return {
      cell_type: 'code',
      execution_count: null,
      metadata: {},
      outputs: [],
      source: sourceText.split('\n').map((l, i, arr) =>
        i < arr.length - 1 ? `${l}\n` : l,
      ),
    };
  });

  const notebook = {
    cells: [
      {
        cell_type: 'markdown',
        metadata: {},
        source: [
          '# From Data to Dollars — Predicting Health Insurance Charges\n',
          'Generated from your configured Scikit-learn pipeline.',
        ],
      },
      ...cells,
    ],
    metadata: {
      kernelspec: {
        display_name: 'Python 3',
        language: 'python',
        name: 'python3',
      },
      language_info: {
        name: 'python',
        version: '3.11',
      },
    },
    nbformat: 4,
    nbformat_minor: 5,
  };

  return JSON.stringify(notebook, null, 2);
}
