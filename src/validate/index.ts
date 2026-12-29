/** Rejects series that lack a source or that fill, invent, or drop gaps. No I/O. */

import { FAN_SPECS, SMARTPHONES_ID } from "../schema/index.ts";
import { blendPrice } from "../llm/derive.ts";
import { ADA_FALLBACK_NOTE, deriveLeaderMonths, deriveYearlyAnchors, monthsFrom } from "../llm/frontier-leaders.ts";
import { isDroppedEpochReason } from "../llm/types.ts";
import type { FrontierLeaderMonth, FrontierLeaderTransition, FrontierLeadersFile, FrontierModel, FrontierOmitted } from "../llm/types.ts";
import { FREQUENCIES, SECTION_IDS, addMonths, isIsoDate } from "../schema/index.ts";

const SERIES_KEYS = new Set([
  "schema_version",
  "id",
  "title",
  "section",
  "description",
  "status",
  "source_org",
  "source_url",
  "series_id",
  "units",
  "frequency",
  "last_updated",
  "method_notes",
  "estimate",
  "ai_attribution",
  "gap_treatment",
  "derived",
  "observations",
]);

const OBSERVATION_KEYS = new Set(["date", "value", "provenance", "note"]);

const UNAVAILABLE_NOTE = /unavailable|not published|no observation/i;

export function validateSeries(input: unknown, filename?: string): string[] {
  const errors: string[] = [];
  if (!isRecord(input)) return ["series is not an object"];

  for (const key of Object.keys(input)) {
    if (!SERIES_KEYS.has(key)) errors.push(`unexpected field ${key}`);
  }

  const id = typeof input.id === "string" && input.id.trim() ? input.id.trim() : (filename ?? "series");
  if (typeof input.id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.id)) {
    errors.push(`${id}: id must be kebab-case`);
  }
  if (filename && input.id !== filename.replace(/\.json$/, "")) {
    errors.push(`${id}: id does not match file name ${filename.replace(/\.json$/, "")}`);
  }
  if (input.schema_version !== 1) errors.push(`${id}: schema_version must be 1`);
  if (typeof input.title !== "string" || input.title.trim() === "") errors.push(`${id}: title is required`);
  if (typeof input.description !== "string" || input.description.trim() === "") {
    errors.push(`${id}: description is required`);
  }
  if (typeof input.section !== "string" || !SECTION_IDS.includes(input.section as (typeof SECTION_IDS)[number])) {
    errors.push(`${id}: section is not a known section`);
  }
  if (input.status !== "available" && input.status !== "missing") errors.push(`${id}: status must be available or missing`);
  if (input.gap_treatment !== "none") errors.push(`${id}: gap_treatment must be none`);
  if (typeof input.estimate !== "boolean") errors.push(`${id}: estimate must be boolean`);
  if (typeof input.ai_attribution !== "boolean") errors.push(`${id}: ai_attribution must be boolean`);
  if (input.ai_attribution === true && input.estimate !== true) {
    errors.push(`${id}: estimate must be true when ai_attribution is true`);
  }
  if (input.derived !== undefined && typeof input.derived !== "boolean") {
    errors.push(`${id}: derived must be boolean`);
  }
  const derived = input.derived === true;

  const available = input.status === "available";
  if (available) {
    requireText(errors, id, "source_org", input.source_org);
    requireUrl(errors, id, input.source_url);
    requireText(errors, id, "series_id", input.series_id);
    requireText(errors, id, "units", input.units);
    requireDate(errors, id, "last_updated", input.last_updated);
    requireText(errors, id, "method_notes", input.method_notes);
    if (typeof input.frequency !== "string" || !FREQUENCIES.includes(input.frequency as (typeof FREQUENCIES)[number])) {
      errors.push(`${id}: frequency is required`);
    }
  } else {
    if (typeof input.source_url === "string" && input.source_url.trim() !== "") requireUrl(errors, id, input.source_url);
    if (typeof input.last_updated === "string" && input.last_updated.trim() !== "") {
      requireDate(errors, id, "last_updated", input.last_updated);
    }
  }

  if (!Array.isArray(input.observations)) {
    errors.push(`${id}: observations must be an array`);
    return errors;
  }
  if (!available && input.observations.length > 0) {
    errors.push(`${id}: missing series must not contain observations`);
  }

  const observations = input.observations;
  let published = 0;
  for (const observation of observations) {
    if (!isRecord(observation)) {
      errors.push(`${id}: observation is not an object`);
      continue;
    }
    for (const key of Object.keys(observation)) {
      if (!OBSERVATION_KEYS.has(key)) errors.push(`${id}: unexpected observation field ${key}`);
    }
    if (typeof observation.date !== "string" || !isIsoDate(observation.date)) {
      errors.push(`${id}: observation date is invalid`);
      continue;
    }
    if (observation.value !== null && (typeof observation.value !== "number" || !Number.isFinite(observation.value))) {
      errors.push(`${id}: observation value must be a finite number or null`);
    } else if (typeof observation.value === "number") {
      published += 1;
    }
    const provenance = derived ? "derived" : "source";
    if (observation.provenance !== provenance) {
      errors.push(`${id}: provenance must be ${provenance} (${observation.date})`);
    }
    if (observation.note !== undefined && typeof observation.note !== "string") {
      errors.push(`${id}: note must be a string`);
    }
    if (
      typeof observation.value === "number" &&
      typeof observation.note === "string" &&
      UNAVAILABLE_NOTE.test(observation.note)
    ) {
      errors.push(`${id}: ${observation.date} is marked unavailable but a value is present`);
    }
  }

  if (available && published === 0) errors.push(`${id}: available series has no published value`);
  if (available && typeof input.frequency === "string") {
    checkContinuity(errors, id, input.frequency, observations);
  }
  return errors;
}

function checkContinuity(
  errors: string[],
  id: string,
  frequency: string,
  observations: unknown[],
): void {
  const stepMonths = frequency === "monthly" ? 1 : frequency === "quarterly" ? 3 : frequency === "annual" ? 12 : 0;
  if (stepMonths === 0) {
    let previous = "";
    for (const observation of observations) {
      if (!isRecord(observation) || typeof observation.date !== "string") continue;
      if (previous && observation.date <= previous) {
        errors.push(`${id}: dates must be strictly increasing`);
        return;
      }
      previous = observation.date;
    }
    return;
  }

  const dates: string[] = [];
  for (const observation of observations) {
    if (!isRecord(observation) || typeof observation.date !== "string" || !isIsoDate(observation.date)) continue;
    if (!observation.date.endsWith("-01")) {
      errors.push(`${id}: ${frequency} observations must be dated on the first of the period`);
      return;
    }
    dates.push(observation.date);
  }
  for (let index = 0; index < dates.length; index += 1) {
    const date = dates[index];
    if (index > 0 && date <= dates[index - 1]) {
      errors.push(`${id}: dates must be strictly increasing`);
      return;
    }
    if (index === 0) continue;
    let expected = addMonths(dates[index - 1], stepMonths);
    while (expected < date) {
      errors.push(
        `${id}: ${expected.slice(0, 7)} is absent. Add an observation with value null. Do not insert a calculated number.`,
      );
      expected = addMonths(expected, stepMonths);
      if (errors.length > 40) return;
    }
  }
}

function requireText(errors: string[], id: string, field: string, value: unknown): void {
  if (typeof value !== "string" || value.trim() === "") errors.push(`${id}: ${field} is required`);
}

function requireDate(errors: string[], id: string, field: string, value: unknown): void {
  if (typeof value !== "string" || value.trim() === "") {
    errors.push(`${id}: ${field} is required`);
    return;
  }
  if (!isIsoDate(value)) errors.push(`${id}: ${field} must be YYYY-MM-DD`);
}

function requireUrl(errors: string[], id: string, value: unknown): void {
  if (typeof value !== "string" || value.trim() === "") {
    errors.push(`${id}: source_url is required`);
    return;
  }
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") errors.push(`${id}: source_url is not an http(s) URL`);
  } catch {
    errors.push(`${id}: source_url is not an http(s) URL`);
  }
}

export function validateFrontierFile(input: unknown): string[] {
  const errors: string[] = [];
  if (!isRecord(input)) return ["frontier file is not an object"];
  if (input.schema_version !== 1) errors.push("frontier: schema_version must be 1");
  if (input.source_org !== "Epoch AI") errors.push("frontier: source_org must be Epoch AI");
  requireUrl(errors, "frontier", input.source_url);
  requireUrl(errors, "frontier", input.csv_url);
  if (typeof input.csv_url === "string" && !input.csv_url.includes("benchmarked_models.csv")) {
    errors.push("frontier: csv_url must be Epoch's benchmarked_models.csv");
  }
  if (input.license !== "CC BY 4.0") errors.push("frontier: license must be CC BY 4.0");
  requireUrl(errors, "frontier", input.license_url);
  requireDate(errors, "frontier", "last_updated", input.last_updated);
  requireText(errors, "frontier", "blend_formula", input.blend_formula);
  if (typeof input.blend_formula === "string" && !/3 \* input \+ output/.test(input.blend_formula)) {
    errors.push("frontier: blend_formula must be (3 * input + output) / 4");
  }
  requireText(errors, "frontier", "method_notes", input.method_notes);
  if (typeof input.method_notes === "string" && !/Creative Commons Attribution 4\.0/.test(input.method_notes)) {
    errors.push("frontier: method_notes must credit CC BY 4.0");
  }
  if (!Array.isArray(input.models)) {
    errors.push("frontier: models must be an array");
    return errors;
  }
  if (!Array.isArray(input.omitted_record_setters)) {
    errors.push("frontier: omitted_record_setters must be an array");
    return errors;
  }
  if (input.models.length === 0) errors.push("frontier: models is empty");

  const seen = new Set<string>();
  const events: { id: string; released: string; eci: number; flagged: boolean }[] = [];
  for (const row of input.models) {
    if (!isRecord(row)) {
      errors.push("frontier: model is not an object");
      continue;
    }
    const model = row as unknown as FrontierModel;
    const id = typeof model.id_model_version === "string" ? model.id_model_version : "model";
    if (typeof model.id_model_version !== "string" || model.id_model_version.trim() === "") {
      errors.push("frontier: id_model_version is required");
    } else if (seen.has(model.id_model_version)) {
      errors.push(`frontier: duplicate id_model_version ${model.id_model_version}`);
    } else {
      seen.add(model.id_model_version);
    }
    requireText(errors, id, "name", model.name);
    requireDate(errors, id, "released", model.released);
    if (typeof model.eci !== "number" || !Number.isFinite(model.eci)) errors.push(`${id}: eci must be a finite number`);
    if (typeof model.input_per_million !== "number" || !(model.input_per_million > 0)) {
      errors.push(`${id}: input price must be a published number greater than 0`);
    }
    if (typeof model.output_per_million !== "number" || !(model.output_per_million > 0)) {
      errors.push(`${id}: output price must be a published number greater than 0`);
    }
    if (
      typeof model.input_per_million === "number" &&
      typeof model.output_per_million === "number" &&
      typeof model.blend_per_million === "number"
    ) {
      const expected = Math.round(blendPrice(model.input_per_million, model.output_per_million) * 1_000_000) / 1_000_000;
      if (Math.abs(model.blend_per_million - expected) > 1e-9) {
        errors.push(`${id}: blend_per_million must equal (3 * input + output) / 4`);
      }
    }
    if (typeof model.record_setter !== "boolean") errors.push(`${id}: record_setter must be boolean`);
    if (typeof model.eci === "number" && typeof model.released === "string") {
      events.push({ id, released: model.released, eci: model.eci, flagged: model.record_setter === true });
    }
  }

  for (const row of input.omitted_record_setters) {
    if (!isRecord(row)) {
      errors.push("frontier: omitted record is not an object");
      continue;
    }
    const model = row as unknown as FrontierOmitted;
    const id = typeof model.id_model_version === "string" ? model.id_model_version : "omitted";
    if (typeof model.id_model_version !== "string" || model.id_model_version.trim() === "") {
      errors.push("frontier: omitted id_model_version is required");
    } else if (seen.has(model.id_model_version)) {
      errors.push(`frontier: duplicate id_model_version ${model.id_model_version}`);
    } else {
      seen.add(model.id_model_version);
    }
    if (model.reason !== "no published price" && !isDroppedEpochReason(model.reason)) {
      errors.push(`${id}: omitted reason must be no published price or no longer in Epoch AI data as of an ISO date`);
    }
    requireText(errors, id, "name", model.name);
    requireDate(errors, id, "released", model.released);
    if (typeof model.eci !== "number" || !Number.isFinite(model.eci)) errors.push(`${id}: eci must be a finite number`);
    if ("input_per_million" in row || "output_per_million" in row || "blend_per_million" in row) {
      errors.push(`${id}: omitted record-setter must not include a price`);
    }
    if (typeof model.eci === "number" && typeof model.released === "string" && model.reason === "no published price") {
      events.push({ id, released: model.released, eci: model.eci, flagged: true });
    }
  }

  events.sort((left, right) => {
    if (left.released !== right.released) return left.released < right.released ? -1 : 1;
    if (left.eci !== right.eci) return left.eci - right.eci;
    return left.id < right.id ? -1 : 1;
  });
  let best = Number.NEGATIVE_INFINITY;
  for (const event of events) {
    const isNew = event.eci > best;
    if (isNew) best = event.eci;
    if (isNew !== event.flagged) {
      errors.push(`${event.id}: record_setter does not match a new all-time high ECI`);
    }
  }
  return errors;
}

export function validateFrontierLeadersFile(input: unknown): string[] {
  const errors: string[] = [];
  if (!isRecord(input)) return ["frontier leaders file is not an object"];
  if (input.schema_version !== 1) errors.push("frontier-leaders: schema_version must be 1");
  if (input.id !== "llm-frontier-leaders") errors.push("frontier-leaders: id must be llm-frontier-leaders");
  requireText(errors, "frontier-leaders", "title", input.title);
  requireText(errors, "frontier-leaders", "source_org", input.source_org);
  requireUrl(errors, "frontier-leaders", input.source_url);
  requireUrl(errors, "frontier-leaders", input.csv_url);
  if (input.license !== "CC BY 4.0") errors.push("frontier-leaders: license must be CC BY 4.0");
  requireUrl(errors, "frontier-leaders", input.license_url);
  requireDate(errors, "frontier-leaders", "last_updated", input.last_updated);
  if (input.last_updated !== "2026-12-22") errors.push("frontier-leaders: last_updated must be 2026-12-22");
  requireText(errors, "frontier-leaders", "units", input.units);
  requireText(errors, "frontier-leaders", "blend_formula", input.blend_formula);
  if (typeof input.blend_formula === "string" && !/3 \* input \+ output/.test(input.blend_formula)) {
    errors.push("frontier-leaders: blend_formula must be (3 * input + output) / 4");
  }
  requireText(errors, "frontier-leaders", "method_notes", input.method_notes);
  if (!Array.isArray(input.transitions) || input.transitions.length !== 27) {
    errors.push("frontier-leaders: transitions must list the 27 verified leader changes");
    return errors;
  }
  if (!Array.isArray(input.months) || input.months.length !== 46) {
    errors.push("frontier-leaders: months must cover 2023-03 through 2026-12");
    return errors;
  }
  if (!Array.isArray(input.yearly_anchors) || input.yearly_anchors.length !== 4) {
    errors.push("frontier-leaders: yearly_anchors must be the four year-end points");
    return errors;
  }

  const transitions = input.transitions as FrontierLeaderTransition[];
  for (const row of transitions) {
    if (!isRecord(row)) {
      errors.push("frontier-leaders: transition is not an object");
      continue;
    }
    requireDate(errors, row.name || "transition", "start", row.start);
    if (row.end !== null) requireDate(errors, row.name || "transition", "end", row.end);
    requireText(errors, row.id_model_version || "transition", "name", row.name);
    if (typeof row.eci !== "number" || !Number.isFinite(row.eci)) errors.push(`${row.name}: eci must be a finite number`);
    if (row.price_status === "missing") {
      if (row.input_per_million !== null || row.output_per_million !== null || row.blend_per_million !== null) {
        errors.push(`${row.name}: missing price must stay null`);
      }
    } else if (row.price_status === "priced") {
      if (typeof row.input_per_million !== "number" || typeof row.output_per_million !== "number" || typeof row.blend_per_million !== "number") {
        errors.push(`${row.name}: priced leader must have input, output, and blend`);
      } else {
        const expected = Math.round(blendPrice(row.input_per_million, row.output_per_million) * 1_000_000) / 1_000_000;
        if (Math.abs(row.blend_per_million - expected) > 1e-9) {
          errors.push(`${row.name}: blend_per_million must equal (3 * input + output) / 4`);
        }
      }
    } else {
      errors.push(`${row.name}: price_status must be priced or missing`);
    }
    if (!Array.isArray(row.sources)) errors.push(`${row.name}: sources must be an array`);
  }

  const o1mini = transitions.find((row) => row.id_model_version === "o1-mini-2024-09-12_high");
  if (!o1mini || o1mini.input_per_million !== 3 || o1mini.output_per_million !== 12 || o1mini.blend_per_million !== 5.25) {
    errors.push("frontier-leaders: o1-mini must keep the in-effect $3/$12 price, blend $5.25");
  }
  const o3 = transitions.find((row) => row.id_model_version === "o3-2025-04-16_low");
  if (!o3 || o3.input_per_million !== 10 || o3.output_per_million !== 40 || o3.blend_per_million !== 17.5) {
    errors.push("frontier-leaders: o3 must keep the in-effect $10/$40 price, blend $17.50");
  }

  let derivedMonths: FrontierLeaderMonth[] = [];
  try {
    derivedMonths = deriveLeaderMonths(transitions);
  } catch (error) {
    errors.push(`frontier-leaders: ${error instanceof Error ? error.message : String(error)}`);
    return errors;
  }
  const wantedMonths = monthsFrom();
  const months = input.months as FrontierLeaderMonth[];
  for (let index = 0; index < wantedMonths.length; index += 1) {
    const got = months[index];
    const expected = derivedMonths[index];
    if (!got || !expected || got.month !== wantedMonths[index] || got.name !== expected.name || got.blend_per_million !== expected.blend_per_million) {
      errors.push(`frontier-leaders: month ${wantedMonths[index]} does not match the transition lookup`);
    }
  }
  const december = months.find((row) => row.month === "2026-12");
  if (!december || december.capability_name !== "GPT-Ada (max)" || december.capability_price_status !== "missing" || december.name !== "GPT-6.3 Astra (max)" || december.priced_fallback !== true || december.blend_per_million !== 16) {
    errors.push("frontier-leaders: December 2026 must mark GPT-Ada unpriced and show GPT-6.3 Astra as the priced fallback");
  }
  if (december && december.fallback_note !== ADA_FALLBACK_NOTE) {
    errors.push("frontier-leaders: December 2026 fallback note is missing");
  }

  try {
    const anchors = deriveYearlyAnchors(derivedMonths);
    const stored = input.yearly_anchors as FrontierLeadersFile["yearly_anchors"];
    for (let index = 0; index < anchors.length; index += 1) {
      const got = stored[index];
      const expected = anchors[index];
      if (!got || !expected || got.year !== expected.year || got.name !== expected.name || got.blend_per_million !== expected.blend_per_million) {
        errors.push(`frontier-leaders: yearly anchor ${expected?.year ?? index} does not match the month-end leader`);
      }
    }
  } catch (error) {
    errors.push(`frontier-leaders: ${error instanceof Error ? error.message : String(error)}`);
  }
  return errors;
}

const FAN_KEYS = new Set([
  "schema_version",
  "id",
  "title",
  "source_org",
  "source_url",
  "last_updated",
  "latest_month",
  "method_notes",
  "series",
]);

export function validateFanCatalog(input: unknown): string[] {
  const errors: string[] = [];
  if (!isRecord(input)) return ["fan catalog is not an object"];
  for (const key of Object.keys(input)) {
    if (!FAN_KEYS.has(key)) errors.push(`fan: unexpected field ${key}`);
  }
  if (input.schema_version !== 1) errors.push("fan: schema_version must be 1");
  if (input.id !== "chart-of-the-century") errors.push("fan: id must be chart-of-the-century");
  requireText(errors, "fan", "title", input.title);
  requireText(errors, "fan", "source_org", input.source_org);
  requireUrl(errors, "fan", input.source_url);
  requireDate(errors, "fan", "last_updated", input.last_updated);
  requireDate(errors, "fan", "latest_month", input.latest_month);
  requireText(errors, "fan", "method_notes", input.method_notes);
  if (typeof input.method_notes === "string" && /interpolat/i.test(input.method_notes)) {
    errors.push("fan: method_notes must not interpolate");
  }
  if (!Array.isArray(input.series)) {
    errors.push("fan: series must be an array");
    return errors;
  }
  const wanted = FAN_SPECS.map((spec) => spec.id);
  const got = input.series.map((row) => (isRecord(row) && typeof row.id === "string" ? row.id : ""));
  if (got.length !== wanted.length || wanted.some((id, index) => got[index] !== id)) {
    errors.push(`fan: series must be ${wanted.join(", ")}`);
  }
  for (const row of input.series) {
    if (!isRecord(row) || typeof row.id !== "string") {
      errors.push("fan: series row is invalid");
      continue;
    }
    errors.push(...validateSeries(row, `${row.id}.json`));
    const spec = FAN_SPECS.find((item) => item.id === row.id);
    if (spec && row.series_id !== spec.seriesId) {
      errors.push(`${row.id}: series_id must be ${spec.seriesId}`);
    }
    if (row.id === SMARTPHONES_ID && Array.isArray(row.observations)) {
      const first = row.observations[0];
      if (!isRecord(first) || first.date !== "2019-12-01") {
        errors.push("smartphones: first observation must be 2019-12-01");
      }
      if (Array.isArray(row.observations) && row.observations.some((obs) => isRecord(obs) && typeof obs.date === "string" && obs.date < "2019-12-01")) {
        errors.push("smartphones: must not invent months before December 2019");
      }
    }
    if (Array.isArray(row.observations)) {
      const oct = row.observations.find((obs) => isRecord(obs) && obs.date === "2025-10-01");
      if (row.id !== "wireless-telephone" && isRecord(oct) && oct.value !== null) {
        errors.push(`${row.id}: 2025-10 must stay null`);
      }
    }
  }
  return errors;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
