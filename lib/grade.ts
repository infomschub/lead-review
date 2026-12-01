import { checksHome, checksRoof, type Client, type Grade, type Lead } from "./types.ts";

export function haversineMiles(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 3958.8;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const zip5 = (z: string | null | undefined) => (z ?? "").trim().slice(0, 5);

type GradeInput = Pick<
  Lead,
  "property_status" | "lat" | "lng" | "zip" | "sqft" | "roof_sqft" | "footprint_sqft" | "property_type" | "address" | "city"
>;

export interface GradeResult {
  grade: Grade;
  reasons: string[];
  in_area: boolean | null;
  distance_miles: number | null;
  nearest_area: string | null;
}

/**
 * In the area if the lead is inside ANY pin's radius, OR its ZIP is listed.
 * Every pin is checked. `nearest` is the pin the lead matched (closest matching one),
 * or, when it matched none, the closest pin. `pins` holds the distance to every pin for the reason text.
 */
export function checkArea(client: Client, lead: Pick<Lead, "lat" | "lng" | "zip">) {
  const zips = client.target_zips.map(zip5);
  const allPins = (client.areas ?? []).filter((a) => Number(a.radius_miles) > 0);
  const placed = lead.lat != null && lead.lng != null;

  const pins = placed
    ? allPins
        .map((a) => {
          const radius = Number(a.radius_miles);
          const d = Math.round(haversineMiles(Number(a.lat), Number(a.lng), lead.lat!, lead.lng!) * 10) / 10;
          return { label: a.label, d, radius, inside: d <= radius };
        })
        .sort((x, y) => x.d - y.d)
    : [];
  const match = pins.find((p) => p.inside);
  const ref = match ?? pins[0] ?? null;
  const result = { distance: ref?.d ?? null, nearest: ref?.label ?? null, pins, zipsListed: zips.length > 0 };

  if (!zips.length && !allPins.length) return { ...result, in_area: true as boolean | null };

  const zipOk = zips.length > 0 && !!lead.zip && zips.includes(zip5(lead.zip));
  if (zipOk || match) return { ...result, in_area: true as boolean | null };
  // Pins exist but the lead couldn't be placed on the map: we can't say it's outside them.
  if (allPins.length && !placed) return { ...result, in_area: null as boolean | null };
  if (!lead.zip && !placed) return { ...result, in_area: null as boolean | null };
  return { ...result, in_area: false as boolean | null };
}

/** "Outside all 3 pins: 12.3 mi from Denver, CO (10 mi radius) · 31 mi from Boulder, CO (15 mi radius)" */
function outsideReason(area: ReturnType<typeof checkArea>, zip: string | null | undefined) {
  const zipNote = area.zipsListed ? (zip ? `; ZIP ${zip} not on the list` : "; no ZIP") : "";
  if (!area.pins.length) return `Outside service area (ZIP ${zip ?? "missing"} not on the list)`;
  const list = area.pins.map((p) => `${p.d} mi from ${p.label} (${p.radius} mi radius)`).join(" · ");
  return area.pins.length === 1
    ? `Outside service area: ${list}${zipNote}`
    : `Outside all ${area.pins.length} pins: ${list}${zipNote}`;
}

export function gradeLead(client: Client, lead: GradeInput): GradeResult {
  const bad: string[] = [];
  const review: string[] = [];
  const incompleteGrade: Grade = client.incomplete_as === "bad" ? "bad" : "review";

  const area = checkArea(client, lead);
  const base = { in_area: area.in_area, distance_miles: area.distance, nearest_area: area.nearest };

  if (area.in_area === false) bad.push(outsideReason(area, lead.zip));

  // Missing or partial address: judge the area if we can place it, otherwise apply the client's setting.
  if (lead.property_status === "no_address" || lead.property_status === "incomplete" || !lead.address) {
    const what = !lead.address
      ? lead.city || lead.zip
        ? "No street address (only city/ZIP)"
        : "No address on the lead"
      : "Incomplete address, can't find the exact house";
    if (bad.length) return { grade: "bad", reasons: [...bad, what], ...base };
    return { grade: incompleteGrade, reasons: [what], ...base };
  }

  if (area.in_area === null) review.push("Couldn't place the address on a map");

  const roof = checksRoof(client.company_type);
  const home = checksHome(client.company_type);
  const limit = (what: string, size: number | null, min: number | null, max: number | null) => {
    if (min == null && max == null) return;
    if (size == null) return review.push(`${what} size not found`);
    if (min != null && size < min) bad.push(`${what} too small (${size.toLocaleString()} sq ft, min ${min.toLocaleString()})`);
    if (max != null && size > max) bad.push(`${what} too large (${size.toLocaleString()} sq ft, max ${max.toLocaleString()})`);
  };
  if (lead.property_status === "found") {
    const allowed = client.allowed_property_types;
    if (home && lead.property_type && allowed.length > 0 && !allowed.includes(lead.property_type)) {
      bad.push(`Property type: ${lead.property_type}`);
    }
    if (roof) limit("Roof", lead.roof_sqft, client.min_roof_sqft, client.max_roof_sqft);
    // Living area when we have it (Redfin/Zillow); otherwise the satellite footprint.
    if (home)
      lead.sqft != null || lead.footprint_sqft == null
        ? limit("Home", lead.sqft, client.min_sqft, client.max_sqft)
        : limit("Home footprint", lead.footprint_sqft, client.min_sqft, client.max_sqft);
  } else if (lead.property_status === "not_found") {
    review.push(roof && home ? "No roof or home data for this address" : roof ? "No roof data for this address" : "No home data for this address");
  } else if (lead.property_status === "error") {
    review.push("Lookup failed, will retry next run");
  } else if (lead.property_status === "pending") {
    review.push("Property lookup pending");
  }

  if (bad.length) return { grade: "bad", reasons: [...bad, ...review], ...base };
  if (review.length) return { grade: "review", reasons: review, ...base };
  return { grade: "good", reasons: ["Meets targeting"], ...base };
}
