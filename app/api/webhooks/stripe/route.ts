import { NextRequest, NextResponse } from 'next/server';
import { getStripe } from '@/lib/stripe';
import { FROM_EMAIL } from '@/lib/email';
import { sendEmail } from '@/lib/nightmail';
import { consumeCode } from '@/lib/discountCodes';

type StripeEvent = import('stripe').default.Event;
type StripeCheckoutSession = import('stripe').default.Checkout.Session;

const ALERT_TO = 'nathanjohncooper@tuta.com';

// Shop checkout webhook — discounts only now (Dec 2026).
//
// The two order emails (customer confirmation + new-order alert) are sent
// by the Ops webhook (ops.nathanjohncooper.co.uk/api/webhooks/stripe),
// which reads and deletes the pending_checkouts row as its
// processed-marker. This endpoint used to send them too; it must not,
// or every order emails twice. What stays here is the one step that
// belongs to the shop: burning the newsletter discount code once
// payment completed (idempotent on retry — used_at IS NULL guard).
export async function POST(req: NextRequest) {
  const stripe = await getStripe();
  const body = await req.text();
  const sig = req.headers.get('stripe-signature');
  const secret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!sig || !secret) {
    return NextResponse.json({ error: 'Missing signature or secret' }, { status: 400 });
  }

  let event: StripeEvent;
  try {
    event = stripe.webhooks.constructEvent(body, sig, secret);
  } catch (err) {
    console.error('[stripe webhook] signature verification failed:', err);
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }

  if (event.type === 'checkout.session.completed') {
    const stub = event.data.object as StripeCheckoutSession;
    try {
      const session = await stripe.checkout.sessions.retrieve(stub.id);

      // Burn the newsletter code only once payment completed — an abandoned
      // checkout never consumes it. Idempotent on retry, so letting an
      // error here bubble to Stripe's retry is safe.
      const discountCode = session.metadata?.discountCode;
      if (discountCode) {
        await consumeCode(discountCode, session.id, session.customer_details?.email);
      }
    } catch (err) {
      console.error('[stripe webhook] failed for', stub.id, err);
      await sendEmail({
        from: FROM_EMAIL,
        to: ALERT_TO,
        subject: `TBS: order webhook failed — ${stub.id}`,
        html: `<p>Processing failed for session <code>${stub.id}</code>.</p><pre>${err instanceof Error ? err.stack : String(err)}</pre>`,
      }).catch(() => {});
      return NextResponse.json({ error: 'Processing failed' }, { status: 500 });
    }
  }

  return NextResponse.json({ received: true });
}
