const PROJECT_ID =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "rnrfoods-2a7f2";
const BASE_URL = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

function decodeFirestoreValue(val: any): any {
  if (!val || typeof val !== "object") return null;
  if ("stringValue" in val) return val.stringValue;
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("booleanValue" in val) return Boolean(val.booleanValue);
  if ("nullValue" in val) return null;
  if ("timestampValue" in val) return val.timestampValue;
  if ("arrayValue" in val) {
    return (val.arrayValue?.values || []).map(decodeFirestoreValue);
  }
  if ("mapValue" in val) {
    const out: Record<string, any> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return null;
}

function decodeDoc(doc: any): Record<string, any> {
  const name: string = doc.name || "";
  const id = name.split("/").pop() || "";
  const out: Record<string, any> = { id };
  const fields = doc.fields || {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

export async function restListCollection(
  collectionName: string,
  pageSize = 200
): Promise<Record<string, any>[]> {
  const res = await fetch(
    `${BASE_URL}/${collectionName}?pageSize=${pageSize}`,
    { cache: "no-store" }
  );
  if (!res.ok) {
    throw new Error(`Firestore REST ${collectionName} error: ${res.status}`);
  }
  const data = await res.json();
  const docs = Array.isArray(data.documents) ? data.documents : [];
  return docs.map(decodeDoc);
}

export async function restGetDocument(
  collectionName: string,
  docId: string
): Promise<Record<string, any> | null> {
  const res = await fetch(`${BASE_URL}/${collectionName}/${docId}`, {
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(
      `Firestore REST ${collectionName}/${docId} error: ${res.status}`
    );
  }
  const doc = await res.json();
  return decodeDoc(doc);
}
