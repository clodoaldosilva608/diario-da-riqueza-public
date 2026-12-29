/**
 * Gera TODOS os assets binários do app a partir das fontes SVG versionadas.
 *
 * Uso: `bun run assets:generate` (ou `bun scripts/generate-assets.ts`).
 *
 * Fontes (versionadas): public/logo.svg + marketing/images/<slug>.svg
 * Saídas (versionadas, regeneráveis a qualquer momento):
 *  - public/icons/icon-192.png / icon-512.png / icon-maskable-512.png
 *    / apple-touch-icon.png (180×180)
 *  - src/app/icon.png (512×512, convenção do Next) e
 *    src/app/opengraph-image.png (1200×630)
 *  - public/marketing/<slug>.png (1080×1080) para cada post de
 *    src/lib/marketing-posts.ts
 *  - public/marketing/kit-divulgacao-diario-da-riqueza.zip
 *    (20 PNGs + legendas.md gerado dos mesmos dados)
 *
 * Só usa dependências já do projeto (sharp + jszip). Sem rede, sem fonte
 * externa: o texto do OG usa fontes do sistema (sans-serif genérica).
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import JSZip from 'jszip';
import { MARKETING_POSTS, buildCaptionsMarkdown } from '../src/lib/marketing-posts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BG = { r: 9, g: 9, b: 11, alpha: 1 }; // #09090b (tema do manifest)
const PNG_OPTS = { compressionLevel: 9, effort: 10 } as const;

async function writePng(path: string, buf: Buffer): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, buf);
  const meta = await sharp(buf).metadata();
  console.log(`${path.slice(ROOT.length + 1)}  ${meta.width}x${meta.height}  ${(buf.length / 1024).toFixed(1)} KB`);
}

/** Logo sem a animação de "respiro" (frame estático em opacidade total). */
async function logoSvg(): Promise<string> {
  const raw = await readFile(join(ROOT, 'public/logo.svg'), 'utf8');
  return raw.replace(/<style[\s\S]*?<\/style>/, '<style>.st194{fill:#2D2D2D;stroke:#FFFFFF;stroke-width:0.6317}.st23{fill:#FFFFFF}</style>');
}

/** Ícone quadrado: fundo sólido + logo centrado ocupando `ratio` do lado. */
async function icon(logo: string, size: number, ratio: number): Promise<Buffer> {
  const inner = Math.round(size * ratio);
  const logoPng = await sharp(Buffer.from(logo), { density: 300 })
    .resize(inner, inner)
    .png()
    .toBuffer();
  const offset = Math.round((size - inner) / 2);
  return sharp({ create: { width: size, height: size, channels: 4, background: BG } })
    .composite([{ input: logoPng, left: offset, top: offset }])
    .png(PNG_OPTS)
    .toBuffer();
}

async function ogImage(logo: string): Promise<Buffer> {
  // Logo embutido como <svg> aninhado (viewBox original 0 0 30 30).
  const inner = logo
    .replace(/<\?xml[^>]*>/, '')
    .replace(/<svg[^>]*>/, '<svg x="90" y="155" width="320" height="320" viewBox="0 0 30 30">');
  const svg = `<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
  <rect width="1200" height="630" fill="#09090B"/>
  <rect x="24" y="24" width="1152" height="582" rx="24" fill="none" stroke="#D4AF37" stroke-width="2" opacity="0.55"/>
  ${inner}
  <text x="470" y="255" font-family="DejaVu Sans, Noto Sans, sans-serif" font-size="58" font-weight="bold" fill="#FFFFFF">Diário da Riqueza</text>
  <text x="472" y="325" font-family="DejaVu Sans, Noto Sans, sans-serif" font-size="30" fill="#D4AF37">Transforme seus objetivos em</text>
  <text x="472" y="372" font-family="DejaVu Sans, Noto Sans, sans-serif" font-size="30" fill="#D4AF37">uma prática diária</text>
  <text x="472" y="440" font-family="DejaVu Sans, Noto Sans, sans-serif" font-size="22" fill="#A1A1AA">Metas, orçamento, estudos e hábitos — gratuito e offline</text>
</svg>`;
  return sharp(Buffer.from(svg)).png(PNG_OPTS).toBuffer();
}

async function main(): Promise<void> {
  const logo = await logoSvg();

  await writePng(join(ROOT, 'public/icons/icon-192.png'), await icon(logo, 192, 0.92));
  await writePng(join(ROOT, 'public/icons/icon-512.png'), await icon(logo, 512, 0.92));
  // Maskable: logo dentro da zona segura (~70% central), fundo sólido até a borda.
  await writePng(join(ROOT, 'public/icons/icon-maskable-512.png'), await icon(logo, 512, 0.7));
  await writePng(join(ROOT, 'public/icons/apple-touch-icon.png'), await icon(logo, 180, 0.92));
  await writePng(join(ROOT, 'src/app/icon.png'), await icon(logo, 512, 0.92));
  await writePng(join(ROOT, 'src/app/opengraph-image.png'), await ogImage(logo));

  const zip = new JSZip();
  for (const post of MARKETING_POSTS) {
    const svgPath = join(ROOT, 'marketing/images', `${post.slug}.svg`);
    const png = await sharp(await readFile(svgPath))
      .resize(1080, 1080)
      .png(PNG_OPTS)
      .toBuffer();
    await writePng(join(ROOT, 'public/marketing', `${post.slug}.png`), png);
    zip.file(`${post.slug}.png`, png);
  }
  zip.file('legendas.md', buildCaptionsMarkdown());
  const zipBuf = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });
  const zipPath = join(ROOT, 'public/marketing/kit-divulgacao-diario-da-riqueza.zip');
  await writeFile(zipPath, zipBuf);
  console.log(`${zipPath.slice(ROOT.length + 1)}  ${(zipBuf.length / 1024 / 1024).toFixed(2)} MB`);
}

await main();
