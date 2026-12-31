do $restore$
declare target_owner uuid := boozer_import.bound_owner('dev');
begin
  if (select count(*) from restore_profiles) <> 1
     or not exists (select from restore_profiles where id = target_owner)
     or (select count(*) from restore_binding) <> 1
     or not exists (select from restore_binding where owner_id = target_owner and environment = 'dev')
     or not exists (select from neon_auth."user" where id = target_owner)
     or exists (select from public.stores where user_id <> target_owner)
     or exists (select from public.items where user_id <> target_owner)
     or exists (select from public.purchases where user_id <> target_owner)
     or exists (select from public.wishlist_entries where user_id <> target_owner)
     or exists (select from public.bar_bottles where user_id <> target_owner)
     or exists (select from boozer_import.drafts where owner_id <> target_owner)
     or exists (select from boozer_import.aliases where owner_id <> target_owner) then
    raise exception 'Backup owner or environment does not match target';
  end if;

  update public.profiles p set created_at = r.created_at from restore_profiles r where p.id = r.id;
  if boozer_import.bound_owner('dev') is distinct from target_owner then
    raise exception 'Restored owner binding is invalid';
  end if;
end $restore$;
