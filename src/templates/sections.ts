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
    lede: "Headline CPI-U is the reference line for the rest of the site. Core CPI-U is all items less food and energy. Both series below are not seasonally adjusted. The other major CPI groups are listed and left empty until a file is loaded.",
    seriesIds: [
      "cpi-u-headline",
      "cpi-u-core",
      "cpi-food-and-beverages",
      "cpi-housing",
      "cpi-apparel",
      "cpi-transportation",
      "cpi-medical-care",
      "cpi-recreation",
      "cpi-education-and-communication",
      "cpi-other-goods-and-services",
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
    seriesIds: ["case-shiller", "rents", "mortgage-payment-median-home", "price-to-income"],
  },
];
