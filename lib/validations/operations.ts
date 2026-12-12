import { z } from "zod";

import { normalizePhone } from "./visitor";

export const qrTokenSchema = z.object({
  qrToken: z.string().trim().min(10),
});

export const findVisitByVisitorDetailsSchema = z
  .object({
    email: z
      .email()
      .transform((value) => value.toLowerCase().trim())
      .optional(),
    phone: z
      .string()
      .trim()
      .min(5)
      .max(30)
      .transform(normalizePhone)
      .optional(),
    name: z.string().trim().min(1).max(200).optional(),
    reference: z.string().trim().min(3).max(100).optional(),
    branchId: z.string().min(1).optional(),
    status: z
      .enum(["APPROVED", "CHECKED_IN", "PENDING"])
      .optional(),
  })
  .superRefine((value, ctx) => {
    const hasVisitor = Boolean(value.email || value.phone || value.name);
    if (value.reference && !hasVisitor) {
      ctx.addIssue({
        code: "custom",
        message: "Enter your name, email, or phone together with the request reference.",
        path: ["reference"],
      });
      return;
    }
    if (!hasVisitor) {
      ctx.addIssue({
        code: "custom",
        message: "At least one of email, phone, or name is required",
      });
    }
  });

export type QrTokenInput = z.infer<typeof qrTokenSchema>;
export type FindVisitByVisitorDetailsInput = z.infer<
  typeof findVisitByVisitorDetailsSchema
>;
