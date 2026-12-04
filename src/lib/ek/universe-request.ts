import {z} from "zod";
import {assumptionsSchema,shockSchema,proposalSchema} from "./living-universe";
const id=z.string().uuid(),year=z.number().int().min(-100000000).max(100000000),name=z.string().trim().min(1).max(120),revision=id;
const common={projectId:id};
export const universeRequestSchema=z.discriminatedUnion("operation",[
 z.object({...common,operation:z.literal("list")}).strict(),
 z.object({...common,operation:z.literal("load"),id}).strict(),
 z.object({...common,operation:z.literal("create"),name,year,subjectIds:z.array(id).min(1).max(40)}).strict(),
 z.object({...common,operation:z.literal("fork"),id,revision,name}).strict(),
 z.object({...common,operation:z.literal("save"),id,revision,name,targetYear:year,assumptions:assumptionsSchema,shocks:z.array(shockSchema).max(40),proposals:z.array(proposalSchema).max(30)}).strict(),
 z.object({...common,operation:z.literal("delete"),id,revision}).strict(),
 z.object({...common,operation:z.literal("suggest"),id,revision,task:z.enum(["history","characters","culture","consistency"]),direction:z.string().max(1200)}).strict(),
 z.object({...common,operation:z.literal("adopt"),id,revision,proposalId:id}).strict()
]);
export type UniverseInput=z.infer<typeof universeRequestSchema>;
