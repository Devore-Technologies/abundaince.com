import type { SectionId } from "../schema/index.ts";

export interface SectionPage {
  id: SectionId;
  title: string;
  lede: string;
  seriesIds: readonly string[];
}

export const SECTION_PAGES: readonly SectionPage[] = [
  {
    id: "ai-deflation",
    title: "AI deflation",
    lede: "Prices for model tokens, translation, transcription, images, and freelance coding. Nothing here is drawn until a file has a source, a unit, and a date. A number that attributes a change to AI has to be marked as an estimate, with the method written beside it.",
    seriesIds: [
      "llm-cost-per-million-tokens",
      "machine-translation",
      "speech-transcription",
      "stock-images",
      "freelance-coding-rates",
    ],
  },
  {
    id: "cpi",
    title: "CPI",
    lede: "Headline and core CPI-U, not seasonally adjusted, stay the reference lines. Seasonally adjusted headline and core are the month-to-month series. Each group is shown twice: the seasonally adjusted index, then the not seasonally adjusted index.",
    seriesIds: [
      "cpi-u-headline",
      "cpi-u-core",
      "cpi-u-headline-sa",
      "cpi-u-core-sa",
      "cpi-food",
      "cpi-food-at-home",
      "cpi-food-away-from-home",
      "cpi-energy",
      "cpi-housing",
      "cpi-shelter",
      "cpi-apparel",
      "cpi-transportation",
      "cpi-medical-care",
      "cpi-recreation",
      "cpi-education-and-communication",
      "cpi-other-goods-and-services",
      "cpi-commodities",
      "cpi-services",
      "cpi-food-nsa",
      "cpi-food-at-home-nsa",
      "cpi-food-away-from-home-nsa",
      "cpi-energy-nsa",
      "cpi-housing-nsa",
      "cpi-shelter-nsa",
      "cpi-apparel-nsa",
      "cpi-transportation-nsa",
      "cpi-medical-care-nsa",
      "cpi-recreation-nsa",
      "cpi-education-and-communication-nsa",
      "cpi-other-goods-and-services-nsa",
      "cpi-commodities-nsa",
      "cpi-services-nsa",
    ],
  },
  {
    id: "realflation",
    title: "Realflation",
    lede: "Household prices from public BLS average prices and CPI item indexes, and the EIA weekly regular gasoline price. Each one is charted against headline CPI. Item indexes that FRED does not publish come from the BLS public API, which returns ten years without a registration key. Earlier history is not estimated.",
    seriesIds: [
      "groceries",
      "eggs",
      "beef",
      "gasoline",
      "electricity",
      "car-insurance",
      "home-insurance",
      "health-insurance",
      "childcare",
      "college",
      "new-cars",
      "used-cars",
    ],
  },
  {
    id: "housing",
    title: "Housing",
    lede: "Public home prices, rents, the mortgage rate, and two derived lines. The FHFA purchase-only index is the home-price line. The mortgage payment and the price-to-income ratio are calculated from Census new-home prices and are labeled derived. A period with a missing input is left blank.",
    seriesIds: [
      "fhfa-purchase-only",
      "rents",
      "owners-equivalent-rent",
      "new-home-price",
      "new-home-price-quarterly",
      "mortgage-rate",
      "household-income",
      "mortgage-payment-median-home",
      "price-to-income",
    ],
  },
];
