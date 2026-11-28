import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { sendMemberEmails } from './member-emails.functions';

const statusSchema = z.object({
  founder_number: z.number().int().min(1).max(50).nullable(),
  remaining: z.number().int().min(0).max(50),
  state: z.enum(["signed_out", "unverified", "eligible", "full", "claimed"]),
});
export type FoundingStatus = z.infer<typeof statusSchema>;
export const founderLabel = (number: number) => `The First Flame · Founder #${String(number).padStart(3, "0")}`;
export const foundingKey = (userId: string | null) => ["founding50", "status", userId] as const;

export const foundingQuery = (userId: string | null) => queryOptions({
  queryKey: foundingKey(userId),
  staleTime: 60_000,
  retry: false,
  refetchOnWindowFocus: false,
  queryFn: async (): Promise<FoundingStatus> => {
    const { data, error } = await supabase.rpc("founding_status");
    if (error) throw new Error("Couldn't load founding places. Please try again.");
    return statusSchema.parse(data);
  },
});

export async function claimFounding(): Promise<FoundingStatus> {
  const { data, error } = await supabase.rpc("claim_founding_membership");
  if (error) throw new Error(error.code === "42501"
    ? "Please sign in with a verified, non-anonymous account to claim your place."
    : "Couldn't claim your place. Please try again — retrying won't issue a second number.");
  const status = statusSchema.parse(data);
  if (status.state === 'claimed') {
    // Allocation is already durable; a mail problem must never undo the claim.
    void sendMemberEmails().catch(() => console.warn('Founding email could not be sent; it will retry on your next visit.'));
  }
  return status;
}