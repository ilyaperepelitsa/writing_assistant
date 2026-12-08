// Bundle the widget into one self-contained board.html (05 §5.12): one script, one stylesheet,
// both inlined, copied where the MCP server serves it from.
import { build } from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const target = resolve(here, "../../services/assistant-api/writing_graph_mcp/static/board.html");

// 07 S17A: 15% above the measured size of the board with the map and the document (1,063,297 bytes;
// 766,083 before @xyflow/react and the two modes). S17B measures again with the history panel.
const BUDGET_BYTES = 1_222_000;

const result = await build({
  entryPoints: [resolve(here, "src/main.tsx")],
  outdir: resolve(here, "dist"),
  bundle: true,
  write: false,
  format: "iife",
  target: "es2020",
  jsx: "automatic",
  minify: true,
  legalComments: "none",
  define: { "process.env.NODE_ENV": '"production"' },
  logLevel: "warning",
});

const file = (extension) => result.outputFiles.find((f) => f.path.endsWith(extension))?.text ?? "";
const script = file(".js").replace(/<\/script/gi, "<\\/script");
const style = file(".css").replace(/<\/style/gi, "<\\/style");

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Writing Assistant</title>
<style>${style}</style>
</head>
<body>
<div id="root"></div>
<script>${script}</script>
</body>
</html>
`;

const bytes = Buffer.byteLength(html);
console.log(`board.html: ${bytes} bytes (${(bytes / 1024).toFixed(1)} KiB); budget ${BUDGET_BYTES}`);
if (bytes > BUDGET_BYTES) {
  console.error(`board.html is over its budget by ${bytes - BUDGET_BYTES} bytes`);
  process.exit(1);
}

mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, html);
console.log(`wrote ${target}`);
