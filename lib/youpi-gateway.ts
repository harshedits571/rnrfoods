import crypto from "node:crypto";
import QRCode from "qrcode";
import { ImapFlow } from "imapflow";
import {
  doc,
  getDoc,
  runTransaction,
} from "firebase/firestore";
import { db } from "@/lib/firebase/config";

export type YoupiReceivingAccount = {
  id: string;
  label: string;
  upi_id: string;
  active: boolean;
  daily_limit: number;
  today_count: number;
  last_reset_date: string;
};

export type YoupiGatewayConfig = {
  enabled: boolean;
  youpi_mode: "external" | "builtin";
  youpi_api_url: string;
  youpi_admin_url: string;
  youpi_merchant_id: string;
  youpi_merchant_key: string;
  merchant_name: string;
  receiving_accounts: YoupiReceivingAccount[];
  gmail_observer_enabled: boolean;
  sms_observer_enabled: boolean;
  observer_secret: string;
  pay_window_seconds: number;
};

export const YOUPI_CONFIG_DOC = "youpi_gateway_v1";
export const YOUPI_SESSIONS_DOC = "youpi_sessions_v1";
export const YOUPI_ALERTS_DOC = "youpi_bank_alerts_v1";

export const DEFAULT_YOUPI_CONFIG: YoupiGatewayConfig = {
  enabled: false,
  youpi_mode: "external",
  youpi_api_url: "http://localhost:6100",
  youpi_admin_url: "http://localhost:6001",
  youpi_merchant_id: "",
  youpi_merchant_key: "",
  merchant_name: "RNRFoods",
  receiving_accounts: [],
  gmail_observer_enabled: true,
  sms_observer_enabled: true,
  observer_secret: "",
  pay_window_seconds: 300,
};

export async function getYoupiGatewayConfig(): Promise<YoupiGatewayConfig> {
  const snap = await getDoc(doc(db, "site_settings", YOUPI_CONFIG_DOC));
  if (!snap.exists()) {
    return {
      ...DEFAULT_YOUPI_CONFIG,
      observer_secret: crypto.createHash("sha256").update("rnr-youpi-default").digest("hex").slice(0, 32),
    };
  }
  const data = snap.data() || {};
  const hasExternalCreds = Boolean(
    String(data.youpi_merchant_id || "").trim() &&
      String(data.youpi_merchant_key || "").trim()
  );
  const resolvedMode: "external" | "builtin" =
    data.youpi_mode === "builtin" ||
    (!data.youpi_mode && !hasExternalCreds && Array.isArray(data.receiving_accounts) && data.receiving_accounts.length > 0)
      ? "builtin"
      : "external";

  return {
    ...DEFAULT_YOUPI_CONFIG,
    ...data,
    youpi_mode: resolvedMode,
    receiving_accounts: Array.isArray(data.receiving_accounts)
      ? data.receiving_accounts
      : [],
  };
}

export async function isSelfHostedYoupiReady(): Promise<boolean> {
  const cfg = await getYoupiGatewayConfig();
  if (!cfg.enabled) return false;
  if (
    cfg.youpi_mode === "external" &&
    cfg.youpi_api_url?.trim() &&
    cfg.youpi_merchant_id?.trim() &&
    cfg.youpi_merchant_key?.trim()
  ) {
    return true;
  }
  return cfg.receiving_accounts.some(
    (a) => a.active && /^[\w.-]+@[\w.-]+$/.test(String(a.upi_id || "").trim())
  );
}

export function buildUpiUri(params: {
  vpa: string;
  merchantName: string;
  amountRupees: number;
  tr: string;
  tn: string;
}): string {
  const q = new URLSearchParams({
    pa: params.vpa,
    pn: params.merchantName,
    am: params.amountRupees.toFixed(2),
    cu: "INR",
    tr: params.tr,
    tn: params.tn,
  });
  return `upi://pay?${q.toString()}`;
}

export function buildUpiDeepLinks(upiUri: string) {
  const queryPart = upiUri.replace(/^upi:\/\/pay\?/, "");
  return {
    gpay: `tez://upi/pay?${queryPart}`,
    phonepe: `phonepe://pay?${queryPart}`,
    paytm: `paytmmp://pay?${queryPart}`,
    bhim: upiUri,
  };
}

export async function generateUpiQrDataUrl(upiUri: string): Promise<string> {
  return QRCode.toDataURL(upiUri, {
    width: 320,
    margin: 2,
    errorCorrectionLevel: "M",
  });
}

export function parseBankCreditAlert(rawText: string): {
  isCredit: boolean;
  amountPaise: number | null;
  utr: string | null;
} {
  const text = String(rawText || "").replace(/\s+/g, " ").trim();
  if (!text) return { isCredit: false, amountPaise: null, utr: null };

  const lower = text.toLowerCase();
  const hasDebit =
    /\b(debited|withdrawn|spent|paid to|sent rs|purchase of|debit)\b/i.test(
      lower
    ) && !/\bcredited\b/i.test(lower);
  const hasCredit =
    /\b(credited|received|deposited|credit alert|money received|upi credit)\b/i.test(
      lower
    );

  if (!hasCredit || hasDebit) {
    return { isCredit: false, amountPaise: null, utr: null };
  }

  const amtMatch = text.match(
    /(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i
  );
  if (!amtMatch?.[1]) {
    return { isCredit: false, amountPaise: null, utr: null };
  }

  const numeric = Number(amtMatch[1].replace(/,/g, ""));
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return { isCredit: false, amountPaise: null, utr: null };
  }

  const utrMatch = text.match(
    /(?:utr|ref(?:erence)?(?:\s*no\.?)?|upi\s*ref|txn(?:\s*id)?)[\s:#-]*([A-Za-z0-9]{10,22})/i
  ) || text.match(/\b([0-9]{12})\b/);

  return {
    isCredit: true,
    amountPaise: Math.round(numeric * 100),
    utr: utrMatch?.[1] || null,
  };
}

export async function selectAvailableReceivingAccount(
  cfg: YoupiGatewayConfig
): Promise<
  | { ok: true; account: YoupiReceivingAccount }
  | { ok: false; error: string; retryAfterSeconds?: number }
> {
  const today = new Date().toISOString().slice(0, 10);
  const activeAccounts = cfg.receiving_accounts.filter(
    (a) => a.active && /^[\w.-]+@[\w.-]+$/.test(String(a.upi_id || "").trim())
  );
  if (activeAccounts.length === 0) {
    return {
      ok: false,
      error: "No active UPI receiving account is configured in Admin.",
    };
  }

  // Check active non-expired sessions for single-slot FIFO queue per VPA
  const sessionsSnap = await getDoc(doc(db, "site_settings", YOUPI_SESSIONS_DOC));
  const sessionsList: any[] = sessionsSnap.exists() && Array.isArray(sessionsSnap.data()?.items)
    ? sessionsSnap.data().items
    : [];
  const nowMs = Date.now();
  const busyByVpa = new Map<string, number>();

  for (const s of sessionsList) {
    if (s.status !== "ACTIVE") continue;
    const expMs = new Date(s.expires_at || 0).getTime();
    if (expMs > nowMs && s.upi_id) {
      const key = String(s.upi_id).toLowerCase();
      const rem = Math.ceil((expMs - nowMs) / 1000);
      busyByVpa.set(key, Math.max(busyByVpa.get(key) || 0, rem));
    }
  }

  for (const acc of activeAccounts) {
    const countToday =
      acc.last_reset_date === today ? Number(acc.today_count || 0) : 0;
    const limit = Number(acc.daily_limit || 20);
    if (countToday >= limit) continue;

    const busySeconds = busyByVpa.get(acc.upi_id.toLowerCase());
    if (!busySeconds) {
      return { ok: true, account: acc };
    }
  }

  const minWait = Math.min(...Array.from(busyByVpa.values()), 60);
  if (busyByVpa.size > 0) {
    return {
      ok: false,
      error: `Another customer is currently paying on this UPI ID. Please try again in ${minWait} seconds or choose Cash on Delivery.`,
      retryAfterSeconds: minWait,
    };
  }

  return {
    ok: false,
    error:
      "Daily UPI transaction limit reached for today. Please use Cash on Delivery.",
  };
}

export async function incrementAccountDailyCount(accountId: string) {
  const today = new Date().toISOString().slice(0, 10);
  const ref = doc(db, "site_settings", YOUPI_CONFIG_DOC);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const data = snap.data();
    const list: YoupiReceivingAccount[] = Array.isArray(data.receiving_accounts)
      ? data.receiving_accounts
      : [];
    const next = list.map((a) => {
      if (a.id !== accountId) return a;
      const prevCount = a.last_reset_date === today ? Number(a.today_count || 0) : 0;
      return {
        ...a,
        today_count: prevCount + 1,
        last_reset_date: today,
      };
    });
    tx.set(ref, { receiving_accounts: next }, { merge: true });
  });
}

export async function checkGmailObserverForSession(params: {
  sessionId: string;
  expectedAmountPaise: number;
  sessionCreatedAtIso: string;
}): Promise<{ matched: boolean; utr?: string | null; alertId?: string }> {
  const user = process.env.YOUPI_GMAIL_USER || process.env.GMAIL_USER;
  const pass = process.env.YOUPI_GMAIL_APP_PASSWORD || process.env.GMAIL_APP_PASSWORD;
  if (!user || !pass) return { matched: false };

  const client = new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    auth: { user, pass },
    logger: false,
  });

  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX");
    try {
      const since = new Date(
        Math.max(
          Date.now() - 20 * 60_000,
          new Date(params.sessionCreatedAtIso).getTime() - 60_000
        )
      );
      const uids = await client.search({ since });
      if (!uids || uids.length === 0) return { matched: false };

      const recentUids = uids.slice(-15).reverse();
      for await (const msg of client.fetch(recentUids, {
        envelope: true,
        source: true,
      })) {
        const msgDate = msg.envelope?.date ? new Date(msg.envelope.date) : null;
        if (
          msgDate &&
          msgDate.getTime() <
            new Date(params.sessionCreatedAtIso).getTime() - 30_000
        ) {
          continue;
        }
        const rawSource = msg.source ? msg.source.toString("utf8") : "";
        const cleanedBody = rawSource
          .replace(/=\r?\n/g, "")
          .replace(/&nbsp;/gi, " ")
          .replace(/<[^>]+>/g, " ")
          .slice(0, 12000);
        const subject = msg.envelope?.subject || "";
        const combined = `${subject} ${cleanedBody}`;
        const parsed = parseBankCreditAlert(combined);

        if (
          parsed.isCredit &&
          parsed.amountPaise === Number(params.expectedAmountPaise)
        ) {
          const alertKey = `gmail_${crypto
            .createHash("sha256")
            .update(`${msg.uid}:${parsed.amountPaise}:${parsed.utr || ""}`)
            .digest("hex")
            .slice(0, 20)}`;

          const alertsRef = doc(db, "site_settings", YOUPI_ALERTS_DOC);
          const claimed = await runTransaction(db, async (tx) => {
            const snap = await tx.get(alertsRef);
            const items: any[] = snap.exists() && Array.isArray(snap.data()?.items)
              ? snap.data().items
              : [];
            const existing = items.find((item) => item.id === alertKey);
            if (existing && existing.consumed_by_session) return false;
            const entry = {
              id: alertKey,
              source: "gmail",
              sender: "Gmail IMAP",
              raw_snippet: subject.slice(0, 180),
              amount_paise: parsed.amountPaise,
              utr: parsed.utr || null,
              subject: subject.slice(0, 120),
              consumed_by_session: params.sessionId,
              created_at: new Date().toISOString(),
            };
            const next = [entry, ...items.filter((i) => i.id !== alertKey)].slice(0, 100);
            tx.set(alertsRef, { items: next }, { merge: true });
            return true;
          });

          if (claimed) {
            return { matched: true, utr: parsed.utr, alertId: alertKey };
          }
        }
      }
    } finally {
      lock.release();
    }
  } catch (err) {
    console.error("Gmail observer check failed:", err);
  } finally {
    await client.logout().catch(() => {});
  }

  return { matched: false };
}

export async function checkStoredBankAlertForSession(params: {
  sessionId: string;
  expectedAmountPaise: number;
  sessionCreatedAtIso: string;
}): Promise<{ matched: boolean; utr?: string | null }> {
  const alertsRef = doc(db, "site_settings", YOUPI_ALERTS_DOC);
  const minTime = new Date(params.sessionCreatedAtIso).getTime() - 30_000;

  let matchedUtr: string | null = null;
  const claimed = await runTransaction(db, async (tx) => {
    const snap = await tx.get(alertsRef);
    const items: any[] = snap.exists() && Array.isArray(snap.data()?.items)
      ? snap.data().items
      : [];
    const idx = items.findIndex((a) => {
      if (a.consumed_by_session) return false;
      if (Number(a.amount_paise) !== Number(params.expectedAmountPaise)) return false;
      const t = new Date(a.created_at || 0).getTime();
      return t >= minTime;
    });
    if (idx === -1) return false;
    matchedUtr = items[idx].utr || null;
    const next = items.map((a, i) =>
      i === idx ? { ...a, consumed_by_session: params.sessionId } : a
    );
    tx.set(alertsRef, { items: next }, { merge: true });
    return true;
  });

  return claimed ? { matched: true, utr: matchedUtr } : { matched: false };
}

export async function recordManualOrSmsAlert(params: {
  source: "sms" | "manual";
  rawText: string;
  sender?: string;
}) {
  const parsed = parseBankCreditAlert(params.rawText);
  if (!parsed.isCredit || !parsed.amountPaise) {
    return { recorded: false, reason: "Not a valid bank credit alert" };
  }
  const id = `${params.source}_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 6)}`;
  const entry = {
    id,
    source: params.source,
    sender: params.sender || "",
    raw_snippet: params.rawText.slice(0, 240),
    amount_paise: parsed.amountPaise,
    utr: parsed.utr || null,
    consumed_by_session: null,
    created_at: new Date().toISOString(),
  };
  const alertsRef = doc(db, "site_settings", YOUPI_ALERTS_DOC);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(alertsRef);
    const items: any[] = snap.exists() && Array.isArray(snap.data()?.items)
      ? snap.data().items
      : [];
    tx.set(alertsRef, { items: [entry, ...items].slice(0, 100) }, { merge: true });
  });
  return { recorded: true, id, amountPaise: parsed.amountPaise, utr: parsed.utr };
}

export async function getYoupiSession(refId: string): Promise<any | null> {
  const snap = await getDoc(doc(db, "site_settings", YOUPI_SESSIONS_DOC));
  const items: any[] = snap.exists() && Array.isArray(snap.data()?.items)
    ? snap.data().items
    : [];
  return items.find((s) => s.paymentRefId === refId) || null;
}

export async function createYoupiSession(session: Record<string, any>) {
  const sessionsRef = doc(db, "site_settings", YOUPI_SESSIONS_DOC);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(sessionsRef);
    const items: any[] = snap.exists() && Array.isArray(snap.data()?.items)
      ? snap.data().items
      : [];
    tx.set(sessionsRef, { items: [session, ...items].slice(0, 80) }, { merge: true });
  });
}

export async function updateYoupiSession(refId: string, patch: Record<string, any>) {
  const sessionsRef = doc(db, "site_settings", YOUPI_SESSIONS_DOC);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(sessionsRef);
    const items: any[] = snap.exists() && Array.isArray(snap.data()?.items)
      ? snap.data().items
      : [];
    const next = items.map((s) =>
      s.paymentRefId === refId ? { ...s, ...patch } : s
    );
    tx.set(sessionsRef, { items: next }, { merge: true });
  });
}

export async function claimYoupiSessionProcessing(refId: string): Promise<boolean> {
  const sessionsRef = doc(db, "site_settings", YOUPI_SESSIONS_DOC);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(sessionsRef);
    const items: any[] = snap.exists() && Array.isArray(snap.data()?.items)
      ? snap.data().items
      : [];
    const target = items.find((s) => s.paymentRefId === refId);
    if (!target || target.fulfilled || target.processing) return false;
    const next = items.map((s) =>
      s.paymentRefId === refId ? { ...s, processing: true } : s
    );
    tx.set(sessionsRef, { items: next }, { merge: true });
    return true;
  });
}
