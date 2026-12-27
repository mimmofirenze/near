SET local check_function_bodies = off;

CREATE EXTENSION "pg_net" SCHEMA "extensions";

CREATE TABLE "public"."conversation_members" (
  "conversation_id" uuid                     NOT NULL,
  "user_id"         uuid                     NOT NULL,
  "joined_at"       timestamp with time zone NOT NULL DEFAULT now(),
  "last_read_at"    timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "conversation_members_pkey" PRIMARY KEY (conversation_id, user_id)
);

ALTER TABLE "public"."conversation_members"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."conversation_members" FROM "anon";

CREATE TABLE "public"."conversations" (
  "id"              uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "direct_pair_key" text                     NOT NULL,
  "created_at"      timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"      timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "conversations_direct_pair_key_key" UNIQUE (direct_pair_key),
  CONSTRAINT "conversations_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."conversations"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."conversations" FROM "anon";

CREATE TABLE "public"."friendships" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "sender_id"   uuid                     NOT NULL,
  "receiver_id" uuid                     NOT NULL,
  "status"      text                     NOT NULL DEFAULT 'pending'::text,
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"  timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "friendships_pkey" PRIMARY KEY (id),
  CONSTRAINT "friendships_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text]))),
  CONSTRAINT "unique_friendship_request" UNIQUE (sender_id, receiver_id),
  CONSTRAINT "users_cannot_friend_themselves" CHECK ((sender_id <> receiver_id))
);

ALTER TABLE "public"."friendships"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."messages" (
  "id"                  uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "conversation_id"     uuid                     NOT NULL,
  "sender_id"           uuid                     NOT NULL,
  "body"                text                     NOT NULL,
  "created_at"          timestamp with time zone NOT NULL DEFAULT now(),
  "reply_to_message_id" uuid,
  "edited_at"           timestamp with time zone,
  "deleted_at"          timestamp with time zone,
  "client_id"           uuid,
  "delivered_at"        timestamp with time zone,
  CONSTRAINT "messages_body_check" CHECK (((char_length(btrim(body)) >= 1) AND (char_length(btrim(body)) <= 2000))),
  CONSTRAINT "messages_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."messages"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."messages" FROM "anon";

CREATE TABLE "public"."nearby_notification_cooldowns" (
  "user_id"          uuid                     NOT NULL,
  "friend_id"        uuid                     NOT NULL,
  "last_notified_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "nearby_notification_cooldowns_pkey" PRIMARY KEY (user_id, friend_id)
);

ALTER TABLE "public"."nearby_notification_cooldowns"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."notification_settings" (
  "user_id"              uuid                     NOT NULL,
  "nearby_notifications" boolean                  NOT NULL DEFAULT true,
  "updated_at"           timestamp with time zone NOT NULL DEFAULT now(),
  "nearby_radius_meters" integer                  NOT NULL DEFAULT 500,
  CONSTRAINT "notification_settings_pkey" PRIMARY KEY (user_id)
);

ALTER TABLE "public"."notification_settings"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."profiles" (
  "id"           uuid                     NOT NULL,
  "first_name"   text                     NOT NULL,
  "username"     text,
  "bio"          text,
  "avatar_url"   text,
  "created_at"   timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"   timestamp with time zone NOT NULL DEFAULT now(),
  "country_code" text,
  CONSTRAINT "profiles_pkey" PRIMARY KEY (id),
  CONSTRAINT "profiles_username_key" UNIQUE (username)
);

ALTER TABLE "public"."profiles"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."push_tokens" (
  "id"              uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "user_id"         uuid                     NOT NULL,
  "expo_push_token" text                     NOT NULL,
  "platform"        text                     NOT NULL,
  "created_at"      timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"      timestamp with time zone NOT NULL DEFAULT now(),
  "session_id"      uuid,
  CONSTRAINT "push_tokens_pkey" PRIMARY KEY (id),
  CONSTRAINT "push_tokens_user_id_expo_push_token_key" UNIQUE (user_id, expo_push_token)
);

ALTER TABLE "public"."push_tokens"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."user_locations" (
  "user_id"    uuid                     NOT NULL,
  "latitude"   double precision,
  "longitude"  double precision,
  "accuracy"   double precision,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "user_locations_pkey" PRIMARY KEY (user_id)
);

ALTER TABLE "public"."user_locations"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."visited_countries" (
  "user_id"      uuid                     NOT NULL,
  "country_code" text                     NOT NULL,
  "created_at"   timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "visited_countries_pkey" PRIMARY KEY (user_id, country_code)
);

ALTER TABLE "public"."visited_countries"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."waitlist" (
  "id"         bigint                   GENERATED BY DEFAULT AS IDENTITY NOT NULL,
  "email"      text                     NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "waitlist_email_key" UNIQUE (email),
  CONSTRAINT "waitlist_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."waitlist"
  ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.bump_conversation_updated_at()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
begin

  update public.conversations
  set updated_at = new.created_at
  where id = new.conversation_id;

  return new;

end;
$function$;

CREATE OR REPLACE FUNCTION public.can_send_message (
  p_conversation_id uuid
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
  select exists (
    select 1

    from public.conversation_members me

    join public.conversation_members other
      on other.conversation_id = me.conversation_id
     and other.user_id <> me.user_id

    where me.conversation_id = p_conversation_id
      and me.user_id = auth.uid()

      and exists (
        select 1
        from public.friendships f
        where f.status = 'accepted'
          and (
            (
              f.sender_id = me.user_id
              and f.receiver_id = other.user_id
            )
            or
            (
              f.sender_id = other.user_id
              and f.receiver_id = me.user_id
            )
          )
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.create_notification_settings()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
begin
  insert into public.notification_settings (
    user_id,
    nearby_notifications,
    nearby_radius_meters,
    updated_at
  )
  values (
    new.id,
    true,
    500,
    now()
  )
  on conflict (user_id) do nothing;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_conversations()
  RETURNS TABLE (
    conversation_id        uuid,
    friend_id              uuid,
    friend_first_name      text,
    friend_username        text,
    friend_avatar_url      text,
    friend_country_code    text,
    last_message           text,
    last_message_at        timestamp with time zone,
    last_message_sender_id uuid,
    unread_count           bigint
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
  select
    c.id as conversation_id,
    other.user_id as friend_id,
    p.first_name as friend_first_name,
    p.username as friend_username,
    p.avatar_url as friend_avatar_url,
    p.country_code as friend_country_code,

    latest.body as last_message,
    latest.created_at as last_message_at,
    latest.sender_id as last_message_sender_id,

    (
      select count(*)
      from public.messages unread
      where unread.conversation_id = c.id
        and unread.sender_id <> auth.uid()
        and unread.created_at > me.last_read_at
    )::bigint as unread_count

  from public.conversation_members me

  join public.conversations c
    on c.id = me.conversation_id

  join public.conversation_members other
    on other.conversation_id = c.id
   and other.user_id <> me.user_id

  left join public.profiles p
    on p.id = other.user_id

  left join lateral (
    select
      m.body,
      m.created_at,
      m.sender_id
    from public.messages m
    where m.conversation_id = c.id
    order by m.created_at desc
    limit 1
  ) latest on true

  where me.user_id = auth.uid()

  order by
    coalesce(latest.created_at, c.updated_at) desc;
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  base_username text;
  generated_username text;
begin
  base_username := lower(
    regexp_replace(
      coalesce(new.raw_user_meta_data ->> 'first_name', 'user'),
      '[^a-zA-Z0-9]',
      '',
      'g'
    )
  );

  if base_username = '' then
    base_username := 'user';
  end if;

  loop
    generated_username :=
      base_username ||
      lpad(floor(random() * 10000)::text, 4, '0');

    exit when not exists (
      select 1
      from public.profiles
      where username = generated_username
    );
  end loop;

  insert into public.profiles (
    id,
    first_name,
    username
  )
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'first_name', ''),
    generated_username
  );

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.is_conversation_member (
  p_conversation_id uuid
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
  select exists (
    select 1
    from public.conversation_members cm
    where cm.conversation_id = p_conversation_id
      and cm.user_id = auth.uid()
  );
$function$;

CREATE OR REPLACE FUNCTION public.mark_message_delivered (
  p_message_id uuid
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
begin
  update public.messages m
  set delivered_at = coalesce(
    m.delivered_at,
    now()
  )
  where m.id = p_message_id
    and m.sender_id <> auth.uid()
    and exists (
      select 1
      from public.conversation_members cm
      where cm.conversation_id =
        m.conversation_id
        and cm.user_id = auth.uid()
    );
end;
$function$;

CREATE OR REPLACE FUNCTION public.open_or_create_direct_conversation (
  p_friend_id uuid
)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_user_id uuid;
  v_pair_key text;
  v_conversation_id uuid;
begin

  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;


  if p_friend_id is null then
    raise exception 'Friend id is required';
  end if;


  if p_friend_id = v_user_id then
    raise exception 'You cannot create a conversation with yourself';
  end if;


  -- Must currently be accepted friends.
  if not exists (
    select 1
    from public.friendships f
    where f.status = 'accepted'
      and (
        (
          f.sender_id = v_user_id
          and f.receiver_id = p_friend_id
        )
        or
        (
          f.sender_id = p_friend_id
          and f.receiver_id = v_user_id
        )
      )
  ) then
    raise exception 'Users are not accepted friends';
  end if;


  -- Same key regardless of who starts the conversation.
  v_pair_key :=
    least(v_user_id::text, p_friend_id::text)
    || ':'
    || greatest(v_user_id::text, p_friend_id::text);


  -- Prevent two simultaneous devices from creating
  -- duplicate conversations.
  perform pg_advisory_xact_lock(
    hashtext(v_pair_key)::bigint
  );


  -- Maybe it already exists.
  select c.id
  into v_conversation_id
  from public.conversations c
  where c.direct_pair_key = v_pair_key
  limit 1;


  if v_conversation_id is not null then
    return v_conversation_id;
  end if;


  -- Create conversation.
  insert into public.conversations (
    direct_pair_key
  )
  values (
    v_pair_key
  )
  returning id into v_conversation_id;


  -- Add both members.
  insert into public.conversation_members (
    conversation_id,
    user_id
  )
  values
    (v_conversation_id, v_user_id),
    (v_conversation_id, p_friend_id);


  return v_conversation_id;

end;
$function$;

CREATE OR REPLACE FUNCTION public.register_active_push_token (
  p_token    text,
  p_platform text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
DECLARE
    v_user_id uuid := auth.uid();
    v_session_id uuid :=
        (auth.jwt() ->> 'session_id')::uuid;
BEGIN
    IF v_user_id IS NULL OR v_session_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF p_token IS NULL OR trim(p_token) = '' THEN
        RAISE EXCEPTION 'Invalid push token';
    END IF;

    IF p_platform IS NULL
        OR p_platform NOT IN ('android', 'ios') THEN
        RAISE EXCEPTION 'Invalid platform';
    END IF;

    LOCK TABLE public.push_tokens
    IN SHARE ROW EXCLUSIVE MODE;

    DELETE FROM public.push_tokens
    WHERE user_id = v_user_id
       OR expo_push_token = p_token;

    INSERT INTO public.push_tokens (
        user_id,
        expo_push_token,
        platform,
        session_id,
        updated_at
    )
    VALUES (
        v_user_id,
        p_token,
        p_platform,
        v_session_id,
        now()
    );
END;
$function$;

REVOKE ALL ON FUNCTION "public"."register_active_push_token"(text, text) FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.reply_to (
  message_row public.messages
)
  RETURNS SETOF public.messages
  LANGUAGE sql
  STABLE
  ROWS 1
  AS $function$
  select m.*
  from public.messages m
  where m.id = message_row.reply_to_message_id;
$function$;

CREATE OR REPLACE FUNCTION public.unregister_active_push_token()
  RETURNS void
  LANGUAGE sql
  SET search_path TO ''
  AS $function$
    DELETE FROM public.push_tokens
    WHERE user_id = auth.uid()
    AND session_id =
        (auth.jwt() ->> 'session_id')::uuid;
$function$;

REVOKE ALL ON FUNCTION "public"."unregister_active_push_token"() FROM PUBLIC, "anon";

ALTER TABLE "public"."conversation_members"
  ADD CONSTRAINT "conversation_members_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE "public"."conversation_members"
  ADD CONSTRAINT "conversation_members_conversation_id_fkey" FOREIGN KEY (conversation_id) REFERENCES public.conversations(id) ON DELETE CASCADE;

ALTER TABLE "public"."messages"
  ADD CONSTRAINT "messages_conversation_id_fkey" FOREIGN KEY (conversation_id) REFERENCES public.conversations(id) ON DELETE CASCADE;

ALTER TABLE "public"."messages"
  ADD CONSTRAINT "messages_reply_to_message_id_fkey" FOREIGN KEY (reply_to_message_id) REFERENCES public.messages(id) ON DELETE SET NULL;

ALTER TABLE "public"."messages"
  ADD CONSTRAINT "messages_sender_id_fkey" FOREIGN KEY (sender_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE "public"."nearby_notification_cooldowns"
  ADD CONSTRAINT "nearby_notification_cooldowns_friend_id_fkey" FOREIGN KEY (friend_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE "public"."nearby_notification_cooldowns"
  ADD CONSTRAINT "nearby_notification_cooldowns_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE "public"."notification_settings"
  ADD CONSTRAINT "notification_settings_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE "public"."profiles"
  ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE "public"."friendships"
  ADD CONSTRAINT "friendships_receiver_id_fkey" FOREIGN KEY (receiver_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."friendships"
  ADD CONSTRAINT "friendships_sender_id_fkey" FOREIGN KEY (sender_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."push_tokens"
  ADD CONSTRAINT "push_tokens_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE "public"."user_locations"
  ADD CONSTRAINT "user_locations_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."visited_countries"
  ADD CONSTRAINT "visited_countries_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

CREATE INDEX conversation_members_user_idx ON public.conversation_members USING btree (user_id);

CREATE INDEX friendships_receiver_id_index ON public.friendships USING btree (receiver_id);

CREATE INDEX friendships_sender_id_index ON public.friendships USING btree (sender_id);

CREATE INDEX friendships_status_index ON public.friendships USING btree (status);

CREATE UNIQUE INDEX messages_client_id_idx ON public.messages USING btree (client_id)
  WHERE (client_id IS NOT NULL);

CREATE INDEX messages_conversation_created_idx ON public.messages USING btree (conversation_id, created_at DESC);

CREATE INDEX messages_reply_to_message_id_idx ON public.messages USING btree (reply_to_message_id);

CREATE TRIGGER on_auth_user_created_notification_settings
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.create_notification_settings();

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

CREATE TRIGGER "friendship-notifications"
  AFTER INSERT OR UPDATE ON public.friendships
  FOR EACH ROW
  EXECUTE FUNCTION
    supabase_functions.http_request('https://crbbfsylryqhojwafzvz.supabase.co/functions/v1/friendship-notifications', 'POST',
    '{"Content-type":"application/json","Authorization":"Bearer REDACTED"}', '{}', '5000');

CREATE TRIGGER on_message_insert_update_conversation
  AFTER INSERT ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.bump_conversation_updated_at();

CREATE TRIGGER "send-chat-push"
  AFTER INSERT ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION
    supabase_functions.http_request('https://crbbfsylryqhojwafzvz.supabase.co/functions/v1/send-chat-push', 'POST',
    '{"Content-type":"application/json","Authorization":"Bearer REDACTED","x-chat-webhook-secret":"REDACTED"}', '{}', '1000');

CREATE TRIGGER "check-nearby-on-location-update"
  AFTER INSERT OR UPDATE ON public.user_locations
  FOR EACH ROW
  EXECUTE FUNCTION
    supabase_functions.http_request('https://crbbfsylryqhojwafzvz.supabase.co/functions/v1/check-nearby-friends', 'POST',
    '{"Content-type":"application/json","x-near-webhook-secret":"REDACTED"}', '{}', '5000');

CREATE POLICY "Members can view conversation members" ON "public"."conversation_members"
  FOR SELECT
  TO "authenticated"
  USING (public.is_conversation_member(conversation_id));

CREATE POLICY "Users can update own read status" ON "public"."conversation_members"
  FOR UPDATE
  TO "authenticated"
  USING ((user_id = auth.uid()))
  WITH CHECK ((user_id = auth.uid()));

CREATE POLICY "Members can view conversations" ON "public"."conversations"
  FOR SELECT
  TO "authenticated"
  USING (public.is_conversation_member(id));

CREATE POLICY "Receivers can accept friend requests" ON "public"."friendships"
  FOR UPDATE
  TO "authenticated"
  USING (((( SELECT auth.uid() AS uid) = receiver_id) AND (status = 'pending'::text)))
  WITH CHECK (((( SELECT auth.uid() AS uid) = receiver_id) AND (status = 'accepted'::text)));

CREATE POLICY "Users can delete their friendships" ON "public"."friendships"
  FOR DELETE
  TO "authenticated"
  USING (((( SELECT auth.uid() AS uid) = sender_id) OR (( SELECT auth.uid() AS uid) = receiver_id)));

CREATE POLICY "Users can send friend requests" ON "public"."friendships"
  FOR INSERT
  TO "authenticated"
  WITH CHECK (((( SELECT auth.uid() AS uid) = sender_id) AND (sender_id <> receiver_id) AND (status = 'pending'::text)));

CREATE POLICY "Users can view their friendships" ON "public"."friendships"
  FOR SELECT
  TO "authenticated"
  USING (((( SELECT auth.uid() AS uid) = sender_id) OR (( SELECT auth.uid() AS uid) = receiver_id)));

CREATE POLICY "Friends can send messages" ON "public"."messages"
  FOR INSERT
  TO "authenticated"
  WITH CHECK (((sender_id = auth.uid()) AND public.can_send_message(conversation_id)));

CREATE POLICY "Members can view messages" ON "public"."messages"
  FOR SELECT
  TO "authenticated"
  USING (public.is_conversation_member(conversation_id));

CREATE POLICY "messages_update_own" ON "public"."messages"
  FOR UPDATE
  TO "authenticated"
  USING ((sender_id = auth.uid()))
  WITH CHECK ((sender_id = auth.uid()));

CREATE POLICY "Users can insert own notification settings" ON "public"."notification_settings"
  FOR INSERT
  TO PUBLIC
  WITH CHECK ((auth.uid() = user_id));

CREATE POLICY "Users can read own notification settings" ON "public"."notification_settings"
  FOR SELECT
  TO PUBLIC
  USING ((auth.uid() = user_id));

CREATE POLICY "Users can update own notification settings" ON "public"."notification_settings"
  FOR UPDATE
  TO PUBLIC
  USING ((auth.uid() = user_id))
  WITH CHECK ((auth.uid() = user_id));

CREATE POLICY "Authenticated users can view profiles" ON "public"."profiles"
  FOR SELECT
  TO "authenticated"
  USING (true);

CREATE POLICY "Users can update their own profile" ON "public"."profiles"
  FOR UPDATE
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = id))
  WITH CHECK ((( SELECT auth.uid() AS uid) = id));

CREATE POLICY "Users can delete own push tokens" ON "public"."push_tokens"
  FOR DELETE
  TO PUBLIC
  USING ((auth.uid() = user_id));

CREATE POLICY "Users can insert own push tokens" ON "public"."push_tokens"
  FOR INSERT
  TO PUBLIC
  WITH CHECK ((auth.uid() = user_id));

CREATE POLICY "Users can read own push tokens" ON "public"."push_tokens"
  FOR SELECT
  TO PUBLIC
  USING ((auth.uid() = user_id));

CREATE POLICY "Users can update own push tokens" ON "public"."push_tokens"
  FOR UPDATE
  TO PUBLIC
  USING ((auth.uid() = user_id))
  WITH CHECK ((auth.uid() = user_id));

CREATE POLICY "Users can insert their own location" ON "public"."user_locations"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((user_id = auth.uid()));

CREATE POLICY "Users can update their own location" ON "public"."user_locations"
  FOR UPDATE
  TO "authenticated"
  USING ((user_id = auth.uid()))
  WITH CHECK ((user_id = auth.uid()));

CREATE POLICY "Users can view friend locations" ON "public"."user_locations"
  FOR SELECT
  TO "authenticated"
  USING (((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM public.friendships
  WHERE
    ((friendships.status = 'accepted'::text) AND (((friendships.sender_id = auth.uid()) AND (friendships.receiver_id = user_locations.user_id)) OR ((friendships.receiver_id =
    auth.uid()) AND (friendships.sender_id = user_locations.user_id))))))));

CREATE POLICY "Users can add their own visited countries" ON "public"."visited_countries"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));

CREATE POLICY "Users can delete their own visited countries" ON "public"."visited_countries"
  FOR DELETE
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = user_id));

CREATE POLICY "Users can view visited countries" ON "public"."visited_countries"
  FOR SELECT
  TO "authenticated"
  USING (true);

CREATE POLICY "Allow public waitlist signups" ON "public"."waitlist"
  FOR INSERT
  TO "anon"
  WITH CHECK (true);

CREATE POLICY "Users can delete their own avatar" ON "storage"."objects"
  FOR DELETE
  TO "authenticated"
  USING (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY "Users can update their own avatar" ON "storage"."objects"
  FOR UPDATE
  TO "authenticated"
  USING (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)))
  WITH CHECK (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY "Users can upload their own avatar" ON "storage"."objects"
  FOR INSERT
  TO "authenticated"
  WITH CHECK (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY "Users can view their own avatar files" ON "storage"."objects"
  FOR SELECT
  TO "authenticated"
  USING (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

ALTER PUBLICATION "supabase_realtime" ADD TABLE "public"."conversation_members";

ALTER PUBLICATION "supabase_realtime" ADD TABLE "public"."friendships";

ALTER PUBLICATION "supabase_realtime" ADD TABLE "public"."messages";

ALTER PUBLICATION "supabase_realtime" ADD TABLE "public"."user_locations";

COMMENT ON EXTENSION "pg_net" IS 'Async HTTP';

GRANT EXECUTE ON FUNCTION "public"."bump_conversation_updated_at"() TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."bump_conversation_updated_at"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."bump_conversation_updated_at"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."bump_conversation_updated_at"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."can_send_message"(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."can_send_message"(uuid) TO "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."can_send_message"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."can_send_message"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."can_send_message"(uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."create_notification_settings"() TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."create_notification_settings"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."create_notification_settings"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."create_notification_settings"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."get_my_conversations"() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."get_my_conversations"() TO "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."get_my_conversations"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."get_my_conversations"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."get_my_conversations"() TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."handle_new_user"() TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."handle_new_user"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."handle_new_user"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."handle_new_user"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_conversation_member"(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."is_conversation_member"(uuid) TO "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."is_conversation_member"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."is_conversation_member"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."is_conversation_member"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."mark_message_delivered"(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."mark_message_delivered"(uuid) TO "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."mark_message_delivered"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."mark_message_delivered"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."mark_message_delivered"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."open_or_create_direct_conversation"(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."open_or_create_direct_conversation"(uuid) TO "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."open_or_create_direct_conversation"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."open_or_create_direct_conversation"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."open_or_create_direct_conversation"(uuid) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."register_active_push_token"(text, text) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."register_active_push_token"(text, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."register_active_push_token"(text, text) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."register_active_push_token"(text, text) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."reply_to"(public.messages) TO PUBLIC, "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."reply_to"(public.messages) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."reply_to"(public.messages) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."reply_to"(public.messages) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."unregister_active_push_token"() TO "authenticated";

REVOKE ALL ON FUNCTION "public"."unregister_active_push_token"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."unregister_active_push_token"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."unregister_active_push_token"() TO "service_role";

REVOKE ALL ON SEQUENCE "public"."waitlist_id_seq" FROM "anon";

GRANT SELECT, UPDATE, USAGE ON SEQUENCE "public"."waitlist_id_seq" TO "anon";

REVOKE ALL ON SEQUENCE "public"."waitlist_id_seq" FROM "authenticated";

GRANT SELECT, UPDATE, USAGE ON SEQUENCE "public"."waitlist_id_seq" TO "authenticated";

REVOKE ALL ON SEQUENCE "public"."waitlist_id_seq" FROM "postgres";

GRANT SELECT, UPDATE, USAGE ON SEQUENCE "public"."waitlist_id_seq" TO "postgres";

REVOKE ALL ON SEQUENCE "public"."waitlist_id_seq" FROM "service_role";

GRANT SELECT, UPDATE, USAGE ON SEQUENCE "public"."waitlist_id_seq" TO "service_role";

REVOKE ALL ON TABLE "public"."conversation_members" FROM "authenticated";

REVOKE ALL ("last_read_at") ON TABLE "public"."conversation_members" FROM "authenticated";

GRANT UPDATE ("last_read_at") ON TABLE "public"."conversation_members" TO "authenticated";

GRANT SELECT ON TABLE "public"."conversation_members" TO "authenticated";

REVOKE ALL ON TABLE "public"."conversation_members" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."conversation_members" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."conversation_members" TO "service_role";

REVOKE ALL ON TABLE "public"."conversations" FROM "authenticated";

GRANT SELECT ON TABLE "public"."conversations" TO "authenticated";

REVOKE ALL ON TABLE "public"."conversations" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."conversations" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."conversations" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."friendships" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."friendships" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."friendships" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."friendships" TO "service_role";

REVOKE ALL ON TABLE "public"."messages" FROM "authenticated";

REVOKE ALL ("body") ON TABLE "public"."messages" FROM "authenticated";

GRANT INSERT ("body"), UPDATE ("body") ON TABLE "public"."messages" TO "authenticated";

REVOKE ALL ("client_id") ON TABLE "public"."messages" FROM "authenticated";

GRANT INSERT ("client_id"), SELECT ("client_id") ON TABLE "public"."messages" TO "authenticated";

REVOKE ALL ("conversation_id") ON TABLE "public"."messages" FROM "authenticated";

GRANT INSERT ("conversation_id") ON TABLE "public"."messages" TO "authenticated";

REVOKE ALL ("deleted_at") ON TABLE "public"."messages" FROM "authenticated";

GRANT SELECT ("deleted_at"), UPDATE ("deleted_at") ON TABLE "public"."messages" TO "authenticated";

REVOKE ALL ("delivered_at") ON TABLE "public"."messages" FROM "authenticated";

GRANT SELECT ("delivered_at") ON TABLE "public"."messages" TO "authenticated";

REVOKE ALL ("edited_at") ON TABLE "public"."messages" FROM "authenticated";

GRANT SELECT ("edited_at"), UPDATE ("edited_at") ON TABLE "public"."messages" TO "authenticated";

REVOKE ALL ("reply_to_message_id") ON TABLE "public"."messages" FROM "authenticated";

GRANT INSERT ("reply_to_message_id"), SELECT ("reply_to_message_id") ON TABLE "public"."messages" TO "authenticated";

REVOKE ALL ("sender_id") ON TABLE "public"."messages" FROM "authenticated";

GRANT INSERT ("sender_id") ON TABLE "public"."messages" TO "authenticated";

GRANT SELECT ON TABLE "public"."messages" TO "authenticated";

REVOKE ALL ON TABLE "public"."messages" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."messages" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."messages" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."nearby_notification_cooldowns" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."nearby_notification_cooldowns" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."nearby_notification_cooldowns" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."nearby_notification_cooldowns" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."notification_settings" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."notification_settings" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."notification_settings" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."notification_settings" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."profiles" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."profiles" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."profiles" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."profiles" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."push_tokens" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."push_tokens" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."push_tokens" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."push_tokens" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."user_locations" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."user_locations" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."user_locations" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."user_locations" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."visited_countries" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."visited_countries" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."visited_countries" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."visited_countries" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."waitlist" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."waitlist" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."waitlist" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."waitlist" TO "service_role";

