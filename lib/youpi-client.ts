import crypto from "node:crypto";

export function isYoupiConfigured(): boolean {
  return Boolean(
    process.env.YOUPI_API_URL &&
      process.env.YOUPI_MERCHANT_ID &&
      process.env.YOUPI_MERCHANT_API_KEY
  );
}

function getBaseUrl(): string {
  return String(process.env.YOUPI_API_URL || "http://127.0.0.1:6100").replace(
    /\/+$/,
    ""
  );
}

export async function createYoupiPayment(params: {
  orderId: string;
  amountRupees: number;
  returnUrl: string;
  customerPhone: string;
  customerName: string;
  idempotencyKey: string;
}): Promise<{
  paymentId: string;
  orderId: string;
  amount: string;
  amountPaise: string;
  status: string;
  checkoutUrl: string;
}> {
  const apiUrl = getBaseUrl();
  const merchantId = process.env.YOUPI_MERCHANT_ID!;
  const merchantKey = process.env.YOUPI_MERCHANT_API_KEY!;

  const res = await fetch(`${apiUrl}/api/v1/payments`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Merchant-Id": merchantId,
      "X-Merchant-Key": merchantKey,
      "Idempotency-Key": params.idempotencyKey,
    },
    body: JSON.stringify({
      orderId: params.orderId,
      amount: params.amountRupees.toFixed(2),
      currency: "INR",
      returnUrl: params.returnUrl,
      customer: {
        phoneNumber: params.customerPhone,
        fullName: params.customerName,
      },
      metadata: {
        source: "rnrfoods",
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`YOUPI create payment failed [HTTP ${res.status}]: ${errText}`);
  }

  return res.json();
}

export async function getYoupiPayment(paymentId: string): Promise<{
  paymentId: string;
  orderId: string;
  amount: string;
  amountPaise: string;
  status: string;
  method?: string;
  utr?: string;
  transactionId?: string;
}> {
  const apiUrl = getBaseUrl();
  const merchantKey = process.env.YOUPI_MERCHANT_API_KEY!;

  const res = await fetch(
    `${apiUrl}/api/v1/payments/${encodeURIComponent(paymentId)}`,
    {
      headers: {
        "X-Merchant-Key": merchantKey,
      },
      cache: "no-store",
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`YOUPI get payment failed [HTTP ${res.status}]: ${errText}`);
  }

  return res.json();
}

export function verifyYoupiWebhook(
  rawBody: string,
  signatureHeader: string,
  timestampHeader?: string | null
): { verified: boolean; event?: any } {
  const secret =
    process.env.YOUPI_WEBHOOK_SECRET || process.env.YOUPI_MERCHANT_API_KEY;
  if (!secret || !signatureHeader) return { verified: false };

  if (timestampHeader) {
    const ts = Number(timestampHeader);
    const maxSkewMs = 2 * 60 * 60 * 1000;
    if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > maxSkewMs) {
      return { verified: false };
    }
  }

  const presented = signatureHeader.startsWith("sha256=")
    ? signatureHeader.slice(7)
    : signatureHeader;

  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");

  const a = Buffer.from(presented, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { verified: false };
  }

  try {
    return { verified: true, event: JSON.parse(rawBody) };
  } catch {
    return { verified: false };
  }
}
