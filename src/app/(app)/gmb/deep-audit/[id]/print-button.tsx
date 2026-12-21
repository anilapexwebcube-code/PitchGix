"use client";
// Saves the report as a PDF with the browser's own print dialog (the page has print styles).
import { Button } from "@/components/ui";
import { Icon } from "@/components/icons";

export function PrintButton() {
  return <Button type="button" variant="secondary" onClick={() => window.print()}><Icon name="download" size={16} /> Save as PDF</Button>;
}
