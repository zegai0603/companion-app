import React, { FormEvent, useEffect, useState } from "react";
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
import { AmountInput, parseAmount } from "@/components/ui/amount-input";
import { useT } from "@/lib/i18n";

/** Adds money to the balance the goal counts as saved. */
const ContributionSheet: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  goalName: string;
  onSubmit: (amount: number) => Promise<void>;
}> = ({ open, onOpenChange, goalName, onSubmit }) => {
  const t = useT();
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAmount("");
    setError(null);
  }, [open]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const value = Math.round(parseAmount(amount) * 100) / 100;
    if (value <= 0) {
      setError(t("Enter an amount."));
      return;
    }
    setIsSaving(true);
    try {
      await onSubmit(value);
      onOpenChange(false);
    } catch (saveError) {
      console.error("Could not add contribution:", saveError);
      setError(t("Could not save. Check your connection and try again."));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={handleSubmit} noValidate className="flex flex-col">
          <DialogHeader>
            <DialogTitle>{t("Add contribution")}</DialogTitle>
            <DialogDescription>{t("Adds to what {goal} counts as saved.", { goal: goalName })}</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <AmountInput
              size="lg"
              autoFocus
              value={amount}
              onValueChange={(value) => {
                setAmount(value);
                setError(null);
              }}
              aria-label={t("Amount")}
              aria-invalid={Boolean(error)}
              enterKeyHint="done"
            />
            {error && (
              <p role="alert" className="text-sm text-negative">
                {error}
              </p>
            )}
          </DialogBody>
          <DialogFooter>
            <Button type="submit" disabled={isSaving} className="w-full sm:w-auto">
              {t("Add")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default ContributionSheet;
