import fs from "node:fs";

const src = "rackcentre/designs/Figma Design/src/index.css";
const css = fs
  .readFileSync(src, "utf8")
  .split(/\r?\n/)
  .filter((line) => !line.trim().startsWith("@import"))
  .join("\n");
const SCOPE = '[data-product="rack-centre"]';

function splitSelectors(selectors) {
  const parts = [];
  let current = "";
  let depth = 0;
  for (const char of selectors) {
    if (char === "(") {
      depth += 1;
    } else if (char === ")" && depth > 0) {
      depth -= 1;
    }
    if (char === "," && depth === 0) {
      parts.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  if (current.trim()) {
    parts.push(current);
  }
  return parts;
}

function prefixSelectorList(selectors) {
  return splitSelectors(selectors)
    .map((raw) => {
      const selector = raw.trim();
      if (!selector) {
        return selector;
      }
      if (selector === ":root" || selector === "body" || selector === "html") {
        return SCOPE;
      }
      if (selector.startsWith("body ")) {
        return `${SCOPE} ${selector.slice(5)}`;
      }
      if (selector.startsWith("html ")) {
        return `${SCOPE} ${selector.slice(5)}`;
      }
      if (selector.startsWith(SCOPE)) {
        return selector;
      }
      return `${SCOPE} ${selector}`;
    })
    .join(", ");
}

function consumeBlock(text, start) {
  let depth = 0;
  for (let index = start; index < text.length; index += 1) {
    if (text[index] === "{") {
      depth += 1;
    } else if (text[index] === "}") {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }
  return text.length - 1;
}

function scopeRules(input) {
  let out = "";
  let index = 0;
  while (index < input.length) {
    if (input.startsWith("/*", index)) {
      const end = input.indexOf("*/", index + 2);
      out += input.slice(index, end + 2);
      index = end + 2;
      continue;
    }
    if (/\s/.test(input[index])) {
      out += input[index];
      index += 1;
      continue;
    }
    if (input[index] === "@") {
      const brace = input.indexOf("{", index);
      const semi = input.indexOf(";", index);
      if (semi !== -1 && (brace === -1 || semi < brace)) {
        out += input.slice(index, semi + 1);
        index = semi + 1;
        continue;
      }
      const prelude = input.slice(index, brace).trim();
      const end = consumeBlock(input, brace);
      const inner = input.slice(brace + 1, end);
      if (/^@(keyframes|font-face)\b/.test(prelude)) {
        out += input.slice(index, end + 1);
      } else if (/^@layer\b/.test(prelude)) {
        out += scopeRules(inner);
      } else {
        out += `${prelude}{${scopeRules(inner)}}`;
      }
      index = end + 1;
      continue;
    }
    const brace = input.indexOf("{", index);
    if (brace === -1) {
      out += input.slice(index);
      break;
    }
    const selectors = input.slice(index, brace);
    const end = consumeBlock(input, brace);
    const body = input.slice(brace + 1, end);
    out += `${prefixSelectorList(selectors)}{${body}}`;
    index = end + 1;
  }
  return out;
}

let scoped = scopeRules(css);
scoped = scoped.replaceAll(
  "font-family: 'DM Sans', sans-serif",
  'font-family: var(--font-rc-sans), "DM Sans", sans-serif',
);
scoped = scoped.replaceAll("font-family: 'Manrope'", "font-family: var(--font-rc-display), Manrope");

const header = `/* Generated from rackcentre/designs/Figma Design/src/index.css. Do not edit by hand. */\n`;
fs.writeFileSync("components/rack-centre/shell/figma.css", header + scoped);
console.log("wrote", scoped.length);
