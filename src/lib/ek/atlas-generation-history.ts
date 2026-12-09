import {z} from "zod";
export const atlasGenerationRemovalSchema=z.discriminatedUnion("kind",[
 z.object({kind:z.literal("one"),id:z.string().uuid()}),
 z.object({kind:z.literal("failed")}),
]);
export type AtlasGenerationRemoval=z.infer<typeof atlasGenerationRemovalSchema>;
/** Expiry is the existing queue tombstone: keep billing and storage cleanup
 * recoverable and hide the row from list/preview. Never remove an active job. */
export const removableAtlasStatuses=(target:AtlasGenerationRemoval):("failed"|"completed")[]=>target.kind==="failed"?["failed"]:["failed","completed"];
