import { useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

/** Suggestions dialog opened from account menus and the world sidebar (no floating button). */
export function FeedbackDialog({ open, onOpenChange: setOpen }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const location = useLocation();

  async function send() {
    const text = message.trim();
    if (!text || sending) return;
    setSending(true);
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) { setSending(false); return toast.error("Please sign in again"); }
    const { error } = await supabase.from("beta_feedback").insert({
      user_id: u.user.id,
      message: text,
      page_url: location.pathname,
    });
    setSending(false);
    if (error) return toast.error(error.message);
    toast.success("Thanks — your feedback is in!");
    setMessage("");
    setOpen(false);
  }

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Suggestions & feedback</DialogTitle>
            <DialogDescription>
              Spot a bug, have an idea, or wish something worked differently? Tell us — every note is read.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="What's on your mind?"
            rows={5}
            autoFocus
            aria-label="Feedback message"
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">Sent from {location.pathname}</span>
            <Button onClick={send} disabled={!message.trim() || sending}>
              <Send className="h-4 w-4" /> {sending ? "Sending…" : "Send"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
