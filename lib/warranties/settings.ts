import type { SupabaseClient } from "@supabase/supabase-js";
import { REMINDER_DAYS, cleanReminderDays, type ReminderDay } from "./reminders";

export type WarrantySettings = {
  defaultReminderDays: ReminderDay[];
  reminderEmail: string | null;
};

// A person with no row yet gets every reminder and their login address.
export async function loadWarrantySettings(
  supabase: SupabaseClient,
  userId: string,
): Promise<WarrantySettings> {
  const { data } = await supabase
    .from("warranty_settings")
    .select("default_reminder_days, reminder_email")
    .eq("user_id", userId)
    .maybeSingle();
  return {
    defaultReminderDays: data ? cleanReminderDays(data.default_reminder_days ?? []) : [...REMINDER_DAYS],
    reminderEmail: data?.reminder_email ?? null,
  };
}
