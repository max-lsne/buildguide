import { runMockChat } from "../../shared/assistant";
import { findSample, sampleCards, sampleProject } from "../../shared/samples/index";
import type { Api } from "./api";

/** True in the static demo build (`npm run build:demo`), which has no server behind it. */
export const DEMO = import.meta.env.MODE === "demo";
export const REPO_URL = "https://github.com/max-lsne/buildguide";

const needsServer = () => Promise.reject(new Error("The demo has no server. Run BuildGuide locally to do this."));

async function openSample(id: string) {
  const sample = findSample(id);
  if (!sample) throw new Error("The demo only has the bundled samples.");
  // The id is the sample's own, so a demo link or a page reload opens the same guide.
  return sampleProject(sample, sample.id);
}

/** Same interface as the server API, answered in the browser from the bundled samples. */
export const demoApi: Api = {
  config: async () => ({ hasApiKey: false, mock: false, liveGeneration: false, chatBackend: "demo", model: "", effort: "", samples: sampleCards() }),
  listProjects: async () => [],
  getProject: openSample,
  createSample: openSample,
  createProject: needsServer,
  deleteProject: needsServer,
  manualUrl: () => "", // the samples have no manual PDF
  watchProject: () => () => {}, // samples are ready at once
  chat: async (id, messages, stepIndex, onEvent, signal) => {
    const { plan } = await openSample(id);
    if (plan) await runMockChat({ plan, history: messages, stepIndex, signal }, onEvent);
  },
};
