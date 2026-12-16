import "server-only";
// The short-lived signed address of the client report that headless Chrome opens to make the PDF.
import { sign, verify } from "@/lib/crypto";

const PURPOSE = "gmb-pdf";

export function printLink(origin: string, auditId: string, seconds = 300): string {
  const exp = Math.floor(Date.now() / 1000) + seconds;
  return `${origin}/r/print/${auditId}?exp=${exp}&sig=${sign(`${auditId}.${exp}`, PURPOSE)}`;
}

export function printLinkValid(auditId: string, exp: string, sig: string): boolean {
  return /^[0-9a-f-]{36}$/i.test(auditId) && /^\d{9,11}$/.test(exp) && Number(exp) >= Date.now() / 1000 && verify(`${auditId}.${exp}`, PURPOSE, sig);
}
