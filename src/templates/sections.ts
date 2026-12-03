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
    lede: "Headline and core CPI-U, not seasonally adjusted, stay the reference lines. Seasonally adjusted headline and core are the month-to-month series. The other indexes are seasonally adjusted U.S. city averages.",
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
    ],
  },
  {
    id: "realflation",
    title: "Realflation",
    lede: "Single prices and bills a household can point at: food, fuel, power, insurance, childcare, tuition, and cars. Each one will be charted against headline CPI once its source file is loaded.",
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
    ],
  },
  {
    id: "housing",
    title: "Housing",
    lede: "Sale prices, rents, the mortgage payment on a median home, and the ratio of price to income. None of these files are loaded yet.",
    seriesIds: ["rents", "mortgage-payment-median-home", "price-to-income"],
  },
];
