import { Notice } from "@/components/warranties/notice";
import { WarrantySettingsForm } from "@/components/warranties/settings-form";
import { requireWarrantyUser } from "@/lib/warranties/auth";
import { loadWarrantySettings } from "@/lib/warranties/settings";

export const metadata = { title: "Настройки" };

export default async function WarrantySettingsPage({
  searchParams,
}: PageProps<"/warranties/settings">) {
  const { supabase, user } = await requireWarrantyUser();
  const { saved } = await searchParams;
  const settings = await loadWarrantySettings(supabase, user.id);

  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight">Настройки</h1>
      <p className="mt-1 text-sm text-neutral-500">
        Изборът тук се попълва при всеки нов продукт и може да се промени за всеки поотделно.
        Вече записаните продукти не се променят.
      </p>
      <Notice text={saved ? "Записано." : undefined} />
      <WarrantySettingsForm
        defaultReminderDays={settings.defaultReminderDays}
        reminderEmail={settings.reminderEmail}
        loginEmail={user.email ?? null}
      />
    </div>
  );
}
