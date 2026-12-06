"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseMoney } from "@/lib/money";
import { requireWarrantyUser } from "@/lib/warranties/auth";
import { addMonths, isDate } from "@/lib/warranties/dates";
import { parseReceipt } from "@/lib/warranties/parse-receipt";
import { cleanReminderDays } from "@/lib/warranties/reminders";
import {
  ALLOWED_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  WARRANTY_BUCKET,
  warrantyStoragePath,
} from "@/lib/warranties/documents";
import { CURRENCIES, DOCUMENT_TYPE_LABELS, type DocumentType } from "@/lib/warranties/types";

export type FormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
};

function text(formData: FormData, key: string, max = 200) {
  return String(formData.get(key) ?? "").trim().slice(0, max);
}

function revalidateModule() {
  revalidatePath("/warranties", "layout");
}

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------

export type RecordDocumentResult = { ok: true } | { ok: false; error: string };

// The browser uploads straight to Storage - a body through a server action is
// capped well below 10 MB on Vercel - then calls this to record the file.
// Everything is checked again here, because a client can claim anything; the
// storage policies have already refused a path outside the person's folder.
export async function recordWarrantyDocument(input: {
  documentId: string;
  storagePath: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  documentType: string;
}): Promise<RecordDocumentResult> {
  const { supabase, user } = await requireWarrantyUser();

  if (!/^[0-9a-f-]{36}$/.test(input.documentId)) {
    return { ok: false, error: "Невалиден идентификатор на документ." };
  }
  if (input.storagePath !== warrantyStoragePath(user.id, input.documentId, input.fileName)) {
    return { ok: false, error: "Пътят на файла не съответства на профила." };
  }
  if (!(ALLOWED_MIME_TYPES as readonly string[]).includes(input.mimeType)) {
    return { ok: false, error: "Допускаме само PDF или снимка (JPG, PNG, WEBP)." };
  }
  if (!Number.isFinite(input.fileSize) || input.fileSize <= 0) {
    return { ok: false, error: "Файлът изглежда празен." };
  }
  if (input.fileSize > MAX_UPLOAD_BYTES) {
    return { ok: false, error: "Файлът е над 10 MB." };
  }
  const documentType = (input.documentType in DOCUMENT_TYPE_LABELS
    ? input.documentType
    : "receipt") as DocumentType;

  const { error } = await supabase.from("warranty_documents").insert({
    id: input.documentId,
    storage_path: input.storagePath,
    file_name: input.storagePath.split("/").pop(),
    mime_type: input.mimeType,
    file_size: input.fileSize,
    document_type: documentType,
  });

  if (error) {
    return {
      ok: false,
      error: error.code === "23505" ? "Този файл вече е записан." : error.message,
    };
  }

  revalidateModule();
  return { ok: true };
}

// The purchase details printed on the document. Entered by hand for now; from
// phase 4 the parser fills them in and the person confirms them here.
export async function updateWarrantyDocument(
  id: string,
  _state: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireWarrantyUser();

  const values = {
    document_type: text(formData, "document_type"),
    merchant: text(formData, "merchant"),
    purchase_date: text(formData, "purchase_date"),
    document_number: text(formData, "document_number", 100),
    total_amount: text(formData, "total_amount"),
    currency: text(formData, "currency") || "EUR",
  };
  const fieldErrors: Record<string, string> = {};

  if (!(values.document_type in DOCUMENT_TYPE_LABELS)) fieldErrors.document_type = "Избери вид.";
  if (values.purchase_date && !isDate(values.purchase_date)) {
    fieldErrors.purchase_date = "Въведи валидна дата.";
  }
  let total: string | null = null;
  if (values.total_amount) {
    const parsed = parseMoney(values.total_amount);
    if (parsed.ok) total = parsed.value;
    else fieldErrors.total_amount = "Сума като 49.90 или 49,90.";
  }
  if (!(CURRENCIES as readonly string[]).includes(values.currency)) {
    fieldErrors.currency = "Невалидна валута.";
  }
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors, values };

  const { error } = await supabase
    .from("warranty_documents")
    .update({
      document_type: values.document_type,
      merchant: values.merchant || null,
      purchase_date: values.purchase_date || null,
      document_number: values.document_number || null,
      total_amount: total,
      currency: values.currency,
    })
    .eq("id", id);

  if (error) return { error: error.message, values };

  revalidateModule();
  redirect(`/warranties/documents/${id}?saved=1`);
}

// What the browser read off the document (lib/warranties/ocr). Stored as is, so
// the parser can be improved against real documents later; it is a reading,
// not a fact, and nothing here writes a product or a warranty date.
//
// A document whose figures a person has already confirmed keeps that status:
// reading it again refreshes the text and changes nothing that was checked.
const MAX_EXTRACTED_CHARS = 100_000;

export async function saveDocumentExtraction(
  id: string,
  input: { text: string; failed: boolean },
): Promise<RecordDocumentResult> {
  const { supabase } = await requireWarrantyUser();

  const { data: document } = await supabase
    .from("warranty_documents")
    .select("extraction_status")
    .eq("id", id)
    .maybeSingle();
  if (!document) return { ok: false, error: "Документът не е намерен." };

  const text = String(input.text ?? "").slice(0, MAX_EXTRACTED_CHARS);
  const status =
    document.extraction_status === "confirmed"
      ? "confirmed"
      : input.failed || !text.trim()
        ? "failed"
        : "extracted";

  const { error } = await supabase
    .from("warranty_documents")
    .update({ extracted_text: text || null, extraction_status: status })
    .eq("id", id);
  if (error) return { ok: false, error: error.message };

  revalidateModule();
  return { ok: true };
}

// The row goes first and the file second, as with rental documents: products
// refer to the row (ON DELETE SET NULL), and a refused delete must not leave a
// record pointing at a file that is already gone. The products themselves stay;
// they were bought whether or not the receipt is kept.
export async function deleteWarrantyDocument(id: string) {
  const { supabase } = await requireWarrantyUser();

  const { data: document } = await supabase
    .from("warranty_documents")
    .select("storage_path")
    .eq("id", id)
    .maybeSingle();

  if (!document) redirect("/warranties/documents");

  const { error } = await supabase.from("warranty_documents").delete().eq("id", id);
  if (error) {
    redirect(`/warranties/documents/${id}?error=${encodeURIComponent(error.message)}`);
  }

  const { error: storageError } = await supabase.storage
    .from(WARRANTY_BUCKET)
    .remove([document.storage_path]);

  revalidateModule();

  if (storageError) {
    redirect(
      `/warranties/documents?error=${encodeURIComponent(
        `Записът е изтрит, но файлът остана в хранилището: ${storageError.message}`,
      )}`,
    );
  }
  redirect("/warranties/documents");
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

function parseItem(formData: FormData) {
  const values = {
    product_name: text(formData, "product_name"),
    category: text(formData, "category", 100),
    merchant: text(formData, "merchant"),
    quantity: text(formData, "quantity", 10) || "1",
    price: text(formData, "price"),
    currency: text(formData, "currency") || "EUR",
    purchase_date: text(formData, "purchase_date"),
    warranty_duration_months: text(formData, "warranty_duration_months", 10),
    warranty_end_date: text(formData, "warranty_end_date"),
    warranty_kind: text(formData, "warranty_kind") || "commercial",
    reminder_days: cleanReminderDays(formData.getAll("reminder_days")).join(","),
    notes: text(formData, "notes", 2000),
  };
  const fieldErrors: Record<string, string> = {};

  if (!values.product_name) fieldErrors.product_name = "Името е задължително.";

  const quantity = Number.parseInt(values.quantity, 10);
  if (!/^\d+$/.test(values.quantity) || quantity < 1 || quantity > 10000) {
    fieldErrors.quantity = "Цяло число, поне 1.";
  }

  let price: string | null = null;
  if (values.price) {
    const parsed = parseMoney(values.price);
    if (parsed.ok) price = parsed.value;
    else fieldErrors.price = "Сума като 549 или 549,90.";
  }

  if (!(CURRENCIES as readonly string[]).includes(values.currency)) {
    fieldErrors.currency = "Невалидна валута.";
  }

  if (values.purchase_date && !isDate(values.purchase_date)) {
    fieldErrors.purchase_date = "Въведи валидна дата.";
  }

  let months: number | null = null;
  if (values.warranty_duration_months) {
    months = Number.parseInt(values.warranty_duration_months, 10);
    if (!/^\d+$/.test(values.warranty_duration_months) || months > 600) {
      fieldErrors.warranty_duration_months = "Брой месеци, от 0 до 600.";
      months = null;
    }
  }

  let endDate = values.warranty_end_date;
  if (endDate && !isDate(endDate)) fieldErrors.warranty_end_date = "Въведи валидна дата.";
  // The form fills the end date in as the months are typed, so the person sees
  // it before saving. This covers a browser that ran no script.
  if (!endDate && months !== null && values.purchase_date && isDate(values.purchase_date)) {
    endDate = addMonths(values.purchase_date, months);
  }
  if (endDate && values.purchase_date && isDate(endDate) && endDate < values.purchase_date) {
    fieldErrors.warranty_end_date = "Не може да е преди датата на покупка.";
  }

  if (!["commercial", "legal"].includes(values.warranty_kind)) {
    fieldErrors.warranty_kind = "Избери вид гаранция.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false as const, state: { fieldErrors, values } };
  }

  const reminderDays = cleanReminderDays(values.reminder_days ? values.reminder_days.split(",") : []);

  return {
    ok: true as const,
    data: {
      product_name: values.product_name,
      category: values.category || null,
      merchant: values.merchant || null,
      quantity,
      price,
      currency: values.currency,
      purchase_date: values.purchase_date || null,
      warranty_duration_months: months,
      warranty_end_date: endDate || null,
      // Typed or seen in this form by the person, so it is theirs and it is
      // confirmed. An `assumed` date can only come from the parser (phase 4),
      // and saving it through this form is what turns it into a fact.
      warranty_source: endDate ? ("user" as const) : null,
      warranty_confirmed: Boolean(endDate),
      warranty_kind: values.warranty_kind,
      // reminder_enabled must agree with the list (0031 checks it).
      reminder_days: reminderDays,
      reminder_enabled: reminderDays.length > 0,
      notes: values.notes || null,
    },
    values,
  };
}

export async function createWarrantyItem(
  documentId: string | null,
  _state: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireWarrantyUser();
  const parsed = parseItem(formData);
  if (!parsed.ok) return parsed.state;

  const { data, error } = await supabase
    .from("warranty_items")
    .insert({ ...parsed.data, document_id: documentId })
    .select("id")
    .single();

  if (error) {
    return {
      error: error.code === "23503" ? "Документът вече не съществува." : error.message,
      values: parsed.values,
    };
  }

  revalidateModule();
  redirect(`/warranties/items/${data.id}?saved=1`);
}

export async function updateWarrantyItem(
  id: string,
  _state: FormState,
  formData: FormData,
): Promise<FormState> {
  const { supabase } = await requireWarrantyUser();
  const parsed = parseItem(formData);
  if (!parsed.ok) return parsed.state;

  const { error } = await supabase.from("warranty_items").update(parsed.data).eq("id", id);
  if (error) return { error: error.message, values: parsed.values };

  revalidateModule();
  redirect(`/warranties/items/${id}?saved=1`);
}

export async function deleteWarrantyItem(id: string) {
  const { supabase } = await requireWarrantyUser();
  const { error } = await supabase.from("warranty_items").delete().eq("id", id);
  if (error) redirect(`/warranties/items/${id}?error=${encodeURIComponent(error.message)}`);
  revalidateModule();
  redirect("/warranties/items");
}

// ---------------------------------------------------------------------------
// Confirming what was read
// ---------------------------------------------------------------------------

export type ConfirmPayload = {
  reminder_days: number[];
  document_type: string;
  merchant: string;
  purchase_date: string;
  document_number: string;
  total_amount: string;
  currency: string;
  items: {
    product_name: string;
    quantity: string;
    price: string;
    warranty_duration_months: string;
    warranty_kind: string;
  }[];
};

export type ConfirmResult = { ok: false; error: string; itemErrors?: Record<number, string> };

// The one place a reading becomes data. Everything arrives from the review
// form, which a person has looked at, and is checked again here.
//
// A warranty date is the document's own only when the period the person saved
// is the one the parser read off the document text - re-read here, on the
// server, rather than taken from the browser. Anything else they typed is
// theirs. Either way it is confirmed: saving this form is the confirmation.
//
// The document is updated first and the products written second. Should the
// second step fail, the document is confirmed with what it had and the
// products can be added by hand; the reverse order would leave products under
// a document that still offers to create them again.
export async function confirmWarrantyDocument(
  id: string,
  payload: ConfirmPayload,
): Promise<ConfirmResult> {
  const { supabase } = await requireWarrantyUser();

  const { data: document } = await supabase
    .from("warranty_documents")
    .select("extracted_text")
    .eq("id", id)
    .maybeSingle();
  if (!document) return { ok: false, error: "Документът не е намерен." };

  const clip = (value: unknown, max = 200) => String(value ?? "").trim().slice(0, max);
  const documentType = clip(payload.document_type);
  const merchant = clip(payload.merchant);
  const purchaseDate = clip(payload.purchase_date, 10);
  const documentNumber = clip(payload.document_number, 100);
  const currency = clip(payload.currency, 3) || "EUR";

  if (!(documentType in DOCUMENT_TYPE_LABELS)) return { ok: false, error: "Избери вид документ." };
  if (purchaseDate && !isDate(purchaseDate)) return { ok: false, error: "Невалидна дата на покупка." };
  if (!(CURRENCIES as readonly string[]).includes(currency)) return { ok: false, error: "Невалидна валута." };
  let total: string | null = null;
  if (clip(payload.total_amount)) {
    const parsed = parseMoney(clip(payload.total_amount));
    if (!parsed.ok) return { ok: false, error: "Общата сума трябва да е като 49.90 или 49,90." };
    total = parsed.value;
  }

  const reminderDays = cleanReminderDays(Array.isArray(payload.reminder_days) ? payload.reminder_days : []);

  const readMonths = document.extracted_text
    ? parseReceipt(document.extracted_text).warrantyMonths
    : null;

  const itemErrors: Record<number, string> = {};
  const rows = (Array.isArray(payload.items) ? payload.items : []).slice(0, 50);
  const items = rows.flatMap((row, index) => {
    const name = clip(row.product_name);
    if (!name) {
      itemErrors[index] = "Липсва име на продукта.";
      return [];
    }
    const quantityText = clip(row.quantity, 10) || "1";
    const quantity = Number.parseInt(quantityText, 10);
    if (!/^\d+$/.test(quantityText) || quantity < 1 || quantity > 10000) {
      itemErrors[index] = "Броят трябва да е цяло число, поне 1.";
      return [];
    }
    let price: string | null = null;
    if (clip(row.price)) {
      const parsed = parseMoney(clip(row.price));
      if (!parsed.ok) {
        itemErrors[index] = "Цената трябва да е като 49.90 или 49,90.";
        return [];
      }
      price = parsed.value;
    }
    let months: number | null = null;
    const monthsText = clip(row.warranty_duration_months, 10);
    if (monthsText) {
      months = Number.parseInt(monthsText, 10);
      if (!/^\d+$/.test(monthsText) || months > 600) {
        itemErrors[index] = "Срокът е брой месеци, от 0 до 600.";
        return [];
      }
      if (!purchaseDate) {
        itemErrors[index] = "За гаранционен срок е нужна дата на покупка.";
        return [];
      }
    }
    const kind = row.warranty_kind === "legal" ? "legal" : "commercial";
    const endDate = months !== null && purchaseDate ? addMonths(purchaseDate, months) : null;
    return [
      {
        document_id: id,
        product_name: name,
        merchant: merchant || null,
        quantity,
        price,
        currency,
        purchase_date: purchaseDate || null,
        warranty_duration_months: months,
        warranty_end_date: endDate,
        warranty_source: endDate
          ? ((readMonths !== null && months === readMonths ? "document" : "user") as "document" | "user")
          : null,
        warranty_kind: kind,
        warranty_confirmed: Boolean(endDate),
        reminder_days: reminderDays,
        reminder_enabled: reminderDays.length > 0,
      },
    ];
  });
  if (Object.keys(itemErrors).length > 0) {
    return { ok: false, error: "Провери отбелязаните продукти.", itemErrors };
  }

  const { error: documentError } = await supabase
    .from("warranty_documents")
    .update({
      document_type: documentType,
      merchant: merchant || null,
      purchase_date: purchaseDate || null,
      document_number: documentNumber || null,
      total_amount: total,
      currency,
      extraction_status: "confirmed",
    })
    .eq("id", id);
  if (documentError) return { ok: false, error: documentError.message };

  if (items.length > 0) {
    const { error: itemsError } = await supabase.from("warranty_items").insert(items);
    if (itemsError) {
      revalidateModule();
      return {
        ok: false,
        error: `Документът е потвърден, но продуктите не бяха записани: ${itemsError.message}. Добави ги ръчно.`,
      };
    }
  }

  revalidateModule();
  redirect(`/warranties/documents/${id}?confirmed=${items.length}`);
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function saveWarrantySettings(_state: FormState, formData: FormData): Promise<FormState> {
  const { supabase, user } = await requireWarrantyUser();
  const days = cleanReminderDays(formData.getAll("reminder_days"));
  const email = text(formData, "reminder_email", 320);
  const values = { reminder_days: days.join(","), reminder_email: email };

  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return { fieldErrors: { reminder_email: "Невалиден имейл адрес." }, values };
  }

  const { error } = await supabase.from("warranty_settings").upsert(
    { user_id: user.id, default_reminder_days: days, reminder_email: email || null },
    { onConflict: "user_id" },
  );
  if (error) return { error: error.message, values };

  revalidateModule();
  redirect("/warranties/settings?saved=1");
}
