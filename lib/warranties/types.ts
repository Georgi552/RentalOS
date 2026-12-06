// Rows of the module's tables (migration 0030), as the pages read them.
// Amounts arrive as exact decimal strings: every select casts them ::text.

// Where the end date came from. Only `document` and `user` are facts; an
// `assumed` date is a suggestion the person has not yet confirmed, and no
// reminder is ever sent for it.
export type WarrantySource = "document" | "user" | "assumed";

// A commercial warranty is what the seller or maker promised. The legal one is
// the statutory guarantee of conformity. They are different rights with
// different terms and are never shown as one.
export type WarrantyKind = "commercial" | "legal";

export type DocumentType = "receipt" | "invoice" | "warranty_card" | "other";

export type ExtractionStatus = "pending" | "extracted" | "confirmed" | "failed";

export type WarrantyItem = {
  id: string;
  document_id: string | null;
  product_name: string;
  category: string | null;
  merchant: string | null;
  quantity: number;
  price: string | null;
  currency: string;
  purchase_date: string | null;
  warranty_duration_months: number | null;
  warranty_end_date: string | null;
  warranty_source: WarrantySource | null;
  warranty_kind: WarrantyKind;
  warranty_confirmed: boolean;
  reminder_enabled: boolean;
  // Which of 30, 7 and 1 day before the end date to be reminded (0031).
  reminder_days: number[];
  notes: string | null;
  created_at: string;
};

export const ITEM_SELECT =
  "id, document_id, product_name, category, merchant, quantity, price::text, currency, purchase_date, warranty_duration_months, warranty_end_date, warranty_source, warranty_kind, warranty_confirmed, reminder_enabled, reminder_days, notes, created_at";

export type WarrantyDocument = {
  id: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  document_type: DocumentType;
  merchant: string | null;
  purchase_date: string | null;
  document_number: string | null;
  total_amount: string | null;
  currency: string;
  extraction_status: ExtractionStatus;
  extracted_text: string | null;
  created_at: string;
};

export const DOCUMENT_SELECT =
  "id, storage_path, file_name, mime_type, file_size, document_type, merchant, purchase_date, document_number, total_amount::text, currency, extraction_status, extracted_text, created_at";

export const CURRENCIES = ["EUR", "BGN"] as const;

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  receipt: "Касова бележка",
  invoice: "Фактура",
  warranty_card: "Гаранционна карта",
  other: "Друго",
};

export const EXTRACTION_STATUS_LABELS: Record<ExtractionStatus, string> = {
  pending: "Неразчетен",
  extracted: "Разчетен, чака проверка",
  confirmed: "Потвърден",
  failed: "Неуспешно разчитане",
};

export const WARRANTY_KIND_LABELS: Record<WarrantyKind, string> = {
  commercial: "Търговска (от продавача или производителя)",
  legal: "Законова (за съответствие)",
};

export const WARRANTY_SOURCE_LABELS: Record<WarrantySource, string> = {
  document: "от документа",
  user: "въведена от теб",
  assumed: "предположение",
};
