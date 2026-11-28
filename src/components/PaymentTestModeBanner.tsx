const clientToken = import.meta.env.VITE_PAYMENTS_CLIENT_TOKEN as string | undefined;
export function PaymentTestModeBanner() {
  if (!clientToken) return <div className="w-full border-b border-destructive/40 bg-destructive/15 px-4 py-2 text-center text-sm text-foreground">Live checkout isn't switched on yet — coin purchases will open soon.</div>;
  if (!clientToken.startsWith("pk_test_")) return null;
  return (
    <div className="w-full border-b border-primary/40 bg-primary/15 px-4 py-2 text-center text-sm text-foreground">
      Payments in the preview are in test mode — use card 4242 4242 4242 4242.{" "}
      <a href="https://docs.lovable.dev/features/payments#test-and-live-environments" target="_blank" rel="noopener noreferrer" className="font-medium underline">Read more</a>
    </div>
  );
}
