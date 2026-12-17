import Link from "next/link";
import { Avatar, Money, SectionTitle, Stars } from "@/components/ui";
import { currentUser } from "@/lib/auth";
import { listCreators } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function Creators() {
  await currentUser();
  const creators = listCreators();
  return (
    <div>
      <SectionTitle kicker="クリエイター · Creators" title="The people who do the retakes" />
      <div className="panel overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-xs uppercase tracking-wider text-mute">
            <tr>
              <th className="p-4">Creator</th>
              <th className="hidden p-4 md:table-cell">Speciality</th>
              <th className="p-4">Rating</th>
              <th className="p-4 text-right">Jobs</th>
              <th className="hidden p-4 text-right sm:table-cell">Earned here</th>
            </tr>
          </thead>
          <tbody>
            {creators.map((c) => (
              <tr key={c.id} className="border-b border-line/60 last:border-0 hover:bg-white/[0.03]">
                <td className="p-4">
                  <Link href={`/creators/${c.handle}`} className="flex items-center gap-3 font-bold hover:text-cyan">
                    <Avatar name={c.name} hue={c.hue} size={36} />
                    <span>{c.name}<span className="block text-xs font-normal text-mute">@{c.handle} · {c.portfolio} in portfolio</span></span>
                  </Link>
                </td>
                <td className="hidden p-4 text-mute md:table-cell">{c.headline}</td>
                <td className="p-4"><Stars value={c.rating_count ? c.rating_sum / c.rating_count : null} count={c.rating_count} /></td>
                <td className="p-4 text-right font-mono">{c.completed_jobs}</td>
                <td className="hidden p-4 text-right sm:table-cell"><Money cents={c.earned_cents} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
