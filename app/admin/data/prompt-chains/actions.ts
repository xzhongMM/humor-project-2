"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSuperadmin } from "@/lib/auth";
import {
  addMixEntry,
  deleteChain,
  deleteStep,
  insertChain,
  insertStep,
  moveStep,
  removeMixEntry,
  updateChain,
  updateMixWeights,
  updateStep,
  type ChainInput,
  type StepInput,
} from "@/lib/prompt-chains";

const BASE = "/admin/data/prompt-chains";

function readChain(form: FormData): ChainInput {
  return {
    name: String(form.get("name") ?? "").trim(),
    description: String(form.get("description") ?? "").trim() || null,
    active: form.has("active"),
  };
}

function readStep(form: FormData): StepInput {
  return {
    name: String(form.get("name") ?? "").trim(),
    instruction: String(form.get("instruction") ?? "").trim(),
    required: form.has("required"),
  };
}

function readWeight(value: FormDataEntryValue | null): number | null {
  const n = Number(String(value ?? "").trim());
  return String(value ?? "").trim() !== "" && Number.isFinite(n) && n >= 0 ? n : null;
}

/** Runs a mutation, then redirects back to `path` with ?saved= or ?error=. */
async function run(path: string, saved: string, fn: () => Promise<void>) {
  await requireSuperadmin();
  try {
    await fn();
  } catch (error) {
    redirect(`${path}?error=${encodeURIComponent((error as Error).message)}`);
  }
  revalidatePath("/admin", "layout");
  redirect(`${path}?saved=${saved}`);
}

/* ---------- chains ---------- */

export async function createChainAction(form: FormData) {
  await requireSuperadmin();
  const input = readChain(form);
  if (!input.name) redirect(`${BASE}?error=${encodeURIComponent("Name is required.")}`);
  let id: string;
  try {
    id = await insertChain(input);
  } catch (error) {
    redirect(`${BASE}?error=${encodeURIComponent((error as Error).message)}`);
  }
  revalidatePath("/admin", "layout");
  redirect(`${BASE}/${id}?saved=chain-created`);
}

export async function updateChainAction(id: string, form: FormData) {
  const input = readChain(form);
  await run(`${BASE}/${id}`, "chain-updated", async () => {
    if (!input.name) throw new Error("Name is required.");
    await updateChain(id, input);
  });
}

export async function deleteChainAction(id: string) {
  await requireSuperadmin();
  try {
    await deleteChain(id);
  } catch (error) {
    redirect(`${BASE}/${id}?error=${encodeURIComponent((error as Error).message)}`);
  }
  revalidatePath("/admin", "layout");
  redirect(`${BASE}?saved=chain-deleted`);
}

/* ---------- steps ---------- */

export async function addStepAction(chainId: string, form: FormData) {
  const input = readStep(form);
  await run(`${BASE}/${chainId}`, "step-created", async () => {
    if (!input.name || !input.instruction) throw new Error("Step name and instruction are required.");
    await insertStep(chainId, input);
  });
}

export async function updateStepAction(chainId: string, stepId: string, form: FormData) {
  const input = readStep(form);
  await run(`${BASE}/${chainId}`, "step-updated", async () => {
    if (!input.name || !input.instruction) throw new Error("Step name and instruction are required.");
    await updateStep(stepId, input);
  });
}

export async function deleteStepAction(chainId: string, stepId: string) {
  await run(`${BASE}/${chainId}`, "step-deleted", () => deleteStep(chainId, stepId));
}

export async function moveStepAction(chainId: string, stepId: string, direction: "up" | "down") {
  await run(`${BASE}/${chainId}`, "step-moved", () => moveStep(chainId, stepId, direction));
}

/* ---------- mix ---------- */

export async function addMixAction(chainId: string, form: FormData) {
  const termId = String(form.get("term_id") ?? "").trim();
  const weight = readWeight(form.get("weight"));
  await run(`${BASE}/${chainId}`, "mix-updated", async () => {
    if (!termId) throw new Error("Pick a term to add.");
    if (weight === null) throw new Error("Weight must be a number of 0 or more.");
    await addMixEntry(chainId, termId, weight);
  });
}

/** One form holds every weight as `weight:<mix id>`. */
export async function saveMixWeightsAction(chainId: string, form: FormData) {
  const weights = new Map<string, number>();
  let invalid = false;
  for (const [key, value] of form.entries()) {
    if (!key.startsWith("weight:")) continue;
    const weight = readWeight(value);
    if (weight === null) invalid = true;
    else weights.set(key.slice("weight:".length), weight);
  }
  await run(`${BASE}/${chainId}`, "mix-updated", async () => {
    if (invalid) throw new Error("Weights must be numbers of 0 or more.");
    await updateMixWeights(chainId, weights);
  });
}

export async function removeMixAction(chainId: string, mixId: string) {
  await run(`${BASE}/${chainId}`, "mix-updated", () => removeMixEntry(chainId, mixId));
}
