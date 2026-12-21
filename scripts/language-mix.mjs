import { readFile } from "node:fs/promises";
const deck = await readFile(new URL("turntable.svg", import.meta.url), "utf8");

export const escapeXml = s => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

export function mix({sizes, total}) {
  const tracks = [...sizes].sort((a,b) => b[1] - a[1]).slice(0, 6);
  const other = total - tracks.reduce((sum, [,size]) => sum + size, 0);
  if (other > 0) tracks.push(["Other", other]);
  const palette = ["#55e6c4", "#ff824d", "#75bcff", "#ffca39", "#ff6593", "#bc97ff", "#fff8e7"];

  // Allocate the remaining tenths by largest remainder so the legend sums to 100.0%.
  const rows = tracks.map(([name, size], i) => {
    const exact = size / total * 1000;
    return {name, size, tenths: Math.floor(exact), remainder: exact % 1, color: palette[i]};
  });
  const left = 1000 - rows.reduce((sum, row) => sum + row.tenths, 0);
  for (const row of [...rows].sort((a,b) => b.remainder - a.remainder).slice(0, left)) {
    row.tenths++;
  }
  return rows;
}

export function renderMix(data) {
  const rows = mix(data);
  const desc = [], arcs = [], labels = [];
  let pos = 0;
  for (const [i, row] of rows.entries()) {
    const size = row.size / data.total;
    const pct = (row.tenths / 10).toFixed(1) + "%";
    const name = escapeXml(row.name);
    desc.push(`${name} ${pct}`);
    arcs.push(`<circle r="117" pathLength="1" transform="rotate(${(pos*360-90).toFixed(4)})" stroke="${row.color}" stroke-width="24" stroke-dasharray="${size.toFixed(7)} 1"/>`);
    pos += size;

    const fit = row.name.length > 13 ? ' textLength="189" lengthAdjust="spacingAndGlyphs"' : "";
    labels.push(`<g transform="translate(392 ${103 + i*33})">
      <rect y="-18" width="17" height="17" rx="4" fill="${row.color}"/>
      <text x="31"${fit}>${name}</text>
      <text class="percent" x="325">${pct}</text>
    </g>`);
  }
  return deck
    .replace("<!-- DATA -->", () => `Bytes across public, non-fork repositories. ${desc.join(", ")}.`)
    .replace("<!-- TRACKS -->", () => arcs.join("\n        "))
    .replace("<!-- LABELS -->", () => labels.join("\n  "));
}
