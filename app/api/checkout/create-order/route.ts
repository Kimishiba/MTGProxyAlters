import { NextRequest, NextResponse } from "next/server";
import { createPayPalOrder, type CartItem } from "@/lib/paypal";
import { createClient } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  const { items }: { items: CartItem[] } = await req.json();

  if (!items?.length) {
    return NextResponse.json({ error: "Cart is empty" }, { status: 400 });
  }

  // Verify prices server-side — never trust client-sent prices
  const supabase = await createClient();
  const ids = items.map((i) => i.productId);
  const { data: products, error } = await supabase
    .from("products")
    .select("id, name, price, stock")
    .in("id", ids)
    .eq("is_active", true);

  if (error || !products) {
    return NextResponse.json({ error: "Could not verify products" }, { status: 500 });
  }

  const verifiedItems: CartItem[] = items.map((item) => {
    const product = products.find((p) => p.id === item.productId);
    if (!product) throw new Error(`Product ${item.productId} not found`);
    if (product.stock < item.quantity) throw new Error(`${product.name} is out of stock`);
    return { ...item, name: product.name, unitPrice: product.price };
  });

  const order = await createPayPalOrder(verifiedItems);
  return NextResponse.json({ orderId: order.id });
}
