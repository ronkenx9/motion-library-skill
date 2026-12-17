import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-24 text-center">
      <div className="font-display text-7xl text-sakura">NG</div>
      <p className="mt-4 text-mute">That cut didn&apos;t make it to air.</p>
      <Link href="/" className="btn btn-ghost mt-6">Back home</Link>
    </div>
  );
}
