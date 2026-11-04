import Link from "next/link";
import { requireSuperadmin } from "@/lib/auth";
import { listGenerationRequests } from "@/lib/generation";
import { listChains } from "@/lib/prompt-chains";
import { displayName, fmtDateTime, pageNum } from "@/lib/format";
import { Flash, PageHeader, Pagination, Thumb } from "@/components/ui";
import { StatusPill } from "./StatusPill";

const STATUSES = ["succeeded", "failed", "pending"];
const clip = (s: string | null | undefined, n: number) => (!s ? "" : s.length > n ? s.slice(0, n).trimEnd() + "…" : s);

export default async function GenerationRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; q?: string; status?: string; chain?: string; error?: string }>;
}) {
  await requireSuperadmin();
  const sp = await searchParams;
  const page = pageNum(sp.page);
  const status = STATUSES.includes(sp.status ?? "") ? sp.status : undefined;
  const chainId = /^[0-9a-f-]{36}$/i.test(sp.chain ?? "") ? sp.chain : undefined;
  const [{ rows, count, pageSize, related }, chains] = await Promise.all([
    listGenerationRequests({ page, q: sp.q, status, chainId }),
    listChains(),
  ]);

  return (
    <>
      <PageHeader title="Generation requests" sub="Every caption generation: the exact prompt sent and what the model returned. Click a row for details." />
      <Flash error={sp.error} />
      <form className="toolbar" method="get">
        <input name="q" defaultValue={sp.q} placeholder="Search prompts and errors…" />
        <select name="status" defaultValue={status ?? ""}>
          <option value="">Any status</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select name="chain" defaultValue={chainId ?? ""}>
          <option value="">Any chain</option>
          {chains.map(({ chain }) => <option key={chain.id} value={chain.id}>{chain.name}</option>)}
        </select>
        <button className="btn">Filter</button>
        {(sp.q || status || chainId) && <Link className="btn ghost" href="/admin/data/generation-requests">Clear</Link>}
      </form>
      <div className="panel flush">
        <table>
          <thead>
            <tr>
              <th style={{ width: 64 }}>Meme</th>
              <th>Output / prompt</th>
              <th style={{ width: 100 }}>Status</th>
              <th style={{ width: 190 }}>Chain · model</th>
              <th style={{ width: 150 }}>User</th>
              <th style={{ width: 160 }}>When</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const href = `/admin/data/generation-requests/${r.id}`;
              const meme = r.memeId ? related.memes.get(r.memeId) : undefined;
              const output = related.responses.get(r.id)?.[0]?.text;
              return (
                <tr key={r.id}>
                  <td><Link href={href} aria-label="Open request"><Thumb url={meme?.imageUrl} size={48} /></Link></td>
                  <td>
                    <Link href={href} className="row-link">
                      <span className="caption-text">
                        {output ? `“${output}”` : <span className="muted">{r.errorMessage ? clip(r.errorMessage, 120) : "No output recorded"}</span>}
                      </span>
                      <span className="muted small">{clip(r.prompt, 140)}</span>
                    </Link>
                  </td>
                  <td><StatusPill status={r.status} /></td>
                  <td className="small">
                    {r.chainId ? <Link href={`/admin/data/prompt-chains/${r.chainId}`}>{related.chains.get(r.chainId) ?? "unknown chain"}</Link> : <span className="muted">no chain</span>}
                    <span className="muted small" style={{ display: "block" }}>{r.modelId ? related.models.get(r.modelId) ?? "unknown model" : meme?.model || "no model"}</span>
                  </td>
                  <td className="small">
                    {r.userId ? <Link href={`/admin/users/${r.userId}`}>{displayName(related.users.get(r.userId), r.userId)}</Link> : <span className="muted">bot</span>}
                  </td>
                  <td className="small"><Link href={href}>{fmtDateTime(r.created)}</Link></td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={6} className="muted center">No generation requests found.</td></tr>}
          </tbody>
        </table>
      </div>
      <Pagination page={page} pageSize={pageSize} count={count} basePath="/admin/data/generation-requests" params={{ q: sp.q, status, chain: chainId }} />
    </>
  );
}
