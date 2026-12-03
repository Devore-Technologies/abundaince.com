/**
 * Public housing series and two derived lines. Writes nothing.
 * Derived values use only published inputs from the same period.
 */

import type { Series } from "../schema/index.ts";
import { fetchPublicFredSeries, type PublicFredSpec } from "./fred.ts";

const BLS = "U.S. Bureau of Labor Statistics";
const CENSUS = "U.S. Census Bureau";
const FHFA = "U.S. Federal Housing Finance Agency";
const FREDDIE = "Freddie Mac";

const HOUSING_SPECS: readonly PublicFredSpec[] = [
  { id: "fhfa-purchase-only", title: "FHFA purchase-only house price index", section: "housing", seriesId: "HPIPONM226S", sourceOrg: FHFA, seasonalAdjustment: "Seasonally Adjusted" },
  { id: "rents", title: "Rent of primary residence", section: "housing", seriesId: "CUSR0000SEHA", sourceOrg: BLS, seasonalAdjustment: "Seasonally Adjusted" },
  { id: "owners-equivalent-rent", title: "Owners' equivalent rent", section: "housing", seriesId: "CUSR0000SEHC", sourceOrg: BLS, seasonalAdjustment: "Seasonally Adjusted" },
  { id: "new-home-price", title: "Median new-home price", section: "housing", seriesId: "MSPNHSUS", sourceOrg: CENSUS, seasonalAdjustment: "Not Seasonally Adjusted" },
  { id: "new-home-price-quarterly", title: "Median new-home price, quarterly", section: "housing", seriesId: "MSPUS", sourceOrg: CENSUS, seasonalAdjustment: "Not Seasonally Adjusted" },
  { id: "mortgage-rate", title: "30-year fixed mortgage rate", section: "housing", seriesId: "MORTGAGE30US", sourceOrg: FREDDIE, seasonalAdjustment: "Not Seasonally Adjusted" },
  { id: "household-income", title: "Median household income", section: "housing", seriesId: "MEHOINUSA646N", sourceOrg: CENSUS, seasonalAdjustment: "Not Seasonally Adjusted" },
];

export const MORTGAGE_FORMULA = "Monthly principal and interest equals the payment on a 30-year fixed loan for 80 percent of the Census median new-home price (MSPNHSUS). The interest rate is the last published Freddie Mac 30-year weekly rate (MORTGAGE30US) in that month, divided by 12. Taxes and insurance are excluded. If the price is blank or that month has no published weekly rate, the payment is null. The rate is not carried into a later month.";

export const PRICE_TO_INCOME_FORMULA = "Price to income is the quarterly Census median new-home price (MSPUS) divided by the Census median household income (MEHOINUSA646N) for the same calendar year. If either published value is missing, the ratio is null. Income from another year is not used.";

export function monthlyPrincipalAndInterest(price: number, annualPercent: number): number {
  const loan = price * 0.8;
  const monthlyRate = annualPercent / 100 / 12;
  const payments = 360;
  if (monthlyRate === 0) return loan / payments;
  const growth = (1 + monthlyRate) ** payments;
  return (loan * monthlyRate * growth) / (growth - 1);
}

export function mortgagePayment(price: Series, rate: Series): Series {
  if (price.status !== "available" || rate.status !== "available") {
    return missingDerived(
      "mortgage-payment-median-home",
      "Mortgage payment on a median home",
      "A published input is missing, so the payment is not calculated.",
    );
  }
  const rates = lastPublishedInMonth(rate);
  const observations = price.observations.map((observation) => {
    const annualPercent = rates.get(observation.date.slice(0, 7));
    if (observation.value === null || annualPercent === undefined) {
      return { date: observation.date, value: null, provenance: "derived" as const };
    }
    return {
      date: observation.date,
      value: monthlyPrincipalAndInterest(observation.value, annualPercent),
      provenance: "derived" as const,
    };
  });
  return derivedSeries({
    id: "mortgage-payment-median-home",
    title: "Mortgage payment on a median home",
    description: `Derived. ${MORTGAGE_FORMULA}`,
    sourceOrg: `${price.source_org} and ${rate.source_org}`,
    sourceUrl: price.source_url,
    seriesId: `${price.series_id}/${rate.series_id}`,
    units: "U.S. Dollars per month",
    frequency: "monthly",
    lastUpdated: laterDate(price.last_updated, rate.last_updated),
    methodNotes: MORTGAGE_FORMULA,
    observations,
  });
}

export function priceToIncome(price: Series, income: Series): Series {
  if (price.status !== "available" || income.status !== "available") {
    return missingDerived(
      "price-to-income",
      "Price to income",
      "A published input is missing, so the ratio is not calculated.",
    );
  }
  const incomeByYear = new Map(income.observations.map((observation) => [observation.date.slice(0, 4), observation.value]));
  const observations = price.observations.map((observation) => {
    const annualIncome = incomeByYear.get(observation.date.slice(0, 4));
    if (observation.value === null || annualIncome === undefined || annualIncome === null || annualIncome === 0) {
      return { date: observation.date, value: null, provenance: "derived" as const };
    }
    return { date: observation.date, value: observation.value / annualIncome, provenance: "derived" as const };
  });
  return derivedSeries({
    id: "price-to-income",
    title: "Price to income",
    description: `Derived. ${PRICE_TO_INCOME_FORMULA}`,
    sourceOrg: price.source_org,
    sourceUrl: price.source_url,
    seriesId: `${price.series_id}/${income.series_id}`,
    units: "Ratio of median new-home price to median household income",
    frequency: price.frequency,
    lastUpdated: laterDate(price.last_updated, income.last_updated),
    methodNotes: PRICE_TO_INCOME_FORMULA,
    observations,
  });
}

export async function fetchHousing(retrieved = new Date().toISOString().slice(0, 10)): Promise<Series[]> {
  const loaded: Series[] = [];
  for (const spec of HOUSING_SPECS) {
    const series = await fetchPublicFredSeries(spec, retrieved);
    loaded.push(spec.id === "mortgage-rate" ? citeFreddieMac(series) : series);
  }
  const byId = new Map(loaded.map((series) => [series.id, series]));
  const price = byId.get("new-home-price");
  const rate = byId.get("mortgage-rate");
  const quarterly = byId.get("new-home-price-quarterly");
  const income = byId.get("household-income");
  if (!price || !rate || !quarterly || !income) throw new Error("housing inputs were not fetched");
  return [...loaded, mortgagePayment(price, rate), priceToIncome(quarterly, income)];
}

function citeFreddieMac(series: Series): Series {
  if (series.status !== "available") return series;
  return {
    ...series,
    method_notes: `${series.method_notes} Freddie Mac Primary Mortgage Market Survey. FRED marks this series copyrighted, citation required. This file cites Freddie Mac and stores the published weekly rate.`,
  };
}

function lastPublishedInMonth(series: Series): Map<string, number> {
  const chosen = new Map<string, { date: string; value: number }>();
  for (const observation of series.observations) {
    if (observation.value === null) continue;
    const month = observation.date.slice(0, 7);
    const previous = chosen.get(month);
    if (!previous || observation.date > previous.date) chosen.set(month, { date: observation.date, value: observation.value });
  }
  return new Map([...chosen].map(([month, observation]) => [month, observation.value]));
}

function laterDate(left: string, right: string): string {
  return left > right ? left : right;
}

function derivedSeries(input: {
  id: string;
  title: string;
  description: string;
  sourceOrg: string;
  sourceUrl: string;
  seriesId: string;
  units: string;
  frequency: string;
  lastUpdated: string;
  methodNotes: string;
  observations: Series["observations"];
}): Series {
  return {
    schema_version: 1,
    id: input.id,
    title: input.title,
    section: "housing",
    description: input.description,
    status: input.observations.some((observation) => observation.value !== null) ? "available" : "missing",
    source_org: input.sourceOrg,
    source_url: input.sourceUrl,
    series_id: input.seriesId,
    units: input.units,
    frequency: input.frequency,
    last_updated: input.lastUpdated,
    method_notes: input.methodNotes,
    estimate: false,
    ai_attribution: false,
    gap_treatment: "none",
    derived: true,
    observations: input.observations,
  };
}

function missingDerived(id: string, title: string, reason: string): Series {
  return {
    schema_version: 1,
    id,
    title,
    section: "housing",
    description: `Series not available. ${reason}`,
    status: "missing",
    source_org: "",
    source_url: "",
    series_id: "",
    units: "",
    frequency: "",
    last_updated: "",
    method_notes: "",
    estimate: false,
    ai_attribution: false,
    gap_treatment: "none",
    derived: true,
    observations: [],
  };
}
