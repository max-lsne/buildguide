import { normalizePlan, type AssemblyPlan } from "../plan.js";
import type { Project } from "../project.js";
import { bookcasePlan } from "./bookcase.js";
import { domeTentPlan } from "./dome-tent.js";

export interface SamplePlan {
  id: string;
  title: string;
  blurb: string;
  url: string;
  plan: AssemblyPlan;
}

export const SAMPLE_PLANS: SamplePlan[] = [
  {
    id: "sample-bookcase",
    title: "Flat-pack bookcase",
    blurb: "Cam locks, dowels, a nailed-on back panel and wall anchoring. 10 steps.",
    url: "sample://bookcase",
    plan: bookcasePlan,
  },
  {
    id: "sample-dome-tent",
    title: "2-person dome tent",
    blurb: "Crossed arc poles, inner tent, fly and guy lines. 8 steps.",
    url: "sample://dome-tent",
    plan: domeTentPlan,
  },
];

export function findSample(id: string): SamplePlan | undefined {
  return SAMPLE_PLANS.find((s) => s.id === id);
}

/** What the home page needs to list the samples. */
export function sampleCards() {
  return SAMPLE_PLANS.map((s) => ({ id: s.id, title: s.title, blurb: s.blurb, steps: s.plan.steps.length, category: s.plan.product.category }));
}

/** A ready-to-open project made from a sample. */
export function sampleProject(sample: SamplePlan, id: string): Project {
  const now = new Date().toISOString();
  return {
    id,
    url: sample.url,
    notes: "",
    createdAt: now,
    updatedAt: now,
    status: "ready",
    progress: "Ready",
    sources: [{ kind: "text", url: sample.url, title: `${sample.title} (built-in sample)`, size: 0 }],
    plan: normalizePlan(sample.plan),
    demo: true,
  };
}
