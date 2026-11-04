import Link from "next/link";
import { requireSuperadmin } from "@/lib/auth";
import { listChains } from "@/lib/prompt-chains";
import { fmtDateTime, fmtInt } from "@/lib/format";
import { Flash, PageHeader } from "@/components/ui";
import { createChainAction } from "./actions";

export default async function PromptChainsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  await requireSuperadmin();
  const sp = await searchParams;
  const chains = await listChains();

  return (
    <>
      <PageHeader
        title="Prompt chains"
        sub="Each chain is the prompt sent to the model, built from ordered steps, plus the mix of terms (vibes) it can use."
      />
      <Flash saved={sp.saved} error={sp.error} />

      <div className="chain-grid">
        {chains.map(({ chain, steps, mix, requestCount }) => {
          const total = mix.reduce((sum, m) => sum + m.weight, 0);
          return (
            <Link key={chain.id} href={`/admin/data/prompt-chains/${chain.id}`} className="panel chain-card">
              <div className="panel-head">
                <h2>{chain.name}</h2>
                {chain.active ? <span className="pill up">active</span> : <span className="pill">inactive</span>}
              </div>
              {chain.description && <p className="muted small">{chain.description}</p>}
              <div className="chain-facts small">
                <span><strong>{steps.length}</strong> step{steps.length === 1 ? "" : "s"}</span>
                <span><strong>{mix.length}</strong> term{mix.length === 1 ? "" : "s"}</span>
                <span><strong>{fmtInt(requestCount)}</strong> request{requestCount === 1 ? "" : "s"}</span>
              </div>
              {steps.length > 0 && (
                <ol className="step-names small">
                  {steps.map((s) => (
                    <li key={s.id}>
                      {s.name}
                      {!s.required && <span className="muted"> (optional)</span>}
                    </li>
                  ))}
                </ol>
              )}
              {mix.length > 0 && (
                <div className="term-chips">
                  {mix.map((m) => (
                    <span key={m.id} className="chip small" title={m.term?.description ?? undefined}>
                      {m.term?.name ?? "missing term"}
                      {total > 0 && <span className="muted"> {Math.round((m.weight / total) * 100)}%</span>}
                    </span>
                  ))}
                </div>
              )}
              <span className="muted small">Updated {fmtDateTime(chain.updated)} · Edit →</span>
            </Link>
          );
        })}
        {chains.length === 0 && <p className="muted">No prompt chains yet. Create one below.</p>}
      </div>

      <section className="panel">
        <h2>New prompt chain</h2>
        <form action={createChainAction} className="form">
          <label><span>Name</span><input name="name" required /></label>
          <label><span>Description</span><textarea name="description" rows={2} /></label>
          <label className="check"><input type="checkbox" name="active" defaultChecked /><span>Active</span></label>
          <div className="row gap-sm"><button className="btn primary">Create chain</button></div>
        </form>
      </section>
    </>
  );
}
