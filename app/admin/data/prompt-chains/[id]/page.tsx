import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSuperadmin } from "@/lib/auth";
import { getChain } from "@/lib/prompt-chains";
import { listGenerationRequests } from "@/lib/generation";
import { fmtDateTime, fmtInt } from "@/lib/format";
import { Flash, PageHeader } from "@/components/ui";
import ConfirmButton from "@/app/admin/captions/ConfirmButton";
import { StatusPill } from "../../generation-requests/StatusPill";
import {
  addMixAction,
  addStepAction,
  deleteChainAction,
  deleteStepAction,
  moveStepAction,
  removeMixAction,
  saveMixWeightsAction,
  updateChainAction,
  updateStepAction,
} from "../actions";

export default async function PromptChainPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  await requireSuperadmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const found = await getChain(id);
  if (!found) notFound();
  const { chain, steps, mix, terms } = found;
  const recent = await listGenerationRequests({ page: 1, pageSize: 5, chainId: id });

  const totalWeight = mix.reduce((sum, m) => sum + m.weight, 0);
  const unusedTerms = terms.filter((t) => !mix.some((m) => m.termId === t.id));

  return (
    <>
      <p className="small"><Link href="/admin/data/prompt-chains">← All prompt chains</Link></p>
      <PageHeader
        title={chain.name}
        sub={
          <>
            {chain.active ? "Active" : "Inactive"} · {steps.length} steps · {mix.length} terms ·{" "}
            <Link href={`/admin/data/generation-requests?chain=${id}`}>{fmtInt(recent.count)} generation requests</Link>
          </>
        }
      />
      <Flash saved={sp.saved} error={sp.error} />

      <section className="grid-2-1">
        <div className="panel">
          <h2>Settings</h2>
          <form action={updateChainAction.bind(null, id)} className="form">
            <label><span>Name</span><input name="name" defaultValue={chain.name} required /></label>
            <label><span>Description</span><textarea name="description" rows={3} defaultValue={chain.description ?? ""} /></label>
            <label className="check"><input type="checkbox" name="active" defaultChecked={chain.active} /><span>Active</span></label>
            <div className="row gap-sm"><button className="btn primary">Save settings</button></div>
          </form>
        </div>
        <div className="panel danger">
          <h2>Delete chain</h2>
          <p className="small muted">
            Deletes the chain with its steps and mix. Chains already used by generation requests or examples can&apos;t be
            deleted. Uncheck Active instead.
          </p>
          <form action={deleteChainAction.bind(null, id)}>
            <ConfirmButton className="btn danger" message={`Delete "${chain.name}" with all its steps and mix entries?`}>
              Delete chain
            </ConfirmButton>
          </form>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Steps</h2>
          <span className="muted small">Sent to the model in this order. {"{curly}"} parts are filled in by the main site.</span>
        </div>
        <div className="step-list">
          {steps.map((step, i) => (
            <form key={step.id} action={updateStepAction.bind(null, id, step.id)} className="step-card form">
              <div className="step-head">
                <span className="step-num">{i + 1}</span>
                <input name="name" defaultValue={step.name} required aria-label="Step name" className="grow" />
                <label className="check small"><input type="checkbox" name="required" defaultChecked={step.required} /><span>Required</span></label>
              </div>
              <textarea name="instruction" defaultValue={step.instruction} rows={Math.min(8, Math.max(2, Math.ceil(step.instruction.length / 90)))} required aria-label="Instruction" />
              <div className="row gap-sm">
                <button className="btn primary small">Save step</button>
                <button className="btn ghost small" formAction={moveStepAction.bind(null, id, step.id, "up")} formNoValidate disabled={i === 0}>↑ Move up</button>
                <button className="btn ghost small" formAction={moveStepAction.bind(null, id, step.id, "down")} formNoValidate disabled={i === steps.length - 1}>↓ Move down</button>
                <span className="grow" />
                <ConfirmButton className="btn ghost small" formAction={deleteStepAction.bind(null, id, step.id)} message={`Delete step "${step.name}"?`}>
                  Delete
                </ConfirmButton>
              </div>
            </form>
          ))}
          {steps.length === 0 && <p className="muted">No steps yet.</p>}
        </div>
        <form action={addStepAction.bind(null, id)} className="step-card form new-step">
          <strong>Add a step</strong>
          <div className="step-head">
            <span className="step-num">{steps.length + 1}</span>
            <input name="name" placeholder="Step name, e.g. Rules" required className="grow" />
            <label className="check small"><input type="checkbox" name="required" defaultChecked /><span>Required</span></label>
          </div>
          <textarea name="instruction" rows={3} placeholder="Instruction text sent to the model" required />
          <div className="row gap-sm"><button className="btn small">+ Add step</button></div>
        </form>
      </section>

      <section className="grid-2">
        <div className="panel">
          <div className="panel-head">
            <h2>Term mix</h2>
            <Link className="small" href="/admin/data/terms">Manage terms →</Link>
          </div>
          <p className="muted small">Which terms (vibes) this chain uses and how often. Share = weight ÷ total weight.</p>
          {mix.length > 0 ? (
            <form action={saveMixWeightsAction.bind(null, id)}>
              <table>
                <thead><tr><th>Term</th><th style={{ width: 100 }}>Weight</th><th style={{ width: 120 }}>Share</th><th style={{ width: 70 }} /></tr></thead>
                <tbody>
                  {mix.map((m) => {
                    const share = totalWeight > 0 ? m.weight / totalWeight : 0;
                    return (
                      <tr key={m.id}>
                        <td>
                          <span className="caption-text">
                            {m.term?.name ?? "Missing term"}
                            {m.term && !m.term.active && <span className="pill small"> inactive</span>}
                          </span>
                          {m.term?.description && <span className="muted small">{m.term.description}</span>}
                        </td>
                        <td><input name={`weight:${m.id}`} type="number" min={0} step="any" defaultValue={m.weight} className="weight-input" required /></td>
                        <td>
                          <span className="small">{Math.round(share * 100)}%</span>
                          <div className="hbar-track"><div className="hbar-fill" style={{ width: `${share * 100}%` }} /></div>
                        </td>
                        <td>
                          <ConfirmButton className="btn ghost small" formAction={removeMixAction.bind(null, id, m.id)} message={`Remove "${m.term?.name ?? "this term"}" from the mix?`}>
                            Remove
                          </ConfirmButton>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="row gap-sm" style={{ marginTop: 12 }}><button className="btn primary small">Save weights</button></div>
            </form>
          ) : <p className="muted">No terms in this chain&apos;s mix yet.</p>}

          {unusedTerms.length > 0 && (
            <form action={addMixAction.bind(null, id)} className="toolbar" style={{ marginTop: 16, marginBottom: 0 }}>
              <select name="term_id" required defaultValue="">
                <option value="" disabled>Add a term…</option>
                {unusedTerms.map((t) => <option key={t.id} value={t.id}>{t.name}{t.active ? "" : " (inactive)"}</option>)}
              </select>
              <input name="weight" type="number" min={0} step="any" defaultValue={1} className="weight-input" aria-label="Weight" required />
              <button className="btn small">+ Add</button>
            </form>
          )}
        </div>

        <div className="panel">
          <h2>Prompt preview</h2>
          <p className="muted small">The steps joined in order, before the main site fills in the {"{placeholders}"}.</p>
          {steps.length > 0 ? (
            <pre className="prompt-block">{steps.map((s) => s.instruction).join("\n\n")}</pre>
          ) : <p className="muted">Add steps to see the prompt.</p>}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Recent generation requests</h2>
          <Link className="small" href={`/admin/data/generation-requests?chain=${id}`}>See all →</Link>
        </div>
        {recent.rows.length > 0 ? (
          <div className="panel flush">
            <table>
              <thead><tr><th style={{ width: 170 }}>When</th><th style={{ width: 100 }}>Status</th><th>Output</th></tr></thead>
              <tbody>
                {recent.rows.map((r) => {
                  const output = recent.related.responses.get(r.id)?.[0]?.text;
                  return (
                    <tr key={r.id}>
                      <td className="small"><Link href={`/admin/data/generation-requests/${r.id}`}>{fmtDateTime(r.created)}</Link></td>
                      <td><StatusPill status={r.status} /></td>
                      <td className="small">{output ?? <span className="muted">{r.errorMessage ?? "no output"}</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="muted">No requests have used this chain yet.</p>}
      </section>
    </>
  );
}
