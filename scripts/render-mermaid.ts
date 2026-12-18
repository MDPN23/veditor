import { mkdirSync, readFileSync, writeFileSync } from "fs";

const diagrams = [
  {
    src: "data/diagrams/fund-flow.mmd",
    out: "public/assets/diagram-fund-flow.png",
  },
  {
    src: "data/diagrams/soc-triage.mmd",
    out: "public/assets/diagram-soc-triage.png",
  },
];

mkdirSync("public/assets", { recursive: true });

for (const { src, out } of diagrams) {
  const code = readFileSync(src, "utf8");
  const encoded = Buffer.from(code, "utf8").toString("base64url");
  const url = `https://mermaid.ink/img/${encoded}?type=png&theme=dark&bgColor=!09090b&width=1200`;
  const res = await fetch(url);
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Failed to render ${src}: HTTP ${res.status} ${res.statusText} ${body}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(out, buf);
  console.log(`Rendered ${src} -> ${out} (${buf.length} bytes)`);
}
