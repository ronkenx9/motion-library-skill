import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { reportAction } from "@/lib/actions";
import { currentUser } from "@/lib/auth";
import { getRequestDetail } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  const r = getRequestDetail(Number(id));
  if (!r) notFound();
  return (
    <div className="mx-auto max-w-xl">
      <Link href={`/requests/${r.id}`} className="text-sm text-mute hover:text-paper">← {r.headline}</Link>
      <h1 className="mt-4 font-display text-3xl">Report or request takedown</h1>
      <p className="mt-2 text-sm text-mute">
        Rights holders: choose “Copyright / DMCA” and include your contact and the work you represent. We review every report; on takedown all backers are refunded.
      </p>
      <ActionForm action={reportAction} hidden={{ requestId: r.id }} submit="Send report" className="panel mt-6 p-5">
        <label className="block">
          <span className="label">Reason</span>
          <select name="reason" className="field" required defaultValue="copyright">
            <option value="copyright">Copyright / DMCA takedown</option>
            <option value="harassment">Harassment of staff or creators</option>
            <option value="nsfw">Sexual or graphic content</option>
            <option value="spam">Spam or scam</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="block">
          <span className="label">Details</span>
          <textarea name="details" rows={4} className="field" placeholder="What should we know?" />
        </label>
        <label className="block">
          <span className="label">Contact email</span>
          <input name="contact" type="email" className="field" defaultValue={user?.email ?? ""} placeholder="you@studio.com" />
        </label>
      </ActionForm>
    </div>
  );
}
