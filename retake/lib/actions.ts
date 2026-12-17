"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { currentUser, endSession, hashPassword, requireUser, startSession, verifyPassword } from "./auth";
import { one, run } from "./db";
import {
  MarketError,
  acceptDelivery,
  addPortfolioItem,
  createRequest,
  dismissReport,
  openDispute,
  placeBid,
  pledge,
  reportRequest,
  resolveDispute,
  selectWinner,
  setCreatorMode,
  submitDelivery,
  sweepExpired,
  takeDown,
  toggleBidVote,
} from "./market";
import { parseDollarsToCents } from "./money";

export type FormState = { error?: string; ok?: string } | undefined;

const str = (f: FormData, k: string) => String(f.get(k) ?? "");
const int = (f: FormData, k: string) => Number.parseInt(str(f, k), 10);

async function guard(fn: () => Promise<FormState | void> | FormState | void): Promise<FormState> {
  try {
    return (await fn()) ?? { ok: "Done." };
  } catch (err) {
    if (err instanceof MarketError) return { error: err.message };
    throw err;
  }
}

function safeNext(next: string) {
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export async function loginAction(_: FormState, form: FormData): Promise<FormState> {
  const email = str(form, "email").trim().toLowerCase();
  const user = one<{ id: number; password_hash: string }>("SELECT id, password_hash FROM users WHERE email = ? OR handle = ?", email, email);
  if (!user || !verifyPassword(str(form, "password"), user.password_hash)) return { error: "Wrong email or password." };
  await startSession(user.id);
  redirect(safeNext(str(form, "next") || "/"));
}

export async function demoLoginAction(form: FormData) {
  const user = one<{ id: number }>("SELECT id FROM users WHERE handle = ? AND email LIKE '%@retake.demo'", str(form, "handle"));
  if (!user) return;
  await startSession(user.id);
  redirect(safeNext(str(form, "next") || "/"));
}

export async function signupAction(_: FormState, form: FormData): Promise<FormState> {
  const name = str(form, "name").trim();
  const email = str(form, "email").trim().toLowerCase();
  const handle = str(form, "handle").trim().toLowerCase();
  const password = str(form, "password");
  if (!name || !email.includes("@")) return { error: "Name and a valid email are required." };
  if (!/^[a-z0-9_.]{3,20}$/.test(handle)) return { error: "Handle: 3–20 letters, numbers, _ or ." };
  if (password.length < 8) return { error: "Password must be at least 8 characters." };
  if (one("SELECT 1 FROM users WHERE email = ? OR handle = ?", email, handle)) return { error: "That email or handle is taken." };
  const creator = form.get("creator") === "on";
  const { id } = run(
    "INSERT INTO users (email, name, handle, password_hash, hue, is_creator) VALUES (?, ?, ?, ?, ?, ?)",
    email, name, handle, hashPassword(password), Math.floor(Math.random() * 360), creator ? 1 : 0,
  );
  await startSession(id);
  redirect(safeNext(str(form, "next") || "/me"));
}

export async function logoutAction() {
  await endSession();
  redirect("/");
}

export async function createRequestAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/requests/new");
  let id = 0;
  const res = await guard(() => {
    id = createRequest(user.id, {
      headline: str(form, "headline"),
      animeTitle: str(form, "animeTitle"),
      episode: str(form, "episode"),
      timestamp: str(form, "timestamp"),
      sourceUrl: str(form, "sourceUrl"),
      problem: str(form, "problem"),
      vision: str(form, "vision"),
      goalCents: parseDollarsToCents(str(form, "goal")),
      deadline: str(form, "deadline"),
      references: str(form, "references").split(/\s+/),
    });
  });
  if (res?.error) return res;
  redirect(`/requests/${id}?posted=1`);
}

export async function pledgeAction(_: FormState, form: FormData): Promise<FormState> {
  const requestId = int(form, "requestId");
  const user = await requireUser(`/requests/${requestId}`);
  return guard(async () => {
    const cents = parseDollarsToCents(str(form, "amount"));
    await pledge(user.id, requestId, cents);
    revalidatePath(`/requests/${requestId}`);
    return { ok: "Pledge held in escrow. You're only charged if a redo is accepted." };
  });
}

export async function bidAction(_: FormState, form: FormData): Promise<FormState> {
  const requestId = int(form, "requestId");
  const user = await requireUser(`/requests/${requestId}`);
  return guard(() => {
    placeBid(user.id, requestId, {
      priceCents: parseDollarsToCents(str(form, "price")),
      turnaroundDays: int(form, "turnaround"),
      pitch: str(form, "pitch"),
      testFrameUrl: str(form, "testFrameUrl"),
    });
    revalidatePath(`/requests/${requestId}`);
    return { ok: "Bid placed. You can update it until a winner is picked." };
  });
}

export async function voteAction(form: FormData) {
  const requestId = int(form, "requestId");
  const user = await requireUser(`/requests/${requestId}`);
  try {
    toggleBidVote(user.id, int(form, "bidId"));
  } catch (err) {
    if (!(err instanceof MarketError)) throw err;
    redirect(`/requests/${requestId}?error=${encodeURIComponent(err.message)}#bids`);
  }
  revalidatePath(`/requests/${requestId}`);
}

export async function selectWinnerAction(_: FormState, form: FormData): Promise<FormState> {
  const requestId = int(form, "requestId");
  const user = await requireUser(`/requests/${requestId}`);
  return guard(() => {
    selectWinner(user.id, requestId, int(form, "bidId"));
    revalidatePath(`/requests/${requestId}`);
    return { ok: "Creator appointed." };
  });
}

export async function deliverAction(_: FormState, form: FormData): Promise<FormState> {
  const requestId = int(form, "requestId");
  const user = await requireUser(`/requests/${requestId}`);
  return guard(() => {
    submitDelivery(user.id, requestId, str(form, "videoUrl"), str(form, "notes"));
    revalidatePath(`/requests/${requestId}`);
    return { ok: "Delivered. The requester has been asked to review." };
  });
}

export async function acceptAction(_: FormState, form: FormData): Promise<FormState> {
  const requestId = int(form, "requestId");
  const user = await requireUser(`/requests/${requestId}`);
  return guard(async () => {
    await acceptDelivery(user.id, requestId, int(form, "rating"), str(form, "review"));
    revalidatePath(`/requests/${requestId}`);
    return { ok: "Accepted. Escrow released to the creator." };
  });
}

export async function disputeAction(_: FormState, form: FormData): Promise<FormState> {
  const requestId = int(form, "requestId");
  const user = await requireUser(`/requests/${requestId}`);
  return guard(() => {
    openDispute(user.id, requestId, str(form, "reason"));
    revalidatePath(`/requests/${requestId}`);
    return { ok: "Dispute opened. Funds stay in escrow until Trust & Safety rules." };
  });
}

export async function reportAction(_: FormState, form: FormData): Promise<FormState> {
  const requestId = int(form, "requestId");
  const user = await currentUser();
  return guard(() => {
    reportRequest(user?.id ?? null, requestId, str(form, "reason"), str(form, "details"), str(form, "contact"));
    return { ok: "Report received. Trust & Safety reviews every report; copyright notices are handled within 24 hours." };
  });
}

export async function creatorModeAction(form: FormData) {
  const user = await requireUser("/me");
  setCreatorMode(user.id, form.get("on") === "1", str(form, "headline"));
  revalidatePath("/me");
}

export async function portfolioAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/me");
  return guard(() => {
    addPortfolioItem(user.id, {
      title: str(form, "title"),
      animeTitle: str(form, "animeTitle"),
      beforeUrl: str(form, "beforeUrl"),
      afterUrl: str(form, "afterUrl"),
    });
    revalidatePath("/me");
    return { ok: "Added to your portfolio." };
  });
}

async function requireAdmin() {
  const user = await requireUser("/admin");
  if (!user.is_admin) redirect("/");
  return user;
}

export async function resolveDisputeAction(form: FormData) {
  const admin = await requireAdmin();
  await resolveDispute(admin.id, int(form, "disputeId"), str(form, "outcome") === "release" ? "release" : "refund", str(form, "note"));
  revalidatePath("/admin");
}

export async function takeDownAction(form: FormData) {
  const admin = await requireAdmin();
  await takeDown(admin.id, int(form, "requestId"), str(form, "reason"));
  revalidatePath("/admin");
}

export async function dismissReportAction(form: FormData) {
  const admin = await requireAdmin();
  dismissReport(admin.id, int(form, "reportId"));
  revalidatePath("/admin");
}

export async function sweepAction() {
  await requireAdmin();
  await sweepExpired();
  revalidatePath("/admin");
}
