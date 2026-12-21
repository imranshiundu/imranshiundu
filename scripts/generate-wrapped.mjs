const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const fmt = n => n.toLocaleString("en-US");

export function summarizeCalendar(days, today) {
  const year = today.slice(0, 4);
  const monthly = Array(12).fill(0);
  const counts = new Map(days.map(day => [day.date, day.contributionCount]));
  let total = 0, streak = 0, maxStreak = 0, activeDays = 0;
  // Include every UTC day exactly once. Missing dates indicate a partial response.
  for (let time = Date.parse(year + "-01-01"); time <= Date.parse(today); time += 86400000) {
    const date = new Date(time);
    const iso = date.toISOString().slice(0, 10);
    const count = counts.get(iso);
    if (!Number.isSafeInteger(count) || count < 0) throw new Error("Missing or invalid contributions for " + iso);
    monthly[date.getUTCMonth()] += count;
    total += count;
    if (count > 0) {
      activeDays++;
      streak++;
      maxStreak = Math.max(streak, maxStreak);
    } else {
      streak = 0;
    }
  }
  return {year, month: new Date(today).getUTCMonth(), monthly, total, activeDays, maxStreak};
}

export function renderSkyline(stats, mobile = false) {
  const [width, height] = mobile ? [480, 478] : [768, 322];
  const [totalX, daysX, streakX] = mobile ? [102, 281, 408] : [143, 385, 614];
  const {year} = stats;
  const peak = Math.max(1, ...stats.monthly);
  const skyline = stats.monthly.map((n, i) => {
    const x = mobile ? 22 + (i % 6) * 77 : 24 + i * 60;
    const y = mobile ? (i < 6 ? 236 : 435) : 276;
    const h = Math.max(4, Math.round(n / peak * (mobile ? 112 : 136)));
    const color = n === 0 ? "#464661" : n === peak ? "#ff8049" : i % 2 ? "#126e79" : "#265571";
    const windows = Array.from({length: Math.max(0, Math.floor((h-6)/10))},
      (_,row) => `M7 ${9 + row * 10}h7m7 0h7m7 0h7`).join("");
    const month = months[i];
    return `<g transform="translate(${x} ${y})">
      <g class="tower" style="animation-delay:${i*55}ms">
        <rect x="0" y="-${h}" width="49" height="${h}" fill="${color}" stroke="#0a0a1e" stroke-width="3"/>
${windows ? `<path transform="translate(0 -${h})" stroke="${n===peak ? "#fff3b3" : "#8cead9"}" stroke-width="4" d="${windows}"/>` : ""}
        ${i <= stats.month ? `<text class="amount" x="24" y="-${h+9}"${n > 9999 ? ' textLength="56" lengthAdjust="spacingAndGlyphs"' : ""}>${fmt(n)}</text>` : ""}
      </g>
      <text x="24" y="25" fill="${i > stats.month ? "#9893b2" : n===peak ? "#ffcf39" : "#fff7de"}">${month}</text>
    </g>`;
  }).join("\n");
  const label = `${year} on GitHub. ${fmt(stats.total)} contributions across ${stats.activeDays} active days. Longest streak of ${stats.maxStreak} days.`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${label}">
  <title>${label}</title><desc>${stats.monthly.slice(0, stats.month + 1).map((n, i) => months[i] + " " + fmt(n)).join(", ")}</desc>
  <defs>
    <style>
      text{font-weight:bold;font-family:monospace;text-anchor:middle}
      .tower + text{font-size:19px}
      .metric{font:bold ${mobile ? 38 : 46}px sans-serif;letter-spacing:-1px}
      .amount{font-size:${mobile ? 19 : 17}px;fill:#fff8e7;paint-order:stroke;stroke:#201e37;stroke-width:4px;stroke-linejoin:round}
      @media(prefers-reduced-motion:no-preference){
        .tower{animation:rise .65s ease-out backwards}
        .comet{animation:shoot 10s ease-in infinite}
        .star{animation:shine 2s ease-in-out alternate infinite}
      }
      @keyframes rise{from{transform:translateY(6px)}}
      @keyframes shoot{0%,68%{transform:translate(0,0);opacity:0}70%{opacity:1}79%,100%{transform:translate(-205px,68px);opacity:0}}
      @keyframes shine{to{opacity:.35}}
    </style>
    <pattern id="sky" width="86" height="68" patternUnits="userSpaceOnUse">
      <circle cx="7" cy="9" r="1.2" fill="#fff6d5" opacity=".38"/>
      <circle cx="46" cy="49" r=".9" fill="#ffca32" opacity=".6"/>
    </pattern>
  </defs>
  <rect width="${width}" height="${height}" rx="20" fill="#201e37"/>
  <rect width="${width}" height="${height}" rx="20" fill="url(#sky)"/>
  <g fill="#fff8e7" style="font-size:${mobile ? 16 : 19}px">
    <text x="${totalX}" y="57" class="metric" fill="#ffcc34">${fmt(stats.total)}</text>
    <text x="${totalX}" y="84">${year} contributions</text>
    <text x="${daysX}" y="57" class="metric" fill="#91ebd4">${stats.activeDays}</text>
    <text x="${daysX}" y="84">active days</text>
    <text x="${streakX}" y="57" class="metric" fill="#91ebd4">${stats.maxStreak}d</text>
    <text x="${streakX}" y="84">best streak</text>
  </g>
  <g transform="${mobile ? "translate(-195 191)" : "translate(0 0)"}">
  <g class="comet" opacity="0" fill="#fff8e7">
    <path d="M520 101l68-21-66 25Z"/><circle cx="520" cy="103" r="3"/>
  </g>
  </g>
  <g transform="${mobile ? "translate(-22 207) scale(.65)" : "translate(0 0)"}">
  <path transform="translate(44 22) scale(.94)" fill="#fcce46" stroke="#14152b" stroke-width="3" d="M693 123a37 37 0 1 0 25 52q-48 0-25-52Z"/>
  <path class="star" fill="#ffce36" d="M716 118l4 12 13 4-13 5-4 14-4-14-12-5 12-4ZM66 138l4 11 10 4-10 3-4 10-4-10-12-3 12-4Z"/>
  </g>
  <defs>
  <path id="city" d="M0 276v-53h39v-15h17v20h21v-28h53v18h47v-13h29v-22h33v38h56v-23h37v-10h68v26h53v-25h33v-15h53v33h33v13h40v-17h61v28h65v-17h40v62Z" fill="#373857"/>
  </defs>
  ${mobile ? `<use href="#city" transform="translate(0 64) scale(.625)"/>
  <use href="#city" transform="translate(0 263) scale(.625)"/>` : '<use href="#city"/>'}
  ${skyline}
</svg>\n`;
}
