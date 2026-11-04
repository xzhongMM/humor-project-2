import "server-only";
import { createSupabaseAdmin } from "./supabase/admin";

/*
 * Prompt chains with their steps (prompt_chain_steps) and vibe mix (prompt_chain_mix -> terms),
 * edited together on /admin/data/prompt-chains.
 */

type Row = Record<string, unknown>;

export type Chain = { id: string; name: string; description: string | null; active: boolean; created: string | null; updated: string | null };
export type Step = { id: string; chainId: string; position: number; name: string; instruction: string; required: boolean };
export type Term = { id: string; name: string; slug: string; description: string | null; active: boolean };
export type MixEntry = { id: string; chainId: string; termId: string; weight: number; term: Term | null };

const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
const mapChain = (r: Row): Chain => ({
  id: String(r.id),
  name: String(r.name ?? ""),
  description: str(r.description),
  active: r.active === true,
  created: str(r.created_at),
  updated: str(r.updated_at),
});
const mapStep = (r: Row): Step => ({
  id: String(r.id),
  chainId: String(r.chain_id),
  position: Number(r.position) || 0,
  name: String(r.name ?? ""),
  instruction: String(r.instruction ?? ""),
  required: r.required === true,
});
const mapTerm = (r: Row): Term => ({
  id: String(r.id),
  name: String(r.name ?? ""),
  slug: String(r.slug ?? ""),
  description: str(r.description),
  active: r.active === true,
});

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

/* ---------- read ---------- */

export async function listTerms() {
  const rows = check(await createSupabaseAdmin().from("terms").select("*").order("name"));
  return ((rows ?? []) as unknown as Row[]).map(mapTerm);
}

async function mixFor(chainIds: string[]) {
  if (chainIds.length === 0) return [];
  const db = createSupabaseAdmin();
  const [mix, terms] = await Promise.all([
    db.from("prompt_chain_mix").select("*").in("chain_id", chainIds),
    listTerms(),
  ]);
  const byId = new Map(terms.map((t) => [t.id, t]));
  return ((check(mix) ?? []) as unknown as Row[])
    .map((r): MixEntry => ({
      id: String(r.id),
      chainId: String(r.chain_id),
      termId: String(r.term_id),
      weight: Number(r.weight) || 0,
      term: byId.get(String(r.term_id)) ?? null,
    }))
    .sort((a, b) => b.weight - a.weight || (a.term?.name ?? "").localeCompare(b.term?.name ?? ""));
}

/** Every chain with its steps, mix and how many generation requests used it. */
export async function listChains() {
  const db = createSupabaseAdmin();
  const chains = ((check(await db.from("prompt_chains").select("*").order("name")) ?? []) as unknown as Row[]).map(mapChain);
  const ids = chains.map((c) => c.id);
  const [steps, mix, usage] = await Promise.all([
    ids.length ? db.from("prompt_chain_steps").select("*").in("chain_id", ids) : Promise.resolve({ data: [], error: null }),
    mixFor(ids),
    Promise.all(
      ids.map(async (id) => {
        const { count } = await db.from("generation_requests").select("id", { count: "exact", head: true }).eq("chain_id", id);
        return [id, count ?? 0] as const;
      })
    ),
  ]);
  const allSteps = ((check(steps) ?? []) as unknown as Row[]).map(mapStep);
  const uses = new Map(usage);
  return chains.map((chain) => ({
    chain,
    steps: allSteps.filter((s) => s.chainId === chain.id).sort((a, b) => a.position - b.position),
    mix: mix.filter((m) => m.chainId === chain.id),
    requestCount: uses.get(chain.id) ?? 0,
  }));
}

export async function getChain(id: string) {
  const db = createSupabaseAdmin();
  const row = check(await db.from("prompt_chains").select("*").eq("id", id).maybeSingle());
  if (!row) return null;
  const [steps, mix, terms] = await Promise.all([
    db.from("prompt_chain_steps").select("*").eq("chain_id", id).order("position"),
    mixFor([id]),
    listTerms(),
  ]);
  return {
    chain: mapChain(row as unknown as Row),
    steps: ((check(steps) ?? []) as unknown as Row[]).map(mapStep),
    mix,
    terms,
  };
}

/* ---------- chains ---------- */

export type ChainInput = { name: string; description: string | null; active: boolean };

export async function insertChain(input: ChainInput) {
  const row = check(await createSupabaseAdmin().from("prompt_chains").insert(input as never).select("id").single());
  return String((row as unknown as Row).id);
}

export async function updateChain(id: string, input: ChainInput) {
  check(
    await createSupabaseAdmin()
      .from("prompt_chains")
      .update({ ...input, updated_at: new Date().toISOString() } as never)
      .eq("id", id)
  );
}

/** Deletes a chain with its steps and mix. Refuses if requests or examples still point at it. */
export async function deleteChain(id: string) {
  const db = createSupabaseAdmin();
  const [requests, examples] = await Promise.all([
    db.from("generation_requests").select("id", { count: "exact", head: true }).eq("chain_id", id),
    db.from("generation_examples").select("id", { count: "exact", head: true }).eq("chain_id", id),
  ]);
  const used = (requests.count ?? 0) + (examples.count ?? 0);
  if (used > 0) {
    throw new Error(
      `This chain is referenced by ${requests.count ?? 0} generation request(s) and ${examples.count ?? 0} example(s). Uncheck "Active" instead of deleting it.`
    );
  }
  check(await db.from("prompt_chain_steps").delete().eq("chain_id", id));
  check(await db.from("prompt_chain_mix").delete().eq("chain_id", id));
  check(await db.from("prompt_chains").delete().eq("id", id));
}

/* ---------- steps ---------- */

export type StepInput = { name: string; instruction: string; required: boolean };

export async function insertStep(chainId: string, input: StepInput) {
  const db = createSupabaseAdmin();
  const last = check(
    await db.from("prompt_chain_steps").select("position").eq("chain_id", chainId).order("position", { ascending: false }).limit(1)
  ) as unknown as Row[] | null;
  const position = (Number(last?.[0]?.position) || 0) + 1;
  check(await db.from("prompt_chain_steps").insert({ chain_id: chainId, position, ...input } as never));
}

export async function updateStep(stepId: string, input: StepInput) {
  check(
    await createSupabaseAdmin()
      .from("prompt_chain_steps")
      .update({ ...input, updated_at: new Date().toISOString() } as never)
      .eq("id", stepId)
  );
}

/** Deletes a step and closes the gap so positions stay 1..n. */
export async function deleteStep(chainId: string, stepId: string) {
  check(await createSupabaseAdmin().from("prompt_chain_steps").delete().eq("id", stepId).eq("chain_id", chainId));
  await renumberSteps(chainId);
}

/** Swaps a step with its neighbour. Goes through a temporary position in case (chain_id, position) is unique. */
export async function moveStep(chainId: string, stepId: string, direction: "up" | "down") {
  const db = createSupabaseAdmin();
  const steps = ((check(await db.from("prompt_chain_steps").select("*").eq("chain_id", chainId).order("position")) ?? []) as unknown as Row[]).map(mapStep);
  const i = steps.findIndex((s) => s.id === stepId);
  const j = direction === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= steps.length) return;
  const [a, b] = [steps[i], steps[j]];
  const temp = Math.max(...steps.map((s) => s.position)) + 1000;
  check(await db.from("prompt_chain_steps").update({ position: temp } as never).eq("id", a.id));
  check(await db.from("prompt_chain_steps").update({ position: a.position } as never).eq("id", b.id));
  check(await db.from("prompt_chain_steps").update({ position: b.position } as never).eq("id", a.id));
}

async function renumberSteps(chainId: string) {
  const db = createSupabaseAdmin();
  const steps = ((check(await db.from("prompt_chain_steps").select("*").eq("chain_id", chainId).order("position")) ?? []) as unknown as Row[]).map(mapStep);
  for (const [index, step] of steps.entries()) {
    if (step.position !== index + 1) {
      check(await db.from("prompt_chain_steps").update({ position: index + 1 } as never).eq("id", step.id));
    }
  }
}

/* ---------- mix ---------- */

export async function addMixEntry(chainId: string, termId: string, weight: number) {
  const db = createSupabaseAdmin();
  const existing = check(await db.from("prompt_chain_mix").select("id").eq("chain_id", chainId).eq("term_id", termId).limit(1)) as unknown as Row[] | null;
  if (existing?.length) throw new Error("That term is already in this chain's mix.");
  check(await db.from("prompt_chain_mix").insert({ chain_id: chainId, term_id: termId, weight } as never));
}

export async function updateMixWeights(chainId: string, weights: Map<string, number>) {
  const db = createSupabaseAdmin();
  for (const [mixId, weight] of weights) {
    check(await db.from("prompt_chain_mix").update({ weight } as never).eq("id", mixId).eq("chain_id", chainId));
  }
}

export async function removeMixEntry(chainId: string, mixId: string) {
  check(await createSupabaseAdmin().from("prompt_chain_mix").delete().eq("id", mixId).eq("chain_id", chainId));
}
