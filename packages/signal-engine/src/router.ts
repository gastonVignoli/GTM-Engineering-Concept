import type { AccountSnapshot, Play } from "./types.js";

export interface Route {
  ownerId: string | undefined;
  team: "sales" | "cs";
  priority: "High" | "Normal";
  dueInDays: number;
}

/** Expansion goes to the AE (with CSM informed), risk and renewal prep go to the CSM. */
export function route(play: Play, a: AccountSnapshot): Route | undefined {
  switch (play) {
    case "expansion":
      return { ownerId: a.ownerId ?? a.csmId, team: "sales", priority: a.arr >= 50_000 ? "High" : "Normal", dueInDays: 5 };
    case "churn_risk":
      return { ownerId: a.csmId ?? a.ownerId, team: "cs", priority: "High", dueInDays: 2 };
    case "renewal_prep":
      return { ownerId: a.csmId ?? a.ownerId, team: "cs", priority: "Normal", dueInDays: 10 };
    case "none":
      return undefined;
  }
}
