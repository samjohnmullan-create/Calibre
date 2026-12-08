/** Only application-authored, safe diagnostic messages cross the durable queue boundary.
 * Never copy raw provider output, private lore, database messages or stack traces into Activity. */
export type WorldPlanningErrorCode="output-limit"|"invalid-response"|"invalid-geography"|"land-coverage"|"invalid-plan"|"provider"|"request"|"save"|"internal";
export class WorldPlanningFailure extends Error {
 constructor(readonly code:WorldPlanningErrorCode,message:string){super(message);this.name="WorldPlanningFailure";}
}
export const correctableWorldPlanFailure=(code:WorldPlanningErrorCode)=>code==="output-limit"||code==="invalid-response"||code==="invalid-geography"||code==="land-coverage"||code==="invalid-plan";
