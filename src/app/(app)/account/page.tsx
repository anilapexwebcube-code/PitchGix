import { Suspense } from "react";
import { desc, eq } from "drizzle-orm";
import QRCode from "qrcode";
import { db, t } from "@/db";
import { requireUser } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { getSettings } from "@/lib/settings";
import { otpauthUri } from "@/lib/totp";
import { ActionForm, InlineAction, SubmitButton } from "@/components/forms";
import { Badge, Card, Field, Input, Notice, PageHeader, PanelSkeleton, Table, Td, Th, fmtDate } from "@/components/ui";
import { CodesForm } from "./codes-form";
import {
  cancelTwoStep, changePassword, confirmTwoStep, updateProfile, disableTwoStep, newRecoveryCodesAction, signOutDevice, signOutOthers, startTwoStep,
} from "./actions";

export const metadata = { title: "Profile and security" };

/** "Chrome on Windows" from a user-agent string (good enough to recognise your own devices). */
function device(ua: string | null) {
  if (!ua) return "Unknown device";
  const b = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const o = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return o ? `${b} on ${o}` : b;
}

const codeInput = (
  <Field label="6-digit code from the app">
    <Input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required className="w-40 font-mono tracking-widest" />
  </Field>
);

async function TwoStep({ userId, email }: { userId: string; email: string }) {
  const [row, s] = await Promise.all([db.query.users.findFirst({ where: eq(t.users.id, userId) }), getSettings()]);
  if (!row) return null;

  if (row.totpEnabledAt) {
    return (
      <Card title="Two-step sign-in" actions={<Badge tone="green">On</Badge>}
        description={`Since ${fmtDate(row.totpEnabledAt)}. Sign-in asks for a code from your authenticator app after the password.`}>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div>
            <p className="text-sm font-medium text-slate-800">Recovery codes</p>
            <p className="mb-3 text-xs text-slate-500">{row.recoveryCodes.length} of 10 unused. Making new ones cancels the old ones.</p>
            <CodesForm action={newRecoveryCodesAction} submitLabel="Make new recovery codes">{codeInput}</CodesForm>
          </div>
          <div>
            <p className="text-sm font-medium text-slate-800">Turn off</p>
            {s.require2fa
              ? <p className="mt-1 text-xs text-slate-500">Your workspace requires two-step sign-in for everyone.</p>
              : (
                <ActionForm action={disableTwoStep} className="mt-2 space-y-3"
                  confirm={{ title: "Turn off two-step sign-in?", message: "Then only your password protects this account and every mailbox in it.", confirmLabel: "Turn off", tone: "danger" }}>
                  <Field label="Current password"><Input name="password" type="password" autoComplete="current-password" required className="sm:w-64" /></Field>
                  {codeInput}
                  <SubmitButton variant="danger">Turn off two-step sign-in</SubmitButton>
                </ActionForm>
              )}
          </div>
        </div>
      </Card>
    );
  }

  if (row.totpPendingEnc) {
    const secret = decrypt(row.totpPendingEnc);
    const uri = otpauthUri(secret, email, s.appName || "PitchGix");
    const svg = await QRCode.toString(uri, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0f172a", light: "#ffffff" } });
    return (
      <Card title="Set up two-step sign-in" actions={<InlineAction action={cancelTwoStep} label="Cancel" variant="ghost" />}>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-[200px_1fr]">
          {/* generated here from our own data (no user input in it) */}
          <div className="size-48 rounded-lg border border-slate-200 p-1" role="img" aria-label="QR code for the authenticator app" dangerouslySetInnerHTML={{ __html: svg }} />
          <div className="space-y-4 text-sm text-slate-700">
            <ol className="list-decimal space-y-1 pl-5">
              <li>Open an authenticator app on your phone: Google Authenticator, Microsoft Authenticator, Authy or 1Password.</li>
              <li>Add an account and scan this QR code.</li>
              <li>Type the 6-digit code it shows.</li>
            </ol>
            <p className="text-xs text-slate-500">Can&apos;t scan? Enter this key instead: <code className="select-all break-all rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-800">{secret.match(/.{1,4}/g)?.join(" ")}</code></p>
            <CodesForm action={confirmTwoStep} submitLabel="Turn on">{codeInput}</CodesForm>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card title="Two-step sign-in" actions={<Badge tone="gray">Off</Badge>}>
      <p className="mb-4 max-w-2xl text-sm text-slate-600">
        A stolen or guessed password alone is then not enough: sign-in also asks for a 6-digit code from an app on your phone.
        Strongly recommended, because this account can send email from every connected mailbox.
      </p>
      <InlineAction action={startTwoStep} label="Set up two-step sign-in" variant="primary" />
    </Card>
  );
}

async function Devices({ userId, current }: { userId: string; current: string }) {
  const rows = await db.select().from(t.sessions).where(eq(t.sessions.userId, userId)).orderBy(desc(t.sessions.lastSeenAt));
  return (
    <Card title="Signed-in devices" description="Sessions end after 24 hours without use, and after 7 days in any case."
      actions={rows.length > 1 ? <InlineAction action={signOutOthers} label="Sign out all other devices" variant="danger"
        confirm={{ title: "Sign out all other devices?", message: "Every other browser signed in to this account has to sign in again.", confirmLabel: "Sign out others", tone: "danger" }} /> : undefined}
      padded={false}>
      <Table>
        <thead><tr><Th>Device</Th><Th>IP address</Th><Th>Last active</Th><Th>Signed in</Th><Th /></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <Td><span className="font-medium text-slate-900 mr-2">{device(r.userAgent)}</span>{r.id === current && <Badge tone="green">this device</Badge>}</Td>
              <Td className="font-mono text-xs">{r.ip || "-"}</Td>
              <Td className="text-xs">{fmtDate(r.lastSeenAt)}</Td>
              <Td className="text-xs">{fmtDate(r.createdAt)}</Td>
              <Td className="text-right">{r.id !== current && <InlineAction action={signOutDevice} fields={{ id: r.id }} label="Sign out" variant="ghost" confirm={{ title: "Sign out this device?", message: "That browser has to sign in again with the password and two-step code.", confirmLabel: "Sign out device", tone: "danger" }} />}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Card>
  );
}

async function Body({ required }: { required: boolean }) {
  const u = await requireUser({ allowNo2fa: true });
  return (
    <div className="space-y-6">
      {required && !u.totpEnabled && (
        <Notice tone="amber">Your workspace requires two-step sign-in. Set it up below to continue using PitchGix.</Notice>
      )}
      <Card title="Profile" description="Your name is shown to your team on issues, notes and the top bar.">
        <ActionForm action={updateProfile} className="space-y-3">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Name"><Input name="name" required maxLength={80} defaultValue={u.name} autoComplete="name" /></Field>
            <Field label="Email" hint="Ask an admin to change the sign-in email."><Input value={u.email} readOnly disabled /></Field>
            <Field label="Role"><Input value={u.role === "admin" ? "Admin" : u.teamName ? `${u.teamName} team` : "No team yet"} readOnly disabled /></Field>
          </div>
          <SubmitButton variant="secondary">Save profile</SubmitButton>
        </ActionForm>
      </Card>
      <TwoStep userId={u.id} email={u.email} />
      <Card title="Password">
        <ActionForm action={changePassword} resetOnSuccess className="space-y-3">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Current password"><Input name="current" type="password" autoComplete="current-password" required /></Field>
            <Field label="New password"><Input name="next" type="password" autoComplete="new-password" required minLength={12} maxLength={128} /></Field>
            <Field label="Repeat new password"><Input name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={128} /></Field>
          </div>
          <p className="text-xs text-slate-500">12+ characters; a phrase of a few words works well. Your other devices and browser extensions are signed out when you change it.</p>
          <SubmitButton variant="secondary">Change password</SubmitButton>
        </ActionForm>
      </Card>
      <Devices userId={u.id} current={u.sessionId} />
    </div>
  );
}

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  return (
    <>
      <PageHeader title="Profile and security" description="Your name, password, two-step sign-in and signed-in devices." />
      <Suspense fallback={<PanelSkeleton rows={8} />}>
        {searchParams.then((sp) => <Body required={sp.required === "2fa"} />)}
      </Suspense>
    </>
  );
}
