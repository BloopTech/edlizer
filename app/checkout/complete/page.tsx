import type { Metadata } from "next";
import Link from "next/link";
import { Check, Clock, X } from "lucide-react";
import { confirmPayment, type PaymentOutcome } from "@/lib/orders";
import { getSiteContent } from "@/sanity/content";
import { allPhonesDisplay } from "@/lib/site";
import { ClearBag } from "./ClearBag";

export const metadata: Metadata = {
  title: "Order confirmation",
  robots: { index: false },
};

/**
 * Where Paystack sends the customer back to, with `?reference=EDL-…`.
 * The payment is checked with Paystack here on the server — the address bar
 * alone proves nothing.
 */
export default async function CheckoutCompletePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const raw = params.reference ?? params.trxref;
  const reference = (Array.isArray(raw) ? raw[0] : raw) ?? "";

  let outcome: PaymentOutcome;
  try {
    outcome = await confirmPayment(reference);
  } catch (error) {
    console.error("Could not confirm payment", reference, error);
    outcome = { state: "pending", reference, message: "We couldn't check your payment just now." };
  }
  const { details } = await getSiteContent();
  const phones = allPhonesDisplay(details);

  const button =
    "text-[11px] font-bold uppercase tracking-[0.2em] px-8 py-4 rounded-full transition-colors duration-300";
  const primary = `${button} bg-[#171512] hover:bg-[#C58E2A] hover:text-[#171512] text-white`;
  const secondary = `${button} border border-[#e6e0d3] hover:border-[#C58E2A] text-[#171512] font-semibold`;

  const view = {
    paid: {
      icon: <Check className="w-7 h-7" strokeWidth={2.5} />,
      tone: "bg-[#2f8f5c]/10 text-[#2f8f5c]",
      title: "Thank you — payment received",
      body: (
        <>
          Your order <Ref value={reference} /> is paid
          {outcome.state === "paid" && outcome.email ? <> and a receipt is on its way to {outcome.email}</> : null}.
          We&rsquo;ll call or WhatsApp you from {phones} to arrange delivery.
        </>
      ),
      actions: (
        <>
          <Link href="/shop" className={primary}>Keep shopping</Link>
          <Link href="/contact" className={secondary}>Contact us</Link>
        </>
      ),
    },
    pending: {
      icon: <Clock className="w-7 h-7" strokeWidth={2} />,
      tone: "bg-[#C58E2A]/10 text-[#C58E2A]",
      title: "Waiting for your payment",
      body: (
        <>
          {"message" in outcome ? outcome.message : null} If you approved a Mobile Money
          prompt, give it a minute and refresh this page. Your order reference is{" "}
          <Ref value={reference} />. Your bag is still saved if you&rsquo;d like to try again.
        </>
      ),
      actions: (
        <>
          <Link href={`/checkout/complete?reference=${encodeURIComponent(reference)}`} className={primary}>
            Check again
          </Link>
          <Link href="/checkout" className={secondary}>Back to checkout</Link>
        </>
      ),
    },
    failed: {
      icon: <X className="w-7 h-7" strokeWidth={2.5} />,
      tone: "bg-[#c72f5e]/10 text-[#c72f5e]",
      title: "Payment didn't go through",
      body: (
        <>
          {"message" in outcome ? outcome.message : null} You haven&rsquo;t been charged for
          order <Ref value={reference} />. Your bag is still saved, so you can try again, or
          call us on {phones}.
        </>
      ),
      actions: (
        <>
          <Link href="/checkout" className={primary}>Try again</Link>
          <Link href="/contact" className={secondary}>Contact us</Link>
        </>
      ),
    },
    unknown: {
      icon: <X className="w-7 h-7" strokeWidth={2.5} />,
      tone: "bg-[#6f6a60]/10 text-[#6f6a60]",
      title: "We couldn't find that order",
      body: <>If you&rsquo;ve paid and see this, please call us on {phones} with your reference.</>,
      actions: (
        <>
          <Link href="/checkout" className={primary}>Back to checkout</Link>
          <Link href="/contact" className={secondary}>Contact us</Link>
        </>
      ),
    },
  }[outcome.state];

  return (
    <div className="pt-[72px] lg:pt-[80px] bg-white min-h-[70vh]">
      {outcome.state === "paid" && <ClearBag />}
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-20 text-center">
        <div className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto ${view.tone}`}>
          {view.icon}
        </div>
        <h1 className="font-display text-3xl sm:text-4xl text-[#171512] mt-6">{view.title}</h1>
        <p className="text-[15px] text-[#6f6a60] font-light leading-relaxed mt-4">{view.body}</p>
        <div className="mt-10 flex flex-wrap justify-center gap-4">{view.actions}</div>
      </div>
    </div>
  );
}

function Ref({ value }: { value: string }) {
  return <span className="font-medium text-[#171512] tabular-nums">{value}</span>;
}
