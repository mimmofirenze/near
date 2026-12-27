import { createClient } from "npm:@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const supabase = createClient(
  supabaseUrl,
  serviceRoleKey
);

Deno.serve(async (req) => {
  try {
    const payload = await req.json();

    console.log(
      "FRIENDSHIP WEBHOOK:",
      JSON.stringify(payload)
    );

    const type = payload.type;
    const record = payload.record;
    const oldRecord = payload.old_record;

    if (!record) {
      return new Response("No record", {
        status: 200,
      });
    }

    let recipientId: string | null = null;
    let actorId: string | null = null;
    let title = "";
    let body = "";

    // -----------------------------------------
    // NEW FRIEND REQUEST
    // -----------------------------------------

    if (
      type === "INSERT" &&
      record.status === "pending"
    ) {
      actorId = record.sender_id;
      recipientId = record.receiver_id;

      const { data: senderProfile, error: profileError } =
        await supabase
          .from("profiles")
          .select("first_name")
          .eq("id", actorId)
          .maybeSingle();

      if (profileError) {
        console.error(
          "SENDER PROFILE ERROR:",
          profileError
        );
      }

      const name =
        senderProfile?.first_name ?? "Someone";

      title = `${name} sent you a friend request 👋`;
      body = "Tap to view the request.";
    }

    // -----------------------------------------
    // FRIEND REQUEST ACCEPTED
    // -----------------------------------------

    else if (
      type === "UPDATE" &&
      oldRecord?.status === "pending" &&
      record.status === "accepted"
    ) {
      // receiver is the person who accepted it
      actorId = record.receiver_id;

      // original sender receives the notification
      recipientId = record.sender_id;

      const {
        data: receiverProfile,
        error: profileError,
      } = await supabase
        .from("profiles")
        .select("first_name")
        .eq("id", actorId)
        .maybeSingle();

      if (profileError) {
        console.error(
          "RECEIVER PROFILE ERROR:",
          profileError
        );
      }

      const name =
        receiverProfile?.first_name ?? "Someone";

      title = `${name} accepted your friend request 🎉`;
      body = "You can now see each other on Near.";
    }

    // -----------------------------------------
    // IGNORE EVERYTHING ELSE
    // -----------------------------------------

    else {
      console.log(
        "Ignoring friendship event:",
        type,
        record.status
      );

      return new Response("Ignored", {
        status: 200,
      });
    }

    if (!recipientId) {
      return new Response("No recipient", {
        status: 200,
      });
    }

    // -----------------------------------------
    // GET RECIPIENT PUSH TOKENS
    // -----------------------------------------

    const { data: pushTokens, error: tokenError } =
      await supabase
        .from("push_tokens")
        .select("expo_push_token")
        .eq("user_id", recipientId);

    if (tokenError) {
      console.error(
        "PUSH TOKEN ERROR:",
        tokenError
      );

      return new Response(
        "Failed to load push tokens",
        {
          status: 500,
        }
      );
    }

    if (!pushTokens || pushTokens.length === 0) {
      console.log(
        "No push tokens for recipient:",
        recipientId
      );

      return new Response("No push tokens", {
        status: 200,
      });
    }

    // -----------------------------------------
    // SEND EXPO PUSH NOTIFICATIONS
    // -----------------------------------------

    const messages = pushTokens.map((tokenRow) => ({
      to: tokenRow.expo_push_token,
      sound: "default",
      title,
      body,

      data: {
        type:
          type === "INSERT"
            ? "friend_request"
            : "friend_request_accepted",
        friendshipId: record.id,
        userId: actorId,
      },
    }));

    console.log(
      "Sending friendship notifications:",
      messages.length
    );

    const expoResponse = await fetch(
      "https://exp.host/--/api/v2/push/send",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(messages),
      }
    );

    const expoResult = await expoResponse.json();

    console.log(
      "EXPO RESPONSE:",
      JSON.stringify(expoResult)
    );

    return new Response(
      JSON.stringify({
        success: true,
        notificationsSent: messages.length,
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
        },
      }
    );
  } catch (error) {
    console.error(
      "FRIENDSHIP NOTIFICATION ERROR:",
      error
    );

    return new Response(
      JSON.stringify({
        error:
          error instanceof Error
            ? error.message
            : "Unknown error",
      }),
      {
        status: 500,
        headers: {
          "Content-Type": "application/json",
        },
      }
    );
  }
});