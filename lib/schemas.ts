import { z } from "zod";

export const email = z.string().trim().toLowerCase().min(1, "Enter your email.").email("Enter a valid email address.").max(200);
export const otp = z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code.");
const nameField = z.string().trim().min(1, "Enter your name.").max(120);

export const loginSchema = z.object({ email, password: z.string().min(1, "Enter your password.").max(200) }).strict();
export const registerSchema = z.object({ email, name: nameField, password: z.string().min(10, "Use at least 10 characters.").max(200) }).strict();
export const verifySchema = z.object({ email, otp }).strict();
export const emailOnlySchema = z.object({ email }).strict();
export const resetSchema = z.object({ email, otp, newPassword: z.string().min(10, "Use at least 10 characters.").max(200) }).strict();
export const googleSchema = z.object({ idToken: z.string().min(10).max(5000) }).strict();
export const profileSchema = z
  .object({ name: nameField.optional(), phone: z.string().trim().max(40).optional(), acceptsMarketing: z.boolean().optional() })
  .strict();

const s = (max: number) => z.string().trim().max(max);
export const addressSchema = z
  .object({
    name: s(120).optional(),
    phone: s(40).optional(),
    line1: s(200).min(1, "Enter the address."),
    line2: s(200).optional(),
    city: s(100).min(1, "Enter the city."),
    region: s(100).optional(),
    postalCode: s(20).optional(),
    isDefaultShipping: z.boolean().optional(),
  })
  .strict();
export const addressPatchSchema = addressSchema.partial().strict();

export const PAYMENT_METHODS = ["manual", "razorpay", "cashfree", "stripe", "paypal"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const checkoutSchema = z
  .object({
    attemptId: z.string().uuid(),
    email: email.optional(),
    name: s(120).optional(),
    phone: s(40).optional(),
    shippingAddress: z
      .object({ name: s(120).optional(), phone: s(40).optional(), line1: s(200).min(1), line2: s(200).optional(), city: s(100).min(1), region: s(100).optional(), postalCode: s(20).optional() })
      .strict(),
    shippingMethodId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
    paymentMethod: z.enum(PAYMENT_METHODS),
    note: s(1000).optional(),
    /** the total the shopper was shown: a mismatch means the price moved and they must confirm again (nothing is computed here) */
    expectedTotalMinor: z.number().int().min(0).optional(),
  })
  .strict();
export type CheckoutInput = z.infer<typeof checkoutSchema>;
