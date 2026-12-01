export type Grade = "good" | "bad" | "review";

/** Roofing clients are judged on roof size (Google Solar). Home improvement on home size (scraped from listing sites). */
export type CompanyType = "roofing" | "home_improvement" | "both";
export const COMPANY_LABEL: Record<CompanyType, string> = {
  roofing: "Roofing",
  home_improvement: "Home improvement",
  both: "Roofing + home improvement",
};
export const sizeLabel = (t: CompanyType) => (t === "roofing" ? "Roof size" : t === "home_improvement" ? "Home size" : "Roof / home size");
export const checksRoof = (t: CompanyType) => t !== "home_improvement";
export const checksHome = (t: CompanyType) => t !== "roofing";

export type ClientStatus = "active" | "paused" | "lost";
export const CLIENT_STATUSES: { key: ClientStatus; label: string }[] = [
  { key: "active", label: "Active" },
  { key: "paused", label: "Paused" },
  { key: "lost", label: "Lost" },
];
export const statusOf = (v: unknown): ClientStatus => (v === "paused" || v === "lost" ? v : "active");

export const PROPERTY_TYPES = [
  "Single Family",
  "Townhouse",
  "Condo",
  "Multi-Family",
  "Manufactured",
  "Apartment",
  "Land",
] as const;

/** Everything the team sets up once per client. */
export interface Client {
  id: string;
  name: string;
  company_type: CompanyType;
  /** active = synced every Monday. paused / lost = kept for history, not synced. */
  status: ClientStatus;
  /** GHL sub-account (location) ID. */
  ghl_location_id: string;
  /** GHL Private Integration token for that sub-account. Never sent to the browser. */
  ghl_token: string | null;
  /** Service area: any of these ZIPs counts as in-area. */
  target_zips: string[];
  /** Service area: or inside any of these pins (like Facebook location targeting). */
  areas: Area[];
  /** How leads with a missing or incomplete address are graded. */
  incomplete_as: "review" | "bad";
  /** Home (living area) sq ft limits: home improvement and both. */
  min_sqft: number | null;
  max_sqft: number | null;
  /** Roof sq ft limits: roofing and both. */
  min_roof_sqft: number | null;
  max_roof_sqft: number | null;
  /** Home improvement only. Empty = any property type allowed. */
  allowed_property_types: string[];
  notes: string | null;
  last_synced_at: string | null;
  last_sync_error: string | null;
  created_at: string;
}

export interface Area {
  /** What the team typed: a city, an address, or "lat, lng" from a Facebook pin. */
  label: string;
  lat: number;
  lng: number;
  radius_miles: number;
  /** Where Google placed a typed city/address (e.g. "Columbus, OH, USA"), so a wrong match is easy to spot. */
  resolved?: string | null;
}

/**
 * incomplete: the address only resolves to a street, city or ZIP (no house number),
 * so the location is approximate and the roof/home can't be measured.
 */
export type PropertyStatus = "pending" | "found" | "not_found" | "no_address" | "incomplete" | "error";

export interface Lead {
  id: string;
  client_id: string;
  ghl_contact_id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  source: string | null;
  lead_created_at: string;

  // Property lookup
  property_status: PropertyStatus;
  formatted_address: string | null;
  lat: number | null;
  lng: number | null;
  sqft: number | null;
  property_type: string | null;
  year_built: number | null;
  roof_sqft: number | null;
  roof_pitch: number | null;
  /** Building footprint from Google Solar: ground area, one floor, includes attached garage. */
  footprint_sqft: number | null;
  /** Where the size came from: "Google Solar", "Redfin", "Zillow". */
  size_source: string | null;
  distance_miles: number | null;
  /** Label of the closest pin. */
  nearest_area: string | null;
  in_area: boolean | null;

  // Engagement (from GHL conversations + appointments)
  responsive: boolean;
  first_inbound_at: string | null;
  client_responded: boolean;
  first_response_at: string | null;
  booked: boolean;
  appointment_at: string | null;
  appointment_status: string | null;
  engagement_checked_at: string | null;

  // Result
  grade: Grade;
  reasons: string[];
  override_grade: Grade | null;
  override_note: string | null;
  updated_at: string;
}

export interface PropertyResult {
  status: PropertyStatus;
  formatted_address: string | null;
  lat: number | null;
  lng: number | null;
  zip: string | null;
  sqft: number | null;
  property_type: string | null;
  year_built: number | null;
  roof_sqft: number | null;
  roof_pitch: number | null;
  footprint_sqft: number | null;
  size_source: string | null;
}

export const finalGrade = (l: Pick<Lead, "grade" | "override_grade">): Grade =>
  l.override_grade ?? l.grade;
