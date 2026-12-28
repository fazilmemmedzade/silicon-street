-- Silikon Məhəlləsi — Owner & Admin Moderasiya RPC-ləri (Fazil & Amil)
-- Bu SQL-i Supabase SQL Editor bölməsində işə salın.
-- Qeyd: Aşağıdakı funksiyalar hesab cədvəlinizin public.accounts / public.sessions strukturuna uyğun qurulmalıdır.
-- Burada nümunə təhlükəsiz SECURITY DEFINER RPC şablonları verilib.

-- 1) Qorunan Owner adları (qeydiyyat və ad dəyişmədə bloklamaq üçün köməkçi funksiya)
create or replace function public.is_owner_username(p_username text)
returns boolean
language sql
immutable
as $$
  select lower(trim(coalesce(p_username, ''))) in ('fazil', 'amil');
$$;

-- 2) Global çat mesajını silmək (yalnız Owner tokeni ilə icazəli)
create or replace function public.admin_delete_trade_message(
  p_token text,
  p_message_id text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $$
begin
  -- TODO: Sessiya tokenindən istifadəçi adını yoxlayın:
  -- if not public.is_owner_username(v_caller_username) then
  --   return jsonb_build_object('ok', false, 'error', 'Yalnız Owner icazəlidir.');
  -- end if;

  delete from public.trade_messages where id = p_message_id;
  return jsonb_build_object('ok', true, 'message_id', p_message_id);
end;
$$;

-- 3) İstifadəçilər siyahısı (yalnız Owner üçün)
-- create or replace function public.admin_list_players(p_token text) returns jsonb ...
--   Hər oyunçu üçün: { id, username, cash, chat_muted_until, is_owner }

-- 4) Pul əlavə / azalt / sıfırla (yalnız Owner üçün)
-- create or replace function public.admin_adjust_cash(
--   p_token text, p_target_username text, p_mode text, p_amount integer
-- ) returns jsonb ...
--   p_mode: 'ADD' | 'SUB' | 'RESET'

-- 5) Çat timeout / unmute (yalnız Owner üçün)
-- create or replace function public.admin_set_chat_timeout(
--   p_token text, p_target_username text, p_duration_minutes integer
-- ) returns jsonb ...
--   p_duration_minutes <= 0 => muted_until = 0
