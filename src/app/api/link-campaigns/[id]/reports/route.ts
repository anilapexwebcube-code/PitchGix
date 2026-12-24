import { api, uuid } from "@/lib/link-building/http";
import { generateReport, listReports } from "@/lib/link-building/reports";

type Ctx = { params: Promise<{ id: string }> };

/** The reports of a campaign. Users only get published ones. */
export const GET = (request: Request, { params }: Ctx) => api(request, async (user) => ({ reports: await listReports(user, uuid((await params).id)) }));
/** Generates a report from the links as they are now. */
export const POST = (request: Request, { params }: Ctx) => api(request, async (user) => generateReport(user, uuid((await params).id)), { admin: true, created: true });
