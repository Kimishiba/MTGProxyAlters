import { NextRequest, NextResponse } from "next/server";
import { capturePayPalOrder } from "@/lib/paypal";
import { createAdminClient } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  const { paypalOrderId, items, customerEmail, customerName, shippingAddress } = await req.json();

  if (!paypalOrderId) {
    return NextResponse.json({ error: "Missing paypalOrderId" }, { status: 400 });
  }

  const capture = await capturePayPalOrder(paypalOrderId);

  if (capture.status !== "COMPLETED") {
    return NextResponse.json({ error: "Payment not completed", details: capture }, { status: 402 });
  }

  const totalAmount = parseFloat(
    capture.purchase_units[0].payments.captures[0].amount.value
  );

  const supabase = await createAdminClient();

  // Create order
  const { data: order, error: orderError } = await supabase
    .from("orders")
    .insert({
      paypal_order_id: paypalOrderId,
      status: "paid",
      total_amount: totalAmount,
      customer_email: customerEmail,
      customer_name: customerName,
      shipping_address: shippingAddress,
    })
    .select()
    .single();

  if (orderError || !order) {
    return NextResponse.json({ error: "Failed to save order" }, { status: 500 });
  }

  // Save order items and decrement stock
  for (const item of items) {
    await supabase.from("order_items").insert({
      order_id: order.id,
      product_id: item.productId,
      quantity: item.quantity,
      unit_price: item.unitPrice,
    });

    await supabase.rpc("decrement_stock", {
      product_id: item.productId,
      amount: item.quantity,
    });
  }

  return NextResponse.json({ orderId: order.id, status: "paid" });
}
