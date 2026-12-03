import {z} from "zod";
import type {Property} from "./api";
import {memorySchema,readMemories,writeMemories} from "./character-memories";
import {knowledgeSchema,readKnowledge,writeKnowledge} from "./character-knowledge";

export const discoverySchema=z.discriminatedUnion("kind",[
 z.object({kind:z.literal("memory"),record:memorySchema}).strict(),
 z.object({kind:z.literal("knowledge"),record:knowledgeSchema}).strict(),
]);
export type ConversationDiscovery=z.infer<typeof discoverySchema>;

/** Only called after the author reviews and approves a specific personal record.
 * Never modifies a world event or a lore entry's canon status. */
export function appendApprovedDiscovery(properties:Property[],input:unknown):Property[]{
 const discovery=discoverySchema.parse(input);
 if(discovery.kind==="memory"){
  const records=readMemories(properties);
  if(records.some(r=>r.id===discovery.record.id))throw new Error("This memory was already added.");
  return writeMemories(properties,[...records,discovery.record]);
 }
 const records=readKnowledge(properties);
 if(records.some(r=>r.id===discovery.record.id))throw new Error("This belief was already added.");
 return writeKnowledge(properties,[...records,discovery.record]);
}
