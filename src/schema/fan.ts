/** Chart of the Century series ids. Shared by fetch, validator, and charts. */

export const HEADLINE_ID = "headline-cpi";
export const SMARTPHONES_ID = "smartphones";
export const FAN_WINDOWS = ["2000", "2020", "max"] as const;
export type FanWindow = (typeof FAN_WINDOWS)[number];
export const WINDOW_START: Record<Exclude<FanWindow, "max">, string> = {
  "2000": "2000-01-01",
  "2020": "2020-01-01",
};

export interface FanSpec {
  id: string;
  seriesId: string;
  title: string;
  shortLabel: string;
  role: "baseline" | "item";
}

export const FAN_SPECS: readonly FanSpec[] = [
  { id: "headline-cpi", seriesId: "CUUR0000SA0", title: "Headline CPI", shortLabel: "Official CPI", role: "baseline" },
  { id: "hospital-services", seriesId: "CUUR0000SEMD01", title: "Hospital services", shortLabel: "Hospital", role: "item" },
  { id: "motor-vehicle-insurance", seriesId: "CUUR0000SETE", title: "Motor vehicle insurance", shortLabel: "Car insurance", role: "item" },
  { id: "college-tuition", seriesId: "CUUR0000SEEB01", title: "College tuition and fees", shortLabel: "College tuition", role: "item" },
  { id: "childcare", seriesId: "CUUR0000SEEB03", title: "Childcare", shortLabel: "Childcare", role: "item" },
  { id: "electricity", seriesId: "CUUR0000SEHF01", title: "Electricity", shortLabel: "Electricity", role: "item" },
  { id: "sporting-events", seriesId: "CUUR0000SS62032", title: "Admission to sporting events", shortLabel: "Sporting events", role: "item" },
  { id: "shelter", seriesId: "CUUR0000SAH1", title: "Shelter", shortLabel: "Shelter", role: "item" },
  { id: "movies-concerts", seriesId: "CUUR0000SS62031", title: "Admission to movies, theaters, and concerts", shortLabel: "Movies/concerts", role: "item" },
  { id: "food-at-home", seriesId: "CUUR0000SAF11", title: "Food at home", shortLabel: "Food at home", role: "item" },
  { id: "wireless-telephone", seriesId: "CUUR0000SEED03", title: "Wireless telephone services", shortLabel: "Wireless", role: "item" },
  { id: "computer-software", seriesId: "CUUR0000SEEE02", title: "Computer software and accessories", shortLabel: "Software", role: "item" },
  { id: "toys", seriesId: "CUUR0000SERE01", title: "Toys", shortLabel: "Toys", role: "item" },
  { id: "computers", seriesId: "CUUR0000SEEE01", title: "Computers and peripherals", shortLabel: "Computers", role: "item" },
  { id: "televisions", seriesId: "CUUR0000SERA01", title: "Televisions", shortLabel: "Televisions", role: "item" },
  { id: "smartphones", seriesId: "CUUR0000SSEE041", title: "Smartphones", shortLabel: "Smartphones", role: "item" },
];
