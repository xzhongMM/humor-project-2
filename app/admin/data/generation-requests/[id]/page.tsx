import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSuperadmin } from "@/lib/auth";
import { getGenerationRequest } from "@/lib/generation";
import { displayName, fmtDateTime, fmtInt } from "@/lib/format";
import { PageHeader, RawRow, Thumb } from "@/components/ui";
import { StatusPill } from "../StatusPill";

function duration(start: string | null, end: string | null) {
  if (!start || !end) return "—";
  const ms = new Date(end).getTime() - new Date(start).getTime();
  return Number.isFinite(ms) && ms >= 0 ? `${(ms / 1000).toFixed(1)}s` : "—";
}

export default async function GenerationRequestPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSuperadmin();
  const { id } = await params;
  const found = await getGenerationRequest(id);
  if (!found) notFound();
  const { raw, request: r, related } = found;
  const meme = r.memeId ? related.memes.get(r.memeId) : undefined;
  const responses = related.responses.get(r.id) ?? [];

  return (
    <>
      <p className="small"><Link href="/admin/data/generation-requests">← All generation requests</Link></p>
      <PageHeader title="Generation request" sub={<>{fmtDateTime(r.created)} · <StatusPill status={r.status} /></>} />

      <section className="grid-2-1">
        <div className="col-stack">
          {r.errorMessage && (
            <div className="panel danger">
              <h2>Error</h2>
              <p className="mono small">{r.errorMessage}</p>
            </div>
          )}
          <div className="panel">
            <div className="panel-head">
              <h2>Output{responses.length > 1 ? `s (${responses.length})` : ""}</h2>
            </div>
            {responses.length === 0 && <p className="muted">The model returned nothing for this request.</p>}
            {responses.map((res) => (
              <div key={res.id} className="response">
                {res.text ? <p className="response-text">“{res.text}”</p> : <p className="muted">No text in this response.</p>}
                <div className="chain-facts small muted">
                  <span>{res.modelId ? related.models.get(res.modelId) ?? "unknown model" : "model not linked"}</span>
                  {res.inputTokens != null && <span>{fmtInt(res.inputTokens)} input tokens</span>}
                  {res.outputTokens != null && <span>{fmtInt(res.outputTokens)} output tokens</span>}
                  {res.latencyMs != null && <span>{(res.latencyMs / 1000).toFixed(2)}s latency</span>}
                </div>
                {res.json != null && (
                  <details>
                    <summary className="small">Raw model response (JSON)</summary>
                    <pre className="prompt-block">{JSON.stringify(res.json, null, 2)}</pre>
                  </details>
                )}
              </div>
            ))}
          </div>
          <div className="panel">
            <div className="panel-head">
              <h2>Prompt sent</h2>
              <span className="muted small">{fmtInt(r.prompt.length)} characters</span>
            </div>
            <pre className="prompt-block">{r.prompt || "—"}</pre>
          </div>
        </div>

        <div className="col-stack">
          {meme && (
            <div className="panel preview">
              <Thumb url={meme.imageUrl} size={260} />
              <p className="small">{meme.vibe}</p>
              <Link className="btn small" href={`/admin/memes/${meme.id}`}>Open meme →</Link>
            </div>
          )}
          <div className="panel">
            <h2>Details</h2>
            <dl className="facts-list small">
              <dt>Chain</dt>
              <dd>{r.chainId ? <Link href={`/admin/data/prompt-chains/${r.chainId}`}>{related.chains.get(r.chainId) ?? "unknown chain"}</Link> : "—"}</dd>
              <dt>Model</dt>
              <dd>{r.modelId ? related.models.get(r.modelId) ?? "unknown model" : meme?.model || "—"}</dd>
              <dt>Provider</dt>
              <dd>{r.providerId ? related.providers.get(r.providerId) ?? "unknown provider" : "—"}</dd>
              <dt>User</dt>
              <dd>{r.userId ? <Link href={`/admin/users/${r.userId}`}>{displayName(related.users.get(r.userId), r.userId)}</Link> : "Daily bot"}</dd>
              <dt>Meme</dt>
              <dd>{r.memeId ? meme ? <Link href={`/admin/memes/${r.memeId}`}>{meme.vibe || "open"}</Link> : <span className="muted">deleted</span> : "—"}</dd>
              <dt>Started</dt>
              <dd>{fmtDateTime(r.created)}</dd>
              <dt>Completed</dt>
              <dd>{fmtDateTime(r.completed)}</dd>
              <dt>Duration</dt>
              <dd>{duration(r.created, r.completed)}</dd>
            </dl>
          </div>
        </div>
      </section>

      <details className="panel">
        <summary><strong>Raw row</strong></summary>
        <RawRow row={raw} />
      </details>
    </>
  );
}
