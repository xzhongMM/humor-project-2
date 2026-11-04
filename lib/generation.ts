import "server-only";
import { createSupabaseAdmin } from "./supabase/admin";
import { cleanSearch } from "./format";
import { memesByIds, profilesByIds } from "./data";

/*
 * Generation requests joined with everything they point at (chain, model, provider,
 * user, meme, LLM responses), so the admin pages can show names instead of UUIDs.
 */

type Row = Record<string, unknown>;

export type GenerationRequest = {
  id: string;
  userId: string | null;
  memeId: string | null;
  chainId: string | null;
  providerId: string | null;
  modelId: string | null;
  prompt: string;
  status: string;
  errorMessage: string | null;
  created: string | null;
  completed: string | null;
};

export type LlmResponse = {
  id: string;
  requestId: string;
  modelId: string | null;
  text: string | null;
  json: unknown;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number | null;
  created: string | null;
};

const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

const mapRequest = (r: Row): GenerationRequest => ({
  id: String(r.id),
  userId: str(r.user_id),
  memeId: str(r.meme_id),
  chainId: str(r.chain_id),
  providerId: str(r.provider_id),
  modelId: str(r.model_id),
  prompt: String(r.prompt ?? ""),
  status: String(r.status ?? ""),
  errorMessage: str(r.error_message),
  created: str(r.created_at),
  completed: str(r.completed_at),
});

const mapResponse = (r: Row): LlmResponse => ({
  id: String(r.id),
  requestId: String(r.request_id),
  modelId: str(r.model_id),
  text: str(r.response_text),
  json: r.response_json ?? null,
  inputTokens: num(r.input_tokens),
  outputTokens: num(r.output_tokens),
  latencyMs: num(r.latency_ms),
  created: str(r.created_at),
});

/** id -> name lookup for a small table (chains, models, providers). */
async function namesByIds(table: string, ids: (string | null)[]) {
  const unique = [...new Set(ids.filter((id): id is string => !!id))];
  const m = new Map<string, string>();
  if (unique.length === 0) return m;
  const { data, error } = await createSupabaseAdmin().from(table).select("id, name").in("id", unique);
  if (error) throw new Error(error.message);
  for (const r of (data ?? []) as unknown as Row[]) m.set(String(r.id), String(r.name ?? ""));
  return m;
}

async function responsesFor(requestIds: string[]) {
  const m = new Map<string, LlmResponse[]>();
  if (requestIds.length === 0) return m;
  const { data, error } = await createSupabaseAdmin()
    .from("llm_responses")
    .select("*")
    .in("request_id", requestIds)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  for (const r of ((data ?? []) as unknown as Row[]).map(mapResponse)) {
    m.set(r.requestId, [...(m.get(r.requestId) ?? []), r]);
  }
  return m;
}

async function withRelated(requests: GenerationRequest[]) {
  const [chains, models, providers, users, memes, responses] = await Promise.all([
    namesByIds("prompt_chains", requests.map((r) => r.chainId)),
    namesByIds("llm_models", requests.map((r) => r.modelId)),
    namesByIds("llm_providers", requests.map((r) => r.providerId)),
    profilesByIds(requests.map((r) => r.userId ?? "")),
    memesByIds(requests.map((r) => r.memeId ?? "")),
    responsesFor(requests.map((r) => r.id)),
  ]);
  return { chains, models, providers, users, memes, responses };
}

export async function listGenerationRequests(opts: {
  page: number;
  pageSize?: number;
  q?: string;
  status?: string;
  chainId?: string;
}) {
  const { page, pageSize = 25 } = opts;
  let query = createSupabaseAdmin().from("generation_requests").select("*", { count: "exact" });
  const q = cleanSearch(opts.q);
  if (q) query = query.or(`prompt.ilike.%${q}%,error_message.ilike.%${q}%`);
  if (opts.status) query = query.eq("status", opts.status);
  if (opts.chainId) query = query.eq("chain_id", opts.chainId);
  const { data, error, count } = await query
    .order("created_at", { ascending: false, nullsFirst: false })
    .range((page - 1) * pageSize, page * pageSize - 1);
  if (error) throw new Error(error.message);
  const rows = ((data ?? []) as unknown as Row[]).map(mapRequest);
  return { rows, count: count ?? 0, pageSize, related: await withRelated(rows) };
}

export async function getGenerationRequest(id: string) {
  const { data, error } = await createSupabaseAdmin().from("generation_requests").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const raw = data as unknown as Row;
  const request = mapRequest(raw);
  return { raw, request, related: await withRelated([request]) };
}
