-- Products
create table if not exists products (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  name        text not null,
  description text,
  price       numeric(10, 2) not null check (price >= 0),
  stock       integer not null default 0 check (stock >= 0),
  images      text[] not null default '{}',
  slug        text not null unique,
  is_active   boolean not null default true,
  card_set    text,
  card_name   text
);

-- Orders
create table if not exists orders (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  paypal_order_id  text not null unique,
  status           text not null default 'pending' check (status in ('pending', 'paid', 'shipped', 'cancelled')),
  total_amount     numeric(10, 2) not null,
  customer_email   text not null,
  customer_name    text not null,
  shipping_address jsonb not null default '{}'
);

-- Order items
create table if not exists order_items (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references orders(id) on delete cascade,
  product_id  uuid not null references products(id),
  quantity    integer not null check (quantity > 0),
  unit_price  numeric(10, 2) not null
);

-- Auto-update updated_at
create or replace function update_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger products_updated_at before update on products
  for each row execute function update_updated_at();

create trigger orders_updated_at before update on orders
  for each row execute function update_updated_at();

-- RLS
alter table products enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;

-- Public can read active products
create policy "public read active products"
  on products for select
  using (is_active = true);

-- Service role (admin) has full access — enforced via SUPABASE_SERVICE_ROLE_KEY
-- No additional policies needed; service role bypasses RLS

-- Atomic stock decrement (prevents overselling)
create or replace function decrement_stock(product_id uuid, amount integer)
returns void language plpgsql as $$
begin
  update products
  set stock = stock - amount
  where id = product_id and stock >= amount;

  if not found then
    raise exception 'Insufficient stock for product %', product_id;
  end if;
end;
$$;
