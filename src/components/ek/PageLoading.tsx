import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { Brand } from "./Brand";
import { Button } from "@/components/ui/button";

export function PageLoading() {
  return <div className="min-h-80 bg-background px-5 py-10 text-foreground" role="status" aria-busy="true" aria-label="Loading page">
    <div className="mx-auto max-w-5xl">
      <Brand small />
      <p className="mt-6 flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />Loading your workspace…</p>
      <div aria-hidden="true" className="mt-8 space-y-6 motion-safe:animate-pulse">
        <div className="h-10 w-2/3 rounded bg-muted/40" />
        <div className="h-20 rounded bg-muted/40" />
        <div className="grid gap-4 sm:grid-cols-2"><div className="h-48 rounded bg-muted/40" /><div className="h-48 rounded bg-muted/40" /></div>
      </div>
    </div>
  </div>;
}

export function PageLoadError() {
  const router = useRouter();
  const { reset } = useQueryErrorResetBoundary();
  return <div className="p-8" role="alert"><h1 className="text-2xl">This page couldn’t load</h1><p className="mt-2 text-sm text-muted-foreground">Your saved world is unchanged. Please try again.</p><Button className="mt-4" onClick={() => { reset(); void router.invalidate(); }}>Try again</Button></div>;
}

export function PageNotFound() {
  return <div className="p-8"><h1 className="text-2xl">This page could not be found</h1></div>;
}