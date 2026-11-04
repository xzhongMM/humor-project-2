export function StatusPill({ status }: { status: string }) {
  const tone = status === "succeeded" ? "pill up" : status === "failed" ? "pill down" : "pill";
  return <span className={tone}>{status || "unknown"}</span>;
}
