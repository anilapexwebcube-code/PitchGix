import "server-only";
// A suspension check is not stored. To download it as PDF or Word, the browser sends the report back
// with the seal the check gave it, so the file can only ever hold a report this server made.
import { sha256, sign, verify } from "@/lib/crypto";
import type { SuspensionReport } from "./suspension";

const PURPOSE = "gmb-suspension-report";
/** a result can be downloaded for a day after the check */
const HOURS = 24;

export type Seal = { exp: number; sig: string };

/** `json` must be JSON.stringify(report), exactly as the browser will send it back. */
export function sealReport(json: string): Seal {
  const exp = Math.floor(Date.now() / 1000) + HOURS * 3600;
  return { exp, sig: sign(`${exp}.${sha256(json)}`, PURPOSE) };
}

/** The report when the seal fits and has not run out, else null. */
export function openSeal(json: string, seal: Seal): SuspensionReport | null {
  if (seal.exp < Date.now() / 1000 || !verify(`${seal.exp}.${sha256(json)}`, PURPOSE, seal.sig)) return null;
  try {
    const report = JSON.parse(json) as SuspensionReport;
    return report && report.version === 1 && Array.isArray(report.checks) ? report : null;
  } catch {
    return null;
  }
}
