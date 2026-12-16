"use client";
import { Button } from "@/components/ui";

/** Opens the browser's print dialog; "Save as PDF" there gives the PDF. */
export function PrintButton() {
  return <Button variant="secondary" onClick={() => window.print()} className="print:hidden">Download PDF</Button>;
}
