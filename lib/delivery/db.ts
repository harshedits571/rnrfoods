import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { db } from "@/lib/admin/firebase/config";

export type DeliveryConfig = {
  city: string;
  pincodes: string[];
  access_pin: string;
  app_url?: string;
};

export const DEFAULT_DELIVERY_CONFIG: DeliveryConfig = {
  city: "Ranebennur",
  pincodes: ["581115"],
  access_pin: "1234",
};

async function getSettingsList(key: string): Promise<any[]> {
  const snap = await getDoc(doc(db, "site_settings", key));
  if (!snap.exists()) return [];
  const items = snap.data()?.items;
  return Array.isArray(items) ? items : [];
}

async function saveSettingsList(key: string, items: any[]) {
  await setDoc(doc(db, "site_settings", key), {
    items,
    updated_at: new Date().toISOString(),
  });
}

export async function markOnlineOrderDispatched(
  id: string,
  dispatchedBy: string
) {
  const now = new Date().toISOString();
  await updateDoc(doc(db, "orders", id), {
    status: "dispatched",
    dispatched_by: dispatchedBy,
    dispatched_at: now,
  });
}

export async function markOnlineOrderDelivered(
  id: string,
  deliveredBy: string,
  note?: string
) {
  const now = new Date().toISOString();
  await updateDoc(doc(db, "orders", id), {
    status: "delivered",
    delivered_by: deliveredBy,
    delivered_at: now,
    delivery_note: note || "",
  });
}

export async function markWholesaleOrderDispatched(
  id: string,
  dispatchedBy: string
) {
  const now = new Date().toISOString();
  const list = await getSettingsList("wholesale_orders_v1");
  const next = list.map((x) =>
    x.id === id
      ? {
          ...x,
          delivery_status: "dispatched",
          dispatched_by: dispatchedBy,
          dispatched_at: now,
          updated_at: now,
        }
      : x
  );
  await saveSettingsList("wholesale_orders_v1", next);
}

export async function markWholesaleOrderDelivered(
  id: string,
  deliveredBy: string,
  note?: string
) {
  const now = new Date().toISOString();
  const list = await getSettingsList("wholesale_orders_v1");
  const next = list.map((x) =>
    x.id === id
      ? {
          ...x,
          delivery_status: "delivered",
          delivered_by: deliveredBy,
          delivered_at: now,
          delivery_note: note || "",
          updated_at: now,
        }
      : x
  );
  await saveSettingsList("wholesale_orders_v1", next);
}

export async function createFreeSampleFromDelivery(payload: Record<string, any>) {
  const now = new Date().toISOString();
  const id = `fs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const item = { id, ...payload, created_at: now, updated_at: now };
  const list = await getSettingsList("free_samples_v1");
  await saveSettingsList("free_samples_v1", [item, ...list]);
  return item;
}

export async function createFieldLogFromDelivery(payload: Record<string, any>) {
  const now = new Date().toISOString();
  const id = `dfl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const item = { id, ...payload, created_at: now, updated_at: now };
  const list = await getSettingsList("delivery_field_logs_v1");
  await saveSettingsList("delivery_field_logs_v1", [item, ...list]);
  return item;
}
