import type { z } from "zod";

/** The Calibre-owned tool contract is independent of the MCP transport. */
export interface AppContext {
  readonly canWriteLore: boolean;
}
export interface AuthContext {
  getToken(): string | null | undefined;
  getUserId(): string | null | undefined;
}
export interface ToolContext<C = AppContext> extends AuthContext {
  readonly appContext: C;
  readonly signal?: AbortSignal;
}
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolError";
  }
}
export interface ToolAnnotations {
  readonly title?: string;
  readonly readOnlyHint?: boolean;
  readonly destructiveHint?: boolean;
  readonly idempotentHint?: boolean;
  readonly openWorldHint?: boolean;
}
export interface ToolDefinition<S extends z.ZodRawShape, C, R> {
  name: string;
  title?: string;
  description: string;
  inputSchema: S;
  annotations?: ToolAnnotations;
  enabled?: (context: { appContext: C; auth: AuthContext }) => boolean | Promise<boolean>;
  handler: (args: z.output<z.ZodObject<S>>, context: ToolContext<C>) => R;
}
function forContext<C>() {
  return <S extends z.ZodRawShape, R>(tool: ToolDefinition<S, C, R>) => tool;
}
export const defineTool = Object.assign(forContext<AppContext>(), {
  withAppContext: forContext,
});
/** A registry contains heterogeneous schemas; handlers are invoked only after parsing. */
export type RegisteredTool = {
  name: string;
  title?: string;
  description: string;
  inputSchema: z.ZodRawShape;
  annotations?: ToolAnnotations;
  enabled?: (context: { appContext: AppContext; auth: AuthContext }) => boolean | Promise<boolean>;
  handler: (args: never, context: ToolContext) => unknown;
};
