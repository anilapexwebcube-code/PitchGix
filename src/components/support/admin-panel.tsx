"use client";
// Support, as an admin sees it: everyone's tickets, who they are from, their priority, and the status control.
import { useState } from "react";
import { toast } from "@/components/toast";
import { Icon } from "@/components/icons";
import { Button, PageHeader, Select } from "@/components/ui";
import { PRIORITIES, PRIORITY_LABEL, type Person, type Priority, type Ticket } from "@/lib/support/tickets";
import { useLiveTickets } from "./store";
import { StatusCards, StatusTabs, TicketDetails, TicketList, TicketSearch, matches, type StatusFilter } from "./tickets";
import { NewTicketDialog } from "./user-panel";

export function AdminSupport({ me, tickets }: { me: Person; tickets: Ticket[] }) {
  useLiveTickets();
  const [status, setStatus] = useState<StatusFilter>("all");
  const [priority, setPriority] = useState<Priority | "all">("all");
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  // the numbers on the cards follow the search and the priority
  const found = tickets.filter((t) => (priority === "all" || t.priority === priority) && matches(t, q.trim(), "team", me));
  const list = found.filter((t) => status === "all" || t.status === status);
  const opened = tickets.find((t) => t.id === openId);

  /** No filter may hide the new ticket from the list. */
  const created = (id: number) => {
    setCreating(false);
    setStatus("all"); setPriority("all"); setQ("");
    toast.success(`Ticket #${id} was added to the list.`, "Ticket created");
  };

  return (
    <>
      <PageHeader title="Support tickets" description="Every user's tickets, with their status and priority."
        actions={<Button type="button" className="h-10 rounded-xl px-4" onClick={() => setCreating(true)}><Icon name="plus" size={15} strokeWidth={2.4} />Create New Ticket</Button>} />
      <StatusCards tickets={found} value={status} onChange={setStatus} />
      <div className="my-5 flex flex-wrap items-center justify-between gap-3">
        <StatusTabs value={status} onChange={setStatus} />
        <div className="flex min-w-0 flex-1 basis-80 gap-2 sm:max-w-md">
          <TicketSearch value={q} onChange={setQ} placeholder="Subject, ID or user name" />
          <Select value={priority} onChange={(e) => setPriority(e.target.value as Priority | "all")} aria-label="Filter by priority" className="!w-36 shrink-0">
            <option value="all">All priorities</option>
            {[...PRIORITIES].reverse().map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
          </Select>
        </div>
      </div>
      <TicketList list={list} side="team" me={me} onOpen={setOpenId} empty={{ title: "No tickets match", description: "Try another status, priority or search." }} />
      {opened && <TicketDetails t={opened} side="team" me={me} onClose={() => setOpenId(null)} />}
      {creating && <NewTicketDialog me={me} description="The ticket is added to the list under your name." onClose={() => setCreating(false)} onCreated={created} />}
    </>
  );
}
