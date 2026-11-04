import { redirect } from "next/navigation";

// Steps and mix are edited per chain on the combined prompt chains page.
export default function Page() {
  redirect("/admin/data/prompt-chains");
}
