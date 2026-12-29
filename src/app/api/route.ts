import { NextResponse } from "next/server";
import pkg from "../../../package.json";

/** Health-check público: só ok/serviço/versão — nenhum dado de ambiente. */
export async function GET() {
  return NextResponse.json({ ok: true, service: "diario-da-riqueza", version: pkg.version });
}
