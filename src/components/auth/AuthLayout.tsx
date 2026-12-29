import React from "react";
import { Outlet } from "react-router-dom";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { AppLanguage, useLanguage } from "@/lib/i18n";
import { ContourPattern } from "@/components/ui/contour-pattern";
import { SophosMark } from "../SophosIcons";

/** EN / 中文 switch, available before sign-in. */
const AuthLanguageSwitch: React.FC<{ className?: string }> = ({ className }) => {
  const { language, setLanguage, t } = useLanguage();
  return (
    <ToggleGroup
      type="single"
      value={language}
      onValueChange={(value) => value && setLanguage(value as AppLanguage)}
      aria-label={t("Language")}
      className={className}
    >
      <ToggleGroupItem value="en" lang="en" className="px-2.5">
        EN
      </ToggleGroupItem>
      <ToggleGroupItem value="zh-CN" lang="zh-CN" className="px-2.5">
        中文
      </ToggleGroupItem>
    </ToggleGroup>
  );
};

/** Sign in and sign up: a short brand band on phones, a two-column split from 1024px. */
const AuthLayout: React.FC = () => {
  const { t } = useLanguage();

  return (
    <div className="relative flex min-h-dvh flex-col bg-background lg:grid lg:grid-cols-2">
      <AuthLanguageSwitch className="absolute right-4 top-[max(0.75rem,env(safe-area-inset-top))] z-10 w-auto lg:right-6 lg:top-6" />

      <aside className="hero-surface overflow-hidden px-4 pb-6 pt-[max(1rem,env(safe-area-inset-top))] sm:px-8 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <ContourPattern />
        <div className="flex min-h-11 items-center gap-2 pr-28 lg:pr-0">
          <SophosMark className="h-7 w-7 shrink-0 text-white" />
          <span className="text-lg font-semibold text-white">
            Sophos
          </span>
        </div>
        <p className="mt-4 max-w-md text-xl font-medium text-white lg:mt-0 lg:text-display lg:font-semibold">
          {t("Your money and your day, in one place.")}
        </p>
        <p className="hidden max-w-sm text-sm text-white/75 lg:block">
          {t("Spending, budgets, goals and tasks stay private to your account.")}
        </p>
      </aside>

      <main className="flex flex-1 justify-center px-4 pb-10 pt-8 sm:px-8 lg:items-center lg:py-12">
        <div className="w-full max-w-sm">
          <Outlet />
        </div>
      </main>
    </div>
  );
};

export default AuthLayout;
