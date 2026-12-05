import fs from "fs";
import path from "path";
import nodemailer from "nodemailer";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/config";

function escHtml(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getStorefrontUrl(): string {
  return (
    process.env.NEXT_PUBLIC_STOREFRONT_URL ||
    process.env.STOREFRONT_URL ||
    "https://rnrfoods.com"
  ).replace(/\/$/, "");
}

function getLogoBuffer(): Buffer | null {
  try {
    const p = path.join(process.cwd(), "public", "logo.png");
    if (fs.existsSync(p)) return fs.readFileSync(p);
  } catch {
    // ignore
  }
  return null;
}

async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: {
    filename: string;
    content: Buffer;
    contentType: string;
    cid?: string;
  }[];
}) {
  if (!params.to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(params.to)) return;

  if (process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL) {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL,
        to: [params.to],
        subject: params.subject,
        html: params.html,
        text: params.text,
        ...(params.attachments?.length
          ? {
              attachments: params.attachments.map((a) => ({
                filename: a.filename,
                content: a.content.toString("base64"),
                ...(a.cid ? { content_id: a.cid } : {}),
              })),
            }
          : {}),
      }),
    });
    return;
  }

  const transporter =
    process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS
      ? nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT || 587),
          secure: Number(process.env.SMTP_PORT || 587) === 465,
          auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS,
          },
        })
      : process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD
      ? nodemailer.createTransport({
          service: "gmail",
          auth: {
            user: process.env.GMAIL_USER,
            pass: process.env.GMAIL_APP_PASSWORD,
          },
        })
      : null;

  if (!transporter) return;

  const fromAddress =
    process.env.SMTP_FROM ||
    (process.env.GMAIL_USER
      ? `RNRFoods <${process.env.GMAIL_USER}>`
      : `RNRFoods <${process.env.SMTP_USER}>`);

  await transporter.sendMail({
    from: fromAddress,
    to: params.to,
    subject: params.subject,
    html: params.html,
    text: params.text,
    attachments: params.attachments,
  });
}

export async function sendOrderPlacedEmail(
  orderId: string,
  order: Record<string, any>
) {
  try {
    const email = String(order.email || "").trim();
    if (!email) return;

    const settingsSnap = await getDoc(doc(db, "site_settings", "homepage"));
    const settings = settingsSnap.exists() ? settingsSnap.data() : {};
    if (settings.email_auto_enabled === false) return;
    if (settings.email_on_order_placed === false) return;

    const storeUrl = getStorefrontUrl();
    const trackUrl = `${storeUrl}/account`;
    const logoBuf = getLogoBuffer();
    const items: any[] = Array.isArray(order.items) ? order.items : [];
    const a = order.address || {};

    const orderDateStr = new Date(
      order.created_at || Date.now()
    ).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

    const itemRowsHtml = items
      .map((i) => {
        const rawImg = String(i.image || "").trim();
        const absImg =
          rawImg && !rawImg.startsWith("http")
            ? `${storeUrl}${rawImg.startsWith("/") ? "" : "/"}${rawImg}`
            : rawImg;
        const lineTotal = Number(i.price || 0) * (Number(i.quantity) || 1);
        return `<tr>
          <td style="padding:12px 0;border-bottom:1px solid #eceef2;">
            <table width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                ${
                  absImg && /^https?:\/\//i.test(absImg)
                    ? `<td width="56" valign="middle" style="padding-right:12px;">
                        <img src="${escHtml(absImg)}" alt="${escHtml(i.name)}" width="48" height="48" style="width:48px;height:48px;object-fit:cover;border-radius:8px;border:1px solid #e5e7eb;display:block;" />
                      </td>`
                    : ""
                }
                <td valign="middle">
                  <div style="font-size:14px;font-weight:700;color:#111827;line-height:1.35;">
                    ${escHtml(i.name)} &times; ${Number(i.quantity) || 1}
                  </div>
                  ${
                    i.weight
                      ? `<div style="font-size:12.5px;color:#6b7280;margin-top:2px;">Pack: ${escHtml(
                          i.weight
                        )}</div>`
                      : ""
                  }
                </td>
                <td width="110" align="right" valign="middle" style="font-size:14px;font-weight:700;color:#111827;white-space:nowrap;">
                  Rs. ${lineTotal.toLocaleString("en-IN", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </td>
              </tr>
            </table>
          </td>
        </tr>`;
      })
      .join("");

    const subtotal = Number(order.subtotal_amount ?? order.total_amount ?? 0);
    const discount = Number(order.discount_amount ?? 0);
    const delivery = Number(order.delivery_charge ?? 0);
    const grandTotal = Number(order.total_amount ?? 0);

    const subject = `Order #${orderId} confirmed — RNRFoods`;

    const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1f2937;">
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="padding:28px 14px;background:#ffffff;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background:#ffffff;">
          <!-- Header: Brand Logo + Order Number -->
          <tr>
            <td style="padding-bottom:20px;border-bottom:1px solid #e5e7eb;">
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="middle">
                    <table cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        ${
                          logoBuf
                            ? `<td valign="middle" style="padding-right:10px;">
                                <img src="cid:rnr_logo" alt="RNRFoods" width="38" height="38" style="width:38px;height:38px;object-fit:contain;border-radius:8px;display:block;" />
                              </td>`
                            : ""
                        }
                        <td valign="middle">
                          <div style="font-size:20px;font-weight:800;color:#111827;letter-spacing:-0.3px;">RNRFOODS</div>
                          <div style="font-size:11px;color:#6b7280;">Pure &amp; Authentic Spices</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" valign="middle" style="font-size:12.5px;font-weight:700;color:#6b7280;letter-spacing:0.4px;">
                    ORDER #${escHtml(orderId)}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Hero Heading & Actions -->
          <tr>
            <td style="padding:26px 0 24px;border-bottom:1px solid #e5e7eb;">
              <h1 style="margin:0 0 10px;font-size:22px;font-weight:700;color:#111827;line-height:1.3;">
                Thank you for your purchase!
              </h1>
              <p style="margin:0 0 20px;font-size:14.5px;line-height:1.6;color:#4b5563;">
                Hi ${escHtml(order.customer_name || "Customer")}, we have received your order and are getting it ready. We will notify you as soon as it is confirmed and dispatched.
              </p>
              <table cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="middle">
                    <a href="${escHtml(trackUrl)}" style="display:inline-block;padding:12px 22px;background:#111827;color:#ffffff;text-decoration:none;font-size:13.5px;font-weight:700;border-radius:6px;">View your order</a>
                  </td>
                  <td valign="middle" style="padding-left:14px;font-size:13.5px;color:#6b7280;">
                    or <a href="${escHtml(storeUrl)}" style="color:#b91c1c;text-decoration:none;font-weight:600;">Visit our store</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Order Summary -->
          <tr>
            <td style="padding:24px 0 12px;">
              <div style="font-size:16px;font-weight:700;color:#111827;margin-bottom:8px;">
                Order summary
              </div>
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                ${itemRowsHtml}
              </table>
            </td>
          </tr>

          <!-- Totals Breakdown (Right Aligned) -->
          <tr>
            <td style="padding:10px 0 26px;border-bottom:1px solid #e5e7eb;">
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="40%">&nbsp;</td>
                  <td width="60%">
                    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:13.5px;color:#4b5563;">
                      ${
                        discount > 0
                          ? `<tr>
                              <td style="padding:4px 0;">Discount ${order.coupon_code ? `(${escHtml(order.coupon_code)})` : ""}</td>
                              <td align="right" style="padding:4px 0;font-weight:600;color:#16a34a;">-Rs. ${discount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                            </tr>`
                          : ""
                      }
                      <tr>
                        <td style="padding:4px 0;">Subtotal</td>
                        <td align="right" style="padding:4px 0;font-weight:600;color:#111827;">Rs. ${subtotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                      </tr>
                      <tr>
                        <td style="padding:4px 0;">Shipping</td>
                        <td align="right" style="padding:4px 0;font-weight:600;color:#111827;">${delivery === 0 ? "Rs. 0.00 (Free)" : `Rs. ${delivery.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`}</td>
                      </tr>
                      <tr>
                        <td colspan="2" style="padding-top:10px;border-bottom:1px solid #e5e7eb;"></td>
                      </tr>
                      <tr>
                        <td style="padding:12px 0 2px;font-size:14.5px;color:#4b5563;">Total</td>
                        <td align="right" style="padding:12px 0 2px;font-size:20px;font-weight:800;color:#111827;">Rs. ${grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                      </tr>
                      ${
                        discount > 0
                          ? `<tr>
                              <td colspan="2" align="right" style="font-size:12px;color:#16a34a;">You saved Rs. ${discount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                            </tr>`
                          : ""
                      }
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Customer Information -->
          <tr>
            <td style="padding:24px 0 20px;border-bottom:1px solid #e5e7eb;">
              <div style="font-size:16px;font-weight:700;color:#111827;margin-bottom:16px;">
                Customer information
              </div>
              <table width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:13.5px;line-height:1.6;color:#4b5563;">
                <tr>
                  <td width="50%" valign="top" style="padding-right:16px;padding-bottom:16px;">
                    <div style="font-weight:700;color:#111827;margin-bottom:4px;">Shipping address</div>
                    <div>${escHtml(order.customer_name || "")}</div>
                    <div>${escHtml(a.street || "")}</div>
                    ${a.landmark ? `<div>Near ${escHtml(a.landmark)}</div>` : ""}
                    <div>${escHtml(a.pincode || "")} ${escHtml(a.city || "")}, ${escHtml(a.state || "")}</div>
                    <div>India</div>
                  </td>
                  <td width="50%" valign="top" style="padding-bottom:16px;">
                    <div style="font-weight:700;color:#111827;margin-bottom:4px;">Order details</div>
                    <div><strong>Order ID:</strong> #${escHtml(orderId)}</div>
                    <div><strong>Date:</strong> ${escHtml(orderDateStr)}</div>
                    <div><strong>Phone:</strong> ${escHtml(order.phone || "")}</div>
                    <div><strong>Email:</strong> ${escHtml(email)}</div>
                  </td>
                </tr>
                <tr>
                  <td width="50%" valign="top" style="padding-right:16px;">
                    <div style="font-weight:700;color:#111827;margin-bottom:4px;">Shipping method</div>
                    <div>Standard Home Delivery</div>
                  </td>
                  <td width="50%" valign="top">
                    <div style="font-weight:700;color:#111827;margin-bottom:4px;">Payment method</div>
                    <div>${
                      order.payment_method === "youpi"
                        ? `Online UPI &mdash; <strong style="color:#16a34a;">Paid (Rs. ${grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })})</strong>`
                        : `Cash on Delivery (COD) &mdash; <strong>Rs. ${grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong>`
                    }</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:20px 0 0;font-size:12.5px;color:#6b7280;line-height:1.6;">
              If you have any questions about your order, reply to this email or visit <a href="${escHtml(storeUrl)}" style="color:#111827;text-decoration:underline;">RNRFoods</a>.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

    const addrLine = [a.street, a.landmark, a.city, a.state, a.pincode]
      .filter(Boolean)
      .join(", ");

    const text = [
      `Thank you for your purchase, ${order.customer_name || "Customer"}!`,
      ``,
      `Order ID: #${orderId} | Date: ${orderDateStr}`,
      ...items.map(
        (i) =>
          `- ${i.name}${i.weight ? ` (${i.weight})` : ""} x ${i.quantity} = Rs. ${Number(i.price || 0) * (Number(i.quantity) || 1)}`
      ),
      `Total: Rs. ${grandTotal.toFixed(2)}`,
      addrLine ? `Shipping Address: ${addrLine}` : "",
      ``,
      `View your order: ${trackUrl}`,
      ``,
      `RNRFoods Team`,
    ]
      .filter(Boolean)
      .join("\n");

    await sendTransactionalEmail({
      to: email,
      subject,
      html,
      text,
      attachments: logoBuf
        ? [
            {
              filename: "logo.png",
              content: logoBuf,
              contentType: "image/png",
              cid: "rnr_logo",
            },
          ]
        : undefined,
    });
  } catch (err) {
    console.error("Order placed email failed:", err);
  }
}

export async function sendOrderCancelledEmail(
  orderId: string,
  order: Record<string, any>
) {
  try {
    const email = String(order.email || "").trim();
    if (!email) return;

    const settingsSnap = await getDoc(doc(db, "site_settings", "homepage"));
    const settings = settingsSnap.exists() ? settingsSnap.data() : {};
    if (settings.email_auto_enabled === false) return;
    if (settings.email_on_order_cancelled === false) return;

    const storeUrl = getStorefrontUrl();
    const logoBuf = getLogoBuffer();
    const items: any[] = Array.isArray(order.items) ? order.items : [];
    const cancelledDate = new Date().toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

    const itemsList = items
      .map(
        (i) =>
          `<li style="margin-bottom:4px;">${escHtml(i.name)}${i.weight ? ` (${escHtml(i.weight)})` : ""} &times; ${Number(i.quantity) || 1}</li>`
      )
      .join("");

    const subject = `Order #${orderId} cancelled — RNRFoods`;
    const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1f2937;">
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="padding:28px 14px;background:#ffffff;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background:#ffffff;">
          <tr>
            <td style="padding-bottom:18px;border-bottom:1px solid #e5e7eb;">
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="middle">
                    <table cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        ${
                          logoBuf
                            ? `<td valign="middle" style="padding-right:10px;">
                                <img src="cid:rnr_logo" alt="RNRFoods" width="38" height="38" style="width:38px;height:38px;object-fit:contain;border-radius:8px;display:block;" />
                              </td>`
                            : ""
                        }
                        <td valign="middle">
                          <div style="font-size:20px;font-weight:800;color:#111827;letter-spacing:-0.3px;">RNRFOODS</div>
                          <div style="font-size:11px;color:#6b7280;">Pure &amp; Authentic Spices</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" valign="middle">
                    <div style="font-size:12px;font-weight:700;color:#6b7280;letter-spacing:0.4px;">ORDER #${escHtml(orderId)}</div>
                    <div style="display:inline-block;margin-top:4px;padding:3px 10px;border-radius:999px;font-size:10.5px;font-weight:700;background:#fee2e2;color:#b91c1c;">CANCELLED</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:24px 0 20px;border-bottom:1px solid #e5e7eb;">
              <h1 style="margin:0 0 10px;font-size:21px;font-weight:700;color:#111827;">
                Order #${escHtml(orderId)} has been cancelled
              </h1>
              <p style="margin:0 0 16px;font-size:14.5px;line-height:1.6;color:#4b5563;">
                Hi ${escHtml(order.customer_name || "Customer")}, this is to confirm that your order <strong>#${escHtml(orderId)}</strong> has been cancelled at your request on ${escHtml(cancelledDate)}.
              </p>
              <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:12px 14px;font-size:13px;color:#7f1d1d;margin-bottom:18px;">
                <strong>Payment Note:</strong> No payment is due for Cash on Delivery (COD) orders.
              </div>
              <div style="font-size:13.5px;font-weight:700;color:#111827;margin-bottom:6px;">Cancelled items:</div>
              <ul style="margin:0 0 20px;padding-left:18px;font-size:13.5px;color:#4b5563;">${itemsList}</ul>
              <a href="${escHtml(storeUrl)}/products" style="display:inline-block;padding:11px 22px;background:#111827;color:#ffffff;text-decoration:none;font-size:13.5px;font-weight:700;border-radius:6px;">Browse Store Again &rarr;</a>
            </td>
          </tr>

          <tr>
            <td style="padding:20px 0 0;font-size:12.5px;color:#6b7280;line-height:1.6;">
              Need help or cancelled by mistake? Simply reply to this email or visit <a href="${escHtml(storeUrl)}" style="color:#111827;text-decoration:underline;">RNRFoods</a>.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

    const text = [
      `Hi ${order.customer_name || "Customer"},`,
      ``,
      `Your order #${orderId} has been cancelled as requested. No payment is due for Cash on Delivery orders.`,
      ``,
      `Visit store: ${storeUrl}/products`,
      ``,
      `RNRFoods Team`,
    ].join("\n");

    await sendTransactionalEmail({
      to: email,
      subject,
      html,
      text,
      attachments: logoBuf
        ? [
            {
              filename: "logo.png",
              content: logoBuf,
              contentType: "image/png",
              cid: "rnr_logo",
            },
          ]
        : undefined,
    });
  } catch (err) {
    console.error("Order cancelled email failed:", err);
  }
}
