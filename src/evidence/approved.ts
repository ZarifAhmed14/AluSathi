// Append only reviewed aggregates. See docs/evidence.md.
export const approved: {
  page: "evaluation" | "impact";
  topic: string;
  source: string;
  version: string;
  date: string;
  sample: number;
  summary: { en: string; bn: string };
  limit: { en: string; bn: string };
}[] = [];
