import React, { FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import {
  browserLocalPersistence,
  browserSessionPersistence,
  setPersistence,
  signInWithEmailAndPassword,
} from "firebase/auth";
import { auth } from "../../firebaseConfig";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n";
import PasswordInput from "./PasswordInput";
import ResetPasswordDialog from "./ResetPasswordDialog";
import { getAuthErrorMessage } from "./authErrors";

const SignIn: React.FC = () => {
  const t = useT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors = {
      email: email.trim() ? undefined : t("Enter your email."),
      password: password ? undefined : t("Enter your password."),
    };
    setFieldErrors(nextErrors);
    setError(null);
    if (nextErrors.email || nextErrors.password) return;

    setIsSubmitting(true);
    try {
      await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      setError(getAuthErrorMessage(err, t));
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">{t("Sign in")}</h1>
        <p className="text-sm text-muted-foreground">{t("Welcome back. Pick up where you left off.")}</p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-4">
        <Field label={t("Email")} htmlFor="signin-email" error={fieldErrors.email}>
          <Input
            id="signin-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@example.com"
            aria-invalid={fieldErrors.email ? true : undefined}
          />
        </Field>

        <div className="flex flex-col gap-1">
          <Field label={t("Password")} htmlFor="signin-password" error={fieldErrors.password}>
            <PasswordInput
              id="signin-password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={fieldErrors.password ? true : undefined}
            />
          </Field>
          <div className="flex justify-end">
            <Button variant="link" size="sm" className="min-h-11" onClick={() => setResetOpen(true)}>
              {t("Forgot password?")}
            </Button>
          </div>
        </div>

        <div className="flex min-h-11 items-center justify-between gap-3">
          <Label htmlFor="signin-remember" className="text-base font-normal text-foreground">
            {t("Keep me signed in on this device")}
          </Label>
          {/* Wrapped so Radix's hidden form input stays inside the row. */}
          <span className="relative mr-2.5 flex">
            <Checkbox
              id="signin-remember"
              checked={rememberMe}
              onCheckedChange={(checked) => setRememberMe(checked === true)}
            />
          </span>
        </div>

        {error && <Banner tone="negative">{error}</Banner>}

        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? t("Signing in…") : t("Sign in")}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        {t("New to Sophos?")}{" "}
        <Link to="/signup" className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline">
          {t("Create an account")}
        </Link>
      </p>

      <ResetPasswordDialog open={resetOpen} onOpenChange={setResetOpen} initialEmail={email.trim()} />
    </>
  );
};

export default SignIn;
