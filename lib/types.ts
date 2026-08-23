export type CaseType =
  | "civil"
  | "criminal"
  | "constitutional"
  | "income-tax-appeal"
  | "other-tribunal-appeal";

export interface Citation {
  title: string;
  docId: string;
  court?: string;
  date?: string;
  url: string;
  snippet: string;
}
