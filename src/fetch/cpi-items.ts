/**
 * Seasonally adjusted CPI-U groups. Writes nothing.
 * An ID that does not resolve becomes an unavailable series. It does not get a guessed value.
 */

import type { Series } from "../schema/index.ts";
import { fetchPublicFredSeries, type PublicFredSpec } from "./fred.ts";

const BLS = "U.S. Bureau of Labor Statistics";
const SA = "Seasonally Adjusted" as const;
const NSA = "Not Seasonally Adjusted" as const;

export const CPI_ITEM_SPECS: readonly PublicFredSpec[] = [
  { id: "cpi-u-headline-sa", title: "Headline CPI-U (SA)", section: "cpi", seriesId: "CPIAUCSL", sourceOrg: BLS, seasonalAdjustment: SA },
  { id: "cpi-u-core-sa", title: "Core CPI-U (SA)", section: "cpi", seriesId: "CPILFESL", sourceOrg: BLS, seasonalAdjustment: SA },
  { id: "cpi-food", title: "Food", section: "cpi", seriesId: "CPIUFDSL", sourceOrg: BLS, seasonalAdjustment: SA },
  { id: "cpi-food-at-home", title: "Food at home", section: "cpi", seriesId: "CUSR0000SAF11", sourceOrg: BLS, seasonalAdjustment: SA },
  { id: "cpi-food-away-from-home", title: "Food away from home", section: "cpi", seriesId: "CUSR0000SEFV", sourceOrg: BLS, seasonalAdjustment: SA },
  { id: "cpi-energy", title: "Energy", section: "cpi", seriesId: "CPIENGSL", sourceOrg: BLS, seasonalAdjustment: SA },
  { id: "cpi-housing", title: "Housing", section: "cpi", seriesId: "CPIHOSSL", sourceOrg: BLS, seasonalAdjustment: SA },
  { id: "cpi-shelter", title: "Shelter", section: "cpi", seriesId: "CUSR0000SAH1", sourceOrg: BLS, seasonalAdjustment: SA },
  { id: "cpi-apparel", title: "Apparel", section: "cpi", seriesId: "CPIAPPSL", sourceOrg: BLS, seasonalAdjustment: SA },
  { id: "cpi-transportation", title: "Transportation", section: "cpi", seriesId: "CPITRNSL", sourceOrg: BLS, seasonalAdjustment: SA },
  { id: "cpi-medical-care", title: "Medical care", section: "cpi", seriesId: "CPIMEDSL", sourceOrg: BLS, seasonalAdjustment: SA },
  { id: "cpi-recreation", title: "Recreation", section: "cpi", seriesId: "CPIRECSL", sourceOrg: BLS, seasonalAdjustment: SA },
  { id: "cpi-education-and-communication", title: "Education and communication", section: "cpi", seriesId: "CPIEDUSL", sourceOrg: BLS, seasonalAdjustment: SA },
  { id: "cpi-other-goods-and-services", title: "Other goods and services", section: "cpi", seriesId: "CPIOGSSL", sourceOrg: BLS, seasonalAdjustment: SA },
  { id: "cpi-commodities", title: "Commodities", section: "cpi", seriesId: "CUSR0000SAC", sourceOrg: BLS, seasonalAdjustment: SA },
  { id: "cpi-services", title: "Services", section: "cpi", seriesId: "CUSR0000SAS", sourceOrg: BLS, seasonalAdjustment: SA },
  { id: "cpi-food-nsa", title: "Food (NSA)", section: "cpi", seriesId: "CPIUFDNS", sourceOrg: BLS, seasonalAdjustment: NSA },
  { id: "cpi-food-at-home-nsa", title: "Food at home (NSA)", section: "cpi", seriesId: "CUUR0000SAF11", sourceOrg: BLS, seasonalAdjustment: NSA },
  { id: "cpi-food-away-from-home-nsa", title: "Food away from home (NSA)", section: "cpi", seriesId: "CUUR0000SEFV", sourceOrg: BLS, seasonalAdjustment: NSA },
  { id: "cpi-energy-nsa", title: "Energy (NSA)", section: "cpi", seriesId: "CPIENGNS", sourceOrg: BLS, seasonalAdjustment: NSA },
  { id: "cpi-housing-nsa", title: "Housing (NSA)", section: "cpi", seriesId: "CPIHOSNS", sourceOrg: BLS, seasonalAdjustment: NSA },
  { id: "cpi-shelter-nsa", title: "Shelter (NSA)", section: "cpi", seriesId: "CUUR0000SAH1", sourceOrg: BLS, seasonalAdjustment: NSA },
  { id: "cpi-apparel-nsa", title: "Apparel (NSA)", section: "cpi", seriesId: "CPIAPPNS", sourceOrg: BLS, seasonalAdjustment: NSA },
  { id: "cpi-transportation-nsa", title: "Transportation (NSA)", section: "cpi", seriesId: "CPITRNNS", sourceOrg: BLS, seasonalAdjustment: NSA },
  { id: "cpi-medical-care-nsa", title: "Medical care (NSA)", section: "cpi", seriesId: "CPIMEDNS", sourceOrg: BLS, seasonalAdjustment: NSA },
  { id: "cpi-recreation-nsa", title: "Recreation (NSA)", section: "cpi", seriesId: "CPIRECNS", sourceOrg: BLS, seasonalAdjustment: NSA },
  { id: "cpi-education-and-communication-nsa", title: "Education and communication (NSA)", section: "cpi", seriesId: "CPIEDUNS", sourceOrg: BLS, seasonalAdjustment: NSA },
  { id: "cpi-other-goods-and-services-nsa", title: "Other goods and services (NSA)", section: "cpi", seriesId: "CPIOGSNS", sourceOrg: BLS, seasonalAdjustment: NSA },
  { id: "cpi-commodities-nsa", title: "Commodities (NSA)", section: "cpi", seriesId: "CUUR0000SAC", sourceOrg: BLS, seasonalAdjustment: NSA },
  { id: "cpi-services-nsa", title: "Services (NSA)", section: "cpi", seriesId: "CUUR0000SAS", sourceOrg: BLS, seasonalAdjustment: NSA },
];

export async function fetchCpiItems(now = new Date()): Promise<Series[]> {
  const retrieved = now.toISOString().slice(0, 10);
  const seriesList: Series[] = [];
  for (const spec of CPI_ITEM_SPECS) {
    const series = await fetchPublicFredSeries(spec, retrieved);
    seriesList.push(series);
  }
  return seriesList;
}
