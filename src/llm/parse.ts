/** Parsers for the vendor pages the weekly refresh is allowed to read. A miss returns nothing. */

export interface ParsedPrice {
  model_id: string;
  model_name: string;
  input_per_million: number;
  output_per_million: number;
  quote: string;
  note: string;
}

function dollars(block: string): number[] {
  return [...block.matchAll(/\$([0-9]+(?:\.[0-9]+)?)/g)].map((match) => Number(match[1]));
}

/** Standard tables only. Stops at "All models", so Batch and Flex tables are ignored. */
export function parseOpenAiStandard(text: string): ParsedPrice[] {
  const rows: ParsedPrice[] = [];
  let pos = 0;
  for (let block = 0; block < 2; block += 1) {
    const start = text.indexOf("Standard\nPrompt caching", pos);
    if (start < 0) break;
    const end = text.indexOf("\nAll models", start);
    if (end < 0) break;
    const slice = text.slice(start, end);
    pos = end + 1;
    const parts = slice.split(/\n([a-z0-9][a-z0-9.\-]{2,})\n/).slice(1);
    for (let index = 0; index < parts.length; index += 2) {
      const model = parts[index];
      const body = parts[index + 1] ?? "";
      const nums = dollars(body);
      if (!model || nums.length < 2) continue;
      const input = nums[0];
      const output = nums[1];
      if (input === undefined || output === undefined) continue;
      rows.push({
        model_id: model,
        model_name: model,
        input_per_million: input,
        output_per_million: output,
        quote: `${model} Standard Input $${input} Output $${output} per 1M tokens`,
        note: "Standard inference price. Cached, batch, flex, fast, and ultrafast rates on the same page are not used.",
      });
    }
  }
  return rows;
}

/** Base input and output. The first two prices on a row. Stops before the batch section. */
export function parseAnthropicPrices(text: string): ParsedPrice[] {
  const start = text.indexOf("The following table shows pricing");
  const end = text.indexOf("Batch API discount");
  if (start < 0 || end < start) return [];
  const chunk = text.slice(start, end);
  const parts = chunk.split(/\n(Claude [^\n]+)\n/).slice(1);
  const rows: ParsedPrice[] = [];
  for (let index = 0; index < parts.length; index += 2) {
    const name = parts[index]?.trim() ?? "";
    if (!/^Claude [A-Za-z0-9. ]+$/.test(name)) continue;
    const body = parts[index + 1] ?? "";
    const nums = [...body.matchAll(/\$([0-9]+(?:\.[0-9]+)?)\s*\/\s*MTok/g)].map((match) => Number(match[1]));
    if (nums.length < 2) continue;
    const input = nums[0];
    const output = nums[1];
    if (input === undefined || output === undefined) continue;
    const long = body.includes("100,000") ? " This is the price for prompts up to 100,000 tokens." : "";
    rows.push({
      model_id: `claude-${name.slice("Claude ".length).toLowerCase().replaceAll(" ", "-")}`,
      model_name: name,
      input_per_million: input,
      output_per_million: output,
      quote: `${name} Input $${input} / MTok Output $${output} / MTok`,
      note: `Base input and output. Cache columns on the same row are not used.${long}`,
    });
  }
  return rows;
}

/**
 * Cache-miss peak input and peak output. Off-peak and cache-hit numbers are left in the note.
 * The live table has two model columns, flash then pro.
 */
export function parseDeepSeekPrices(text: string): ParsedPrice[] {
  const miss = text.indexOf("(CACHE MISS)");
  const output = text.indexOf("1M OUTPUT TOKENS");
  if (miss < 0 || output < miss) return [];
  const missPeak = text.slice(miss, output).replaceAll("OFF-PEAK", "").split("PEAK")[1] ?? "";
  const outPeak = text.slice(output).replaceAll("OFF-PEAK", "").split("PEAK")[1] ?? "";
  const missNums = dollars(missPeak).slice(0, 2);
  const outNums = dollars(outPeak).slice(0, 2);
  if (missNums.length < 2 || outNums.length < 2) return [];
  const models = [
    ["deepseek-flash", missNums[0], outNums[0]],
    ["deepseek-v4-pro", missNums[1], outNums[1]],
  ] as const;
  return models.flatMap(([model, input, outputPrice]) => {
    if (input === undefined || outputPrice === undefined) return [];
    return [{
      model_id: model,
      model_name: model,
      input_per_million: input,
      output_per_million: outputPrice,
      quote: `${model} cache-miss peak input $${input} per 1M, peak output $${outputPrice} per 1M`,
      note: "Cache-miss peak price. Off-peak and cache-hit rates on the same page are not used.",
    }];
  });
}

/** Standard paid tier, per 1M tokens. Image, audio, live, and batch sections are skipped. */
export function parseGooglePrices(text: string): ParsedPrice[] {
  const rows: ParsedPrice[] = [];
  const skip = ["image", "tts", "audio", "live", "robot", "transcribe", "genie", "omni", "nano"];
  const body = text.startsWith("## ") ? text.slice(3) : text;
  const parts = body.includes("\n## ") ? body.split("\n## ") : [body];
  const sections = text.startsWith("## ") || text.includes("\n## ") ? parts : [];
  for (const part of sections) {
    const title = (part.split("\n", 1)[0] ?? "").toLowerCase();
    if (skip.some((word) => title.includes(word))) continue;
    const id = part.match(/`([a-z0-9][a-z0-9.\-]{2,})`/);
    if (!id?.[1] || !part.toLowerCase().includes("per 1m tokens")) continue;
    const standard = part.split(/tab title=.Batch/)[0] ?? part;
    const input = standard.match(/Input price[\s\S]{0,220}?\$([0-9]+(?:\.[0-9]+)?)/);
    const output = standard.match(/Output price[\s\S]{0,220}?\$([0-9]+(?:\.[0-9]+)?)/);
    if (!input?.[1] || !output?.[1]) continue;
    rows.push({
      model_id: id[1],
      model_name: id[1],
      input_per_million: Number(input[1]),
      output_per_million: Number(output[1]),
      quote: `${id[1]} Input price $${input[1]} Output price $${output[1]} per 1M tokens, standard paid tier`,
      note: "Standard paid tier.",
    });
  }
  return rows;
}

/** The first price column is prompts under 200k tokens. */
export function parseGrokPrice(text: string): ParsedPrice | null {
  const input = text.match(/\|\s*Input\s*\|\s*\$([0-9]+(?:\.[0-9]+)?)/);
  const output = text.match(/\|\s*Output\s*\|\s*\$([0-9]+(?:\.[0-9]+)?)/);
  if (!input?.[1] || !output?.[1]) return null;
  return {
    model_id: "grok-4.7",
    model_name: "grok-4.7",
    input_per_million: Number(input[1]),
    output_per_million: Number(output[1]),
    quote: `Input $${input[1]} and output $${output[1]} per 1M tokens for prompts under 200k tokens`,
    note: "Price for prompts under 200,000 tokens. The long-context column and the batch discount are not used.",
  };
}
