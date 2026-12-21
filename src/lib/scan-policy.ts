import settings from "./scan-policy.json";

export type Calibration = { temperature: number; modelSha256: string; evaluation: { samples: number; nll: number } };
type Policy = {
  object: { minimumSimilarity: number; acceptMargin: number; rejectMargin: number };
  presence: { accept: number; reject: number; calibration: Calibration | null };
  variety: { minimumScore: number; minimumMargin: number; calibration: Calibration | null };
  leaf: { minimumScore: number; minimumMargin: number; fieldValidated: boolean; calibration: Calibration | null };
};
export const scanPolicy = settings as Policy;

export function probabilities(logits: number[], calibration: Calibration | null, modelSha256: string) {
  if (logits.length < 2 || logits.some(value => !Number.isFinite(value))) throw new Error("Invalid model scores");
  if (calibration && (calibration.modelSha256 !== modelSha256 || !Number.isFinite(calibration.temperature) || calibration.temperature <= 0 || calibration.evaluation.samples <= 0 || !Number.isFinite(calibration.evaluation.nll))) {
    throw new Error("Calibration does not match this model");
  }
  const temperature = calibration?.temperature ?? 1;
  const maximum = Math.max(...logits);
  const weights = logits.map(value => Math.exp((value - maximum) / temperature));
  const total = weights.reduce((sum, value) => sum + value, 0);
  return weights.map(value => value / total);
}

export function presenceDecision(score: number): "accepted" | "rejected" | "uncertain" {
  if (!Number.isFinite(score) || score < 0 || score > 1) throw new Error("Invalid presence score");
  return score >= scanPolicy.presence.accept ? "accepted" : score <= scanPolicy.presence.reject ? "rejected" : "uncertain";
}

export type VarietyMatch = { label: "diamant" | "asterix" | "lal_pakri"; score: number };
export function clearVariety(item: VarietyMatch) {
  return item.score >= scanPolicy.variety.minimumScore && 2 * item.score - 1 >= scanPolicy.variety.minimumMargin;
}

export function varietyDecision(matches: VarietyMatch[]) {
  const strongest = [...matches].sort((a, b) => b.score - a.score)[0] ?? null;
  const agreed = matches.filter(clearVariety).length >= 2 && new Set(matches.map(item => item.label)).size === 1;
  return { candidate: strongest, matched: agreed ? strongest.label : null };
}
