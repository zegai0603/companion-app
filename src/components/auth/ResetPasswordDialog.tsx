import React, { FormEvent, useEffect, useState } from "react";
import { sendPasswordResetEmail } from "firebase/auth";
import { auth } from "../../firebaseConfig";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n";
import { getAuthErrorMessage, isUnknownUserError } from "./authErrors";

interface ResetPasswordDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Prefilled from the sign-in form. */
  initialEmail: string;
}

/** Sends a Firebase password reset email. The link opens Firebase's own reset page. */
const ResetPasswordDialog: React.FC<ResetPasswordDialogProps> = ({ open, onOpenChange, initialEmail }) => {
  const t = useT();
  const [email, setEmail] = useState(initialEmail);
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setEmail(initialEmail);
      setStatus("idle");
      setError(null);
    }
  }, [initialEmail, open]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const address = email.trim();
    if (!address) {
      setError(t("Enter your email."));
      return;
    }
    setError(null);
    setStatus("sending");
    try {
      await sendPasswordResetEmail(auth, address);
      setStatus("sent");
    } catch (err) {
      // Do not reveal whether an account exists for this address.
      if (isUnknownUserError(err)) {
        setStatus("sent");
        return;
      }
      setError(getAuthErrorMessage(err, t));
      setStatus("idle");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={handleSubmit} noValidate className="flex flex-col">
          <DialogHeader>
            <DialogTitle>{t("Reset your password")}</DialogTitle>
            <DialogDescription>{t("We’ll email you a link to choose a new password.")}</DialogDescription>
          </DialogHeader>
          <DialogBody>
            {status === "sent" ? (
              <Banner tone="info" title={t("Check your email for a reset link.")}>
                {t("It can take a minute to arrive. Check your spam folder too.")}
              </Banner>
            ) : (
              <Field label={t("Email")} htmlFor="reset-email" error={error}>
                <Input
                  id="reset-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  autoFocus
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  aria-invalid={error ? true : undefined}
                />
              </Field>
            )}
          </DialogBody>
          <DialogFooter>
            {status === "sent" ? (
              <Button className="w-full sm:w-auto" onClick={() => onOpenChange(false)}>
                {t("Back to sign in")}
              </Button>
            ) : (
              <>
                <Button variant="ghost" className="w-full sm:w-auto" onClick={() => onOpenChange(false)}>
                  {t("Cancel")}
                </Button>
                <Button type="submit" className="w-full sm:w-auto" disabled={status === "sending"}>
                  {status === "sending" ? t("Sending…") : t("Send reset link")}
                </Button>
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default ResetPasswordDialog;
