/**
 * Declarações versionadas para imports de assets.
 *
 * O `next-env.d.ts` (gerado, gitignored) já declara `*.svg` via
 * `next/image-types/global`, mas num clone limpo — antes do primeiro
 * `dev`/`build` — ele não existe e o typecheck quebra. Esta declaração
 * cobre esse caso sem conflitar: quando o next-env existe, os tipos são
 * estruturalmente compatíveis (StaticImageData).
 */
declare module '*.svg' {
  const content: {
    src: string;
    height: number;
    width: number;
    blurDataURL?: string;
    blurWidth?: number;
    blurHeight?: number;
  };
  export default content;
}
