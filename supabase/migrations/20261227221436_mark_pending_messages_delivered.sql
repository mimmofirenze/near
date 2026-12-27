CREATE OR REPLACE FUNCTION public.mark_pending_messages_delivered()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid := auth.uid();
    v_count integer;
BEGIN
    IF v_user_id IS NULL THEN
        RETURN 0;
    END IF;

    UPDATE public.messages AS m
    SET delivered_at = now()
    WHERE m.delivered_at IS NULL
      AND m.sender_id <> v_user_id
      AND EXISTS (
          SELECT 1
          FROM public.conversation_members AS cm
          WHERE cm.conversation_id = m.conversation_id
            AND cm.user_id = v_user_id
      );

    GET DIAGNOSTICS v_count = ROW_COUNT;

    RETURN v_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION
    public.mark_pending_messages_delivered()
    FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
    public.mark_pending_messages_delivered()
    TO authenticated;