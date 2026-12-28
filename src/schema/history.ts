/**
 * Longer official series attached to an existing chart.
 * Never spliced into the host series. Not listed as extra Price Board rows.
 */

export interface HistoryAttachment {
  /** Existing chart this view hangs off. */
  hostId: string;
  /** Series file id for the longer view. */
  id: string;
  /** Short pill on the usual series. */
  hostLabel: string;
  /** Short pill on the longer view. The start year is filled at render time. */
  historyLabel: string;
  /** One-line note: what this series measures, and what it is not. */
  measure: string;
  /** True when this file exists only as an attached longer view. */
  dedicated: boolean;
}

export const HISTORY_ATTACHMENTS: readonly HistoryAttachment[] = [
  {
    hostId: "rents",
    id: "rents-nsa",
    hostLabel: "Adjusted",
    historyLabel: "Unadjusted",
    measure: "BLS unadjusted rent of primary residence, a price index. Not the seasonally adjusted rent index, and not a dollar rent.",
    dedicated: true,
  },
  {
    hostId: "new-cars",
    id: "new-cars-nsa",
    hostLabel: "Adjusted",
    historyLabel: "Unadjusted",
    measure: "BLS unadjusted new vehicles index. Not the seasonally adjusted new-vehicles index, and not a sticker price.",
    dedicated: true,
  },
  {
    hostId: "eggs",
    id: "eggs-cpi",
    hostLabel: "Dollars",
    historyLabel: "Index",
    measure: "BLS egg price index. Not dollars per dozen.",
    dedicated: true,
  },
  {
    hostId: "beef",
    id: "beef-cpi",
    hostLabel: "Dollars",
    historyLabel: "Index",
    measure: "BLS beef and veal price index. Not dollars per pound of ground beef.",
    dedicated: true,
  },
  {
    hostId: "electricity",
    id: "electricity-cpi",
    hostLabel: "Dollars",
    historyLabel: "Index",
    measure: "BLS electricity price index. Not dollars per kilowatt-hour. Same series as the Chart of the Century electricity line.",
    dedicated: true,
  },
  {
    hostId: "gasoline",
    id: "gasoline-cpi",
    hostLabel: "Dollars",
    historyLabel: "Index",
    measure: "BLS gasoline price index for all types. Not dollars per gallon of regular gasoline.",
    dedicated: true,
  },
  {
    hostId: "fhfa-purchase-only",
    id: "fhfa-all-transactions",
    hostLabel: "Purchases",
    historyLabel: "All sales",
    measure: "FHFA all-transactions house price index. Quarterly, not seasonally adjusted. Includes refinance appraisals, not only purchases.",
    dedicated: true,
  },
  {
    hostId: "childcare",
    id: "childcare-pce",
    hostLabel: "Monthly CPI",
    historyLabel: "Annual",
    measure: "BEA annual child care price index. Not the monthly BLS day-care CPI. Years stay years; they are not turned into months.",
    dedicated: true,
  },
  {
    hostId: "groceries",
    id: "cpi-food-at-home-nsa",
    hostLabel: "Adjusted",
    historyLabel: "Unadjusted",
    measure: "BLS unadjusted food-at-home index. Not the seasonally adjusted groceries index.",
    dedicated: false,
  },
  {
    hostId: "cpi-apparel",
    id: "cpi-apparel-nsa",
    hostLabel: "Adjusted",
    historyLabel: "Unadjusted",
    measure: "BLS unadjusted apparel index. Same category as the seasonally adjusted series, with a longer published history.",
    dedicated: false,
  },
  {
    hostId: "cpi-commodities",
    id: "cpi-commodities-nsa",
    hostLabel: "Adjusted",
    historyLabel: "Unadjusted",
    measure: "BLS unadjusted commodities index. Same category as the seasonally adjusted series, with a longer published history.",
    dedicated: false,
  },
  {
    hostId: "cpi-food-at-home",
    id: "cpi-food-at-home-nsa",
    hostLabel: "Adjusted",
    historyLabel: "Unadjusted",
    measure: "BLS unadjusted food-at-home index. Same category as the seasonally adjusted series, with a longer published history.",
    dedicated: false,
  },
  {
    hostId: "cpi-food",
    id: "cpi-food-nsa",
    hostLabel: "Adjusted",
    historyLabel: "Unadjusted",
    measure: "BLS unadjusted food index. Same category as the seasonally adjusted series, with a longer published history.",
    dedicated: false,
  },
  {
    hostId: "cpi-medical-care",
    id: "cpi-medical-care-nsa",
    hostLabel: "Adjusted",
    historyLabel: "Unadjusted",
    measure: "BLS unadjusted medical-care index. Same category as the seasonally adjusted series, with a longer published history.",
    dedicated: false,
  },
  {
    hostId: "cpi-services",
    id: "cpi-services-nsa",
    hostLabel: "Adjusted",
    historyLabel: "Unadjusted",
    measure: "BLS unadjusted services index. Same category as the seasonally adjusted series, with a longer published history.",
    dedicated: false,
  },
  {
    hostId: "cpi-shelter",
    id: "cpi-shelter-nsa",
    hostLabel: "Adjusted",
    historyLabel: "Unadjusted",
    measure: "BLS unadjusted shelter index. Same category as the seasonally adjusted series, with a longer published history.",
    dedicated: false,
  },
  {
    hostId: "cpi-transportation",
    id: "cpi-transportation-nsa",
    hostLabel: "Adjusted",
    historyLabel: "Unadjusted",
    measure: "BLS unadjusted transportation index. Same category as the seasonally adjusted series, with a longer published history.",
    dedicated: false,
  },
  {
    hostId: "cpi-u-headline-sa",
    id: "cpi-u-headline",
    hostLabel: "Adjusted",
    historyLabel: "Unadjusted",
    measure: "BLS unadjusted headline CPI-U. Same all-items index as the seasonally adjusted series, with a longer published history.",
    dedicated: false,
  },
  {
    hostId: "cpi-u-core-sa",
    id: "cpi-u-core",
    hostLabel: "Adjusted",
    historyLabel: "Unadjusted",
    measure: "BLS unadjusted core CPI-U. Same category as the seasonally adjusted series, with a longer published history.",
    dedicated: false,
  },
  {
    hostId: "cpi-food-away-from-home",
    id: "cpi-food-away-from-home-nsa",
    hostLabel: "Adjusted",
    historyLabel: "Unadjusted",
    measure: "BLS unadjusted food-away-from-home index. Same category as the seasonally adjusted series, with a longer published history.",
    dedicated: false,
  },
  {
    hostId: "cpi-energy",
    id: "cpi-energy-nsa",
    hostLabel: "Adjusted",
    historyLabel: "Unadjusted",
    measure: "BLS unadjusted energy index. Same category as the seasonally adjusted series, with a longer published history.",
    dedicated: false,
  },
  {
    hostId: "cpi-housing",
    id: "cpi-housing-nsa",
    hostLabel: "Adjusted",
    historyLabel: "Unadjusted",
    measure: "BLS unadjusted housing index. Same category as the seasonally adjusted series, with a longer published history.",
    dedicated: false,
  },
  {
    hostId: "cpi-recreation",
    id: "cpi-recreation-nsa",
    hostLabel: "Adjusted",
    historyLabel: "Unadjusted",
    measure: "BLS unadjusted recreation index. Same category as the seasonally adjusted series, with a longer published history.",
    dedicated: false,
  },
  {
    hostId: "cpi-education-and-communication",
    id: "cpi-education-and-communication-nsa",
    hostLabel: "Adjusted",
    historyLabel: "Unadjusted",
    measure: "BLS unadjusted education-and-communication index. Same category as the seasonally adjusted series, with a longer published history.",
    dedicated: false,
  },
  {
    hostId: "cpi-other-goods-and-services",
    id: "cpi-other-goods-and-services-nsa",
    hostLabel: "Adjusted",
    historyLabel: "Unadjusted",
    measure: "BLS unadjusted other-goods-and-services index. Same category as the seasonally adjusted series, with a longer published history.",
    dedicated: false,
  },
];

export function historyForHost(hostId: string): HistoryAttachment | undefined {
  return HISTORY_ATTACHMENTS.find((item) => item.hostId === hostId);
}

export function dedicatedHistoryIds(): string[] {
  return HISTORY_ATTACHMENTS.filter((item) => item.dedicated).map((item) => item.id);
}

export function isDedicatedHistory(id: string): boolean {
  return HISTORY_ATTACHMENTS.some((item) => item.dedicated && item.id === id);
}

export function hostsForHistory(id: string): HistoryAttachment[] {
  return HISTORY_ATTACHMENTS.filter((item) => item.id === id);
}
