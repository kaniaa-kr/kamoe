export const IURAN_PAYMENT_TYPES = ["RABES_1", "RABES_2", "RATEK"] as const;
export type IuranPaymentType = (typeof IURAN_PAYMENT_TYPES)[number];

export const HTM_PAYMENT_METHODS = ["Cash", "Transfer"] as const;
export type HtmPaymentMethod = (typeof HTM_PAYMENT_METHODS)[number];

export const HTM_PAYMENT_MODES = ["PARTIAL", "PAID"] as const;
export type HtmPaymentMode = (typeof HTM_PAYMENT_MODES)[number];
