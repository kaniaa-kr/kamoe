export class ImportError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ImportError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export type DuplicateKuitansi = {
  code: string;
  rows: number[];
};
