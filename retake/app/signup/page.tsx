import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { signupAction } from "@/lib/actions";

export default async function Signup({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next = "/me" } = await searchParams;
  return (
    <div className="mx-auto max-w-md">
      <div className="kicker mb-2">はじめまして · Join</div>
      <h1 className="font-display text-4xl">Create your account</h1>
      <p className="mt-2 text-mute">Request, back and bid from one account.</p>
      <ActionForm action={signupAction} hidden={{ next }} submit="Create account" className="panel mt-6 p-5">
        <label className="block"><span className="label">Name</span><input name="name" className="field" required /></label>
        <label className="block"><span className="label">Handle</span><input name="handle" className="field" placeholder="sakuga_fan" required /></label>
        <label className="block"><span className="label">Email</span><input name="email" type="email" className="field" required /></label>
        <label className="block"><span className="label">Password</span><input name="password" type="password" minLength={8} className="field" required /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="creator" className="accent-sakura" /> I&apos;m an AI animator and want to bid on jobs</label>
      </ActionForm>
      <p className="mt-4 text-sm text-mute">Have an account? <Link href="/login" className="text-cyan underline">Log in</Link></p>
    </div>
  );
}
