export type BillingSettings = {
  company_name: string;
  gstin: string;
  fssai_number: string;
  state: string;
  address: string;
  phone: string;
  email: string;
  default_hsn: string;
  default_gst_rate: number;
  tax_inclusive: boolean;
  invoice_prefix: string;
  bank_name: string;
  account_number: string;
  ifsc_code: string;
  upi_id: string;
  terms: string;
};

export const DEFAULT_BILLING_SETTINGS: BillingSettings = {
  company_name: "RNRFoods",
  gstin: "",
  fssai_number: "",
  state: "Karnataka",
  address: "RS No 763B, Plot No 4 Manjunatha Nelya, Shabari nagar, A Block, RANEBENNUR-581 115.",
  phone: "",
  email: "rnrfoods.vd@gmail.com",
  default_hsn: "0910",
  default_gst_rate: 5,
  tax_inclusive: true,
  invoice_prefix: "INV-",
  bank_name: "",
  account_number: "",
  ifsc_code: "",
  upi_id: "",
  terms: "Thank you for your business. Goods once sold will not be taken back.",
};

export type GstInvoiceItemInput = {
  name: string;
  weight?: string;
  hsn?: string;
  quantity: number;
  rate: number;
  gst_rate?: number;
};

export type ComputedGstItem = {
  name: string;
  weight: string;
  hsn: string;
  quantity: number;
  rate: number;
  gst_rate: number;
  taxable_amount: number;
  cgst_rate: number;
  cgst_amount: number;
  sgst_rate: number;
  sgst_amount: number;
  igst_rate: number;
  igst_amount: number;
  total_amount: number;
};

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function computeGstInvoiceTotals(opts: {
  items: GstInvoiceItemInput[];
  customerState?: string;
  companyState?: string;
  taxInclusive?: boolean;
  defaultHsn?: string;
  defaultGstRate?: number;
  discountAmount?: number;
  deliveryCharge?: number;
}) {
  const companyState = (opts.companyState || "Maharashtra").trim().toLowerCase();
  const customerState = (opts.customerState || companyState).trim().toLowerCase();
  const isInterState = Boolean(customerState && companyState && customerState !== companyState);
  const taxInclusive = opts.taxInclusive !== false;
  const defaultHsn = opts.defaultHsn || "0910";
  const defaultGstRate = Number(opts.defaultGstRate ?? 5);

  const computedItems: ComputedGstItem[] = opts.items.map((item) => {
    const qty = Math.max(1, Number(item.quantity) || 1);
    const rate = Math.max(0, Number(item.rate) || 0);
    const gstRate = Number(item.gst_rate ?? defaultGstRate);
    const lineGross = round2(qty * rate);

    let taxable = 0;
    let totalTax = 0;
    let totalAmount = 0;

    if (taxInclusive) {
      taxable = gstRate > 0 ? round2(lineGross / (1 + gstRate / 100)) : lineGross;
      totalTax = round2(lineGross - taxable);
      totalAmount = lineGross;
    } else {
      taxable = lineGross;
      totalTax = round2((taxable * gstRate) / 100);
      totalAmount = round2(taxable + totalTax);
    }

    const cgstAmount = isInterState ? 0 : round2(totalTax / 2);
    const sgstAmount = isInterState ? 0 : round2(totalTax - cgstAmount);
    const igstAmount = isInterState ? totalTax : 0;

    return {
      name: item.name,
      weight: item.weight || "",
      hsn: item.hsn || defaultHsn,
      quantity: qty,
      rate,
      gst_rate: gstRate,
      taxable_amount: taxable,
      cgst_rate: isInterState ? 0 : gstRate / 2,
      cgst_amount: cgstAmount,
      sgst_rate: isInterState ? 0 : gstRate / 2,
      sgst_amount: sgstAmount,
      igst_rate: isInterState ? gstRate : 0,
      igst_amount: igstAmount,
      total_amount: totalAmount,
    };
  });

  const taxable_total = round2(computedItems.reduce((s, i) => s + i.taxable_amount, 0));
  const cgst_total = round2(computedItems.reduce((s, i) => s + i.cgst_amount, 0));
  const sgst_total = round2(computedItems.reduce((s, i) => s + i.sgst_amount, 0));
  const igst_total = round2(computedItems.reduce((s, i) => s + i.igst_amount, 0));
  const tax_total = round2(cgst_total + sgst_total + igst_total);
  const items_total = round2(computedItems.reduce((s, i) => s + i.total_amount, 0));
  const discount = round2(Math.max(0, Number(opts.discountAmount) || 0));
  const delivery = round2(Math.max(0, Number(opts.deliveryCharge) || 0));
  const grand_total = round2(Math.max(0, items_total - discount + delivery));

  return {
    is_inter_state: isInterState,
    tax_inclusive: taxInclusive,
    items: computedItems,
    taxable_total,
    cgst_total,
    sgst_total,
    igst_total,
    tax_total,
    discount_amount: discount,
    delivery_charge: delivery,
    grand_total,
  };
}
