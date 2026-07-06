export interface MainPromotionInput {
  baseRef?: string;
  headRef?: string;
  headSha?: string;
  labels?: string[];
  mainRef?: string;
  developmentRef?: string;
  isAncestor?: (ancestor: string, descendant: string) => boolean;
  mergeBases?: (refA: string, refB: string) => string[];
}

export interface MainPromotionResult {
  ok: boolean;
  mode: "none" | "release" | "patch" | "blocked";
  reason: string;
}

export function validateMainPromotion(input: MainPromotionInput): MainPromotionResult;

export function promotionInputFromEnv(env?: NodeJS.ProcessEnv): MainPromotionInput;
