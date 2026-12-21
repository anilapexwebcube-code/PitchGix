// The public website's fonts (home page, its header and footer on every public page).
import { DM_Sans, Sora } from "next/font/google";

export const sora = Sora({ subsets: ["latin"], variable: "--font-sora" });
export const dm = DM_Sans({ subsets: ["latin"], axes: ["opsz"], variable: "--font-dm" });
