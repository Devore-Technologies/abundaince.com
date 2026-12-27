/**
 * Household basket. Public BLS and EIA series only. Writes nothing.
 */

import type { Series } from "../schema/index.ts";
import { fetchBlsItems, type BlsItemSpec } from "./bls.ts";
import { fetchPublicFredSeries, type PublicFredSpec } from "./fred.ts";

const USER_AGENT = "abundAInce-fetch/0.1 (public price tracker)";
const BLS = "U.S. Bureau of Labor Statistics";
const EIA = "U.S. Energy Information Administration";
const EIA_GASOLINE_URL = "https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s=EMM_EPMR_PTE_NUS_DPG&f=W";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const FRED_SPECS: readonly PublicFredSpec[] = [
  { id: "groceries", title: "Groceries", section: "realflation", seriesId: "CUSR0000SAF11", sourceOrg: BLS, seasonalAdjustment: "Seasonally Adjusted" },
  { id: "eggs", title: "Eggs", section: "realflation", seriesId: "APU0000708111", sourceOrg: BLS, seasonalAdjustment: "Not Seasonally Adjusted" },
  { id: "beef", title: "Ground beef", section: "realflation", seriesId: "APU0000703112", sourceOrg: BLS, seasonalAdjustment: "Not Seasonally Adjusted" },
  { id: "gasoline", title: "Gasoline", section: "realflation", seriesId: "GASREGW", sourceOrg: EIA, seasonalAdjustment: "Not Seasonally Adjusted" },
  { id: "electricity", title: "Electricity", section: "realflation", seriesId: "APU000072610", sourceOrg: BLS, seasonalAdjustment: "Not Seasonally Adjusted" },
  { id: "home-insurance", title: "Tenants and household insurance", section: "realflation", seriesId: "CUUR0000SEHD", sourceOrg: BLS, seasonalAdjustment: "Not Seasonally Adjusted" },
  { id: "new-cars", title: "New vehicles", section: "realflation", seriesId: "CUSR0000SETA01", sourceOrg: BLS, seasonalAdjustment: "Seasonally Adjusted" },
  { id: "used-cars", title: "Used cars and trucks", section: "realflation", seriesId: "CUSR0000SETA02", sourceOrg: BLS, seasonalAdjustment: "Seasonally Adjusted" },
];

const BLS_SPECS: readonly BlsItemSpec[] = [
  { id: "car-insurance", title: "Motor vehicle insurance", section: "realflation", seriesId: "CUUR0000SETE", seasonalCode: "U" },
  {
    id: "health-insurance",
    title: "Health insurance",
    section: "realflation",
    seriesId: "CUUR0000SEME",
    seasonalCode: "U",
    descriptionNote:
      "This BLS index measures what insurers keep after they pay claims, not the premium a household pays. The MEPS-IC family-premium series on this site track the actual yearly employer-sponsored premium.",
  },
  { id: "childcare", title: "Day care and preschool", section: "realflation", seriesId: "CUUR0000SEEB03", seasonalCode: "U" },
  { id: "college", title: "College tuition and fees", section: "realflation", seriesId: "CUUR0000SEEB01", seasonalCode: "U" },
];

export async function fetchBasket(retrieved = new Date().toISOString().slice(0, 10)): Promise<Series[]> {
  const fred: Series[] = [];
  for (const spec of FRED_SPECS) {
    const series = await fetchPublicFredSeries(spec, retrieved);
    fred.push(spec.id === "gasoline" ? await confirmEiaGasoline(series) : series);
  }
  const bls = await fetchBlsItems(BLS_SPECS, retrieved);
  return [...fred, ...bls];
}

async function confirmEiaGasoline(series: Series): Promise<Series> {
  if (series.status !== "available") return series;
  const latest = [...series.observations].reverse().find((observation) => observation.value !== null);
  if (!latest || latest.value === null) {
    return missingGasoline("the FRED CSV has no published gasoline price");
  }
  try {
    const response = await fetch(EIA_GASOLINE_URL, {
      headers: { accept: "text/html", "user-agent": USER_AGENT },
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) throw new Error(`EIA gasoline page failed (${response.status})`);
    const html = await response.text();
    if (!html.includes("Weekly U.S. Regular All Formulations Retail Gasoline Prices")) {
      throw new Error("EIA page is not the weekly regular all-formulations gasoline price");
    }
    const month = MONTHS[Number(latest.date.slice(5, 7)) - 1];
    const rowLabel = `${latest.date.slice(0, 4)}-${month}`;
    const rowAt = html.indexOf(rowLabel);
    if (rowAt < 0) throw new Error(`EIA page has no row for ${rowLabel}`);
    const row = html.slice(rowAt, rowAt + 1500);
    const week = `${latest.date.slice(5, 7)}/${latest.date.slice(8, 10)}`;
    if (!row.includes(week) || !row.includes(String(latest.value))) {
      throw new Error(`EIA page does not show ${latest.value} for the week of ${latest.date}`);
    }
    return {
      ...series,
      source_url: EIA_GASOLINE_URL,
      method_notes: `${series.method_notes} EIA series EMM_EPMR_PTE_NUS_DPG is the weekly U.S. regular all-formulations retail gasoline price. The EIA page printed ${latest.value} for the week of ${latest.date}, the same value as this file.`,
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return missingGasoline(reason);
  }
}

function missingGasoline(reason: string): Series {
  const detail = reason.replace(/\s+/g, " ").trim().slice(0, 400);
  return {
    schema_version: 1,
    id: "gasoline",
    title: "Gasoline",
    section: "realflation",
    description: `Series not available. ${detail}`,
    status: "missing",
    source_org: EIA,
    source_url: EIA_GASOLINE_URL,
    series_id: "GASREGW",
    units: "",
    frequency: "",
    last_updated: "",
    method_notes: "",
    estimate: false,
    ai_attribution: false,
    gap_treatment: "none",
    observations: [],
  };
}
