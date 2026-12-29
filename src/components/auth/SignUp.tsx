import React, { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { createUserWithEmailAndPassword, updateProfile } from "firebase/auth";
import { doc, setDoc, Timestamp } from "firebase/firestore";
import { auth, db } from "../../firebaseConfig";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n";
import { queueWrite } from "@/lib/localSaves";
import { UserProfileData } from "../../types/types";
import PasswordInput from "./PasswordInput";
import { getAuthErrorMessage } from "./authErrors";

interface FieldErrors {
  displayName?: string;
  email?: string;
  password?: string;
}

const SignUp: React.FC = () => {
  const t = useT();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = displayName.trim();
    const nextErrors: FieldErrors = {
      displayName: name ? undefined : t("Enter your name."),
      email: email.trim() ? undefined : t("Enter your email."),
      password: password ? undefined : t("Choose a password."),
    };
    setFieldErrors(nextErrors);
    setError(null);
    if (nextErrors.displayName || nextErrors.email || nextErrors.password) return;

    setIsSubmitting(true);
    try {
      const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(user, { displayName: name });

      // The profile document the dashboard and lifetime totals read.
      const profile: UserProfileData = {
        displayName: name,
        email: user.email || "",
        lifetimeSpending: 0,
        lifetimeSavings: 0,
        lifetimeNetSavings: 0,
        createdAt: Timestamp.fromDate(new Date()),
      };
      // Queued: the account exists, so a dropped connection must not strand the person here.
      queueWrite(setDoc(doc(db, "users", user.uid), profile));

      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(getAuthErrorMessage(err, t));
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">{t("Create your account")}</h1>
        <p className="text-sm text-muted-foreground">
          {t("Track spending, budgets and goals beside the tasks that fill your day.")}
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-4">
        <Field label={t("Your name")} htmlFor="signup-name" error={fieldErrors.displayName}>
          <Input
            id="signup-name"
            autoComplete="name"
            autoCapitalize="words"
            autoFocus
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            aria-invalid={fieldErrors.displayName ? true : undefined}
          />
        </Field>

        <Field label={t("Email")} htmlFor="signup-email" error={fieldErrors.email}>
          <Input
            id="signup-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@example.com"
            aria-invalid={fieldErrors.email ? true : undefined}
          />
        </Field>

        <Field
          label={t("Password")}
          htmlFor="signup-password"
          error={fieldErrors.password}
          hint={t("At least 6 characters.")}
        >
          <PasswordInput
            id="signup-password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={fieldErrors.password ? true : undefined}
          />
        </Field>

        {error && <Banner tone="negative">{error}</Banner>}

        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? t("Creating account…") : t("Create account")}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        {t("Already have an account?")}{" "}
        <Link to="/signin" className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline">
          {t("Sign in")}
        </Link>
      </p>
    </>
  );
};

export default SignUp;
