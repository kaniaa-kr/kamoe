import path from "node:path";

export type ImportRequestOptions = {
  filePath: string;
  initialBalanceMuni?: number;
  initialBalanceMuniDana?: number;
  initialBalanceRiri?: number;
  mode?: "preview" | "confirm";
  cookie?: string;
};

export async function buildImportRequest(options: ImportRequestOptions): Promise<Request> {
  const fileBuffer = await Bun.file(options.filePath).arrayBuffer();
  const form = new FormData();
  form.set(
    "file",
    new Blob([fileBuffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    path.basename(options.filePath),
  );
  form.set("mode", options.mode ?? "confirm");
  if (options.initialBalanceMuni !== undefined) {
    form.set("initial_balance_muni", String(options.initialBalanceMuni));
  }
  if (options.initialBalanceMuniDana !== undefined) {
    form.set("initial_balance_muni_dana", String(options.initialBalanceMuniDana));
  }
  if (options.initialBalanceRiri !== undefined) {
    form.set("initial_balance_riri", String(options.initialBalanceRiri));
  }

  const headers: Record<string, string> = {};
  if (options.cookie) headers.cookie = options.cookie;

  return new Request("http://localhost/api/import", {
    method: "POST",
    body: form,
    headers,
  });
}
