import { createClient } from "npm:@supabase/supabase-js@2";

const WEBHOOK_SECRET = Deno.env.get("CHAT_WEBHOOK_SECRET");

const supabaseUrl =
  Deno.env.get("SUPABASE_URL")!;

const serviceRoleKey =
  Deno.env.get(
    "SUPABASE_SERVICE_ROLE_KEY"
  )!;

const supabase = createClient(
  supabaseUrl,
  serviceRoleKey
);

type MessageRecord = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

type WebhookPayload = {
  type: "INSERT";
  table: string;
  schema: string;
  record: MessageRecord;
  old_record: null;
};

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") {
      return Response.json(
        { error: "Method not allowed" },
        { status: 405 }
      );
    }

    const providedSecret =
      req.headers.get("x-chat-webhook-secret");

    if (!WEBHOOK_SECRET || providedSecret !== WEBHOOK_SECRET) {
      return Response.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const payload =
      (await req.json()) as WebhookPayload;

    console.log(
      "================================"
    );
    console.log("💬 CHAT PUSH START");

    if (
      payload?.type !== "INSERT" ||
      payload?.table !== "messages" ||
      payload?.schema !== "public"
    ) {
      return Response.json(
        {
          error:
            "Webhook is not a message insert.",
        },
        {
          status: 400,
        }
      );
    }

    const messageId = payload.record?.id;

if (typeof messageId !== "string" || !messageId) {
  return Response.json(
    { error: "Invalid message payload." },
    { status: 400 }
  );
}

const {
  data: storedMessage,
  error: messageError,
} = await supabase
  .from("messages")
  .select("id, conversation_id, sender_id, body")
  .eq("id", messageId)
  .maybeSingle();

if (messageError) {
  throw messageError;
}

if (!storedMessage) {
  return Response.json(
    { error: "Message does not exist." },
    { status: 404 }
  );
}

const message = storedMessage;

if (
  !message.conversation_id ||
  !message.sender_id ||
  typeof message.body !== "string" ||
  !message.body
) {
  return Response.json(
    { error: "Invalid stored message." },
    { status: 400 }
  );
}

    /*
 * Verify sender membership and find recipients.
 */
const {
  data: members,
  error: membersError,
} = await supabase
  .from("conversation_members")
  .select("user_id")
  .eq("conversation_id", message.conversation_id);

if (membersError) {
  throw membersError;
}

const senderIsMember = members?.some(
  (member) => member.user_id === message.sender_id
);

if (!senderIsMember) {
  return Response.json(
    { error: "Sender is not a conversation member." },
    { status: 403 }
  );
}

const recipientIds = [
  ...new Set(
    (members ?? [])
      .filter(
        (member) => member.user_id !== message.sender_id
      )
      .map((member) => member.user_id)
  ),
];

if (!recipientIds.length) {
  return Response.json({ sent: 0 });
}

    console.log(
      "Recipients:",
      recipientIds
    );

    /*
     * Get sender name.
     */
    const {
      data: senderProfile,
      error: profileError,
    } = await supabase
      .from("profiles")
      .select("first_name")
      .eq(
        "id",
        message.sender_id
      )
      .maybeSingle();

    if (profileError) {
      throw profileError;
    }

    const senderName =
      senderProfile?.first_name ??
      "New message";

    /*
     * Get push tokens for recipient.
     */
    const {
      data: pushTokens,
      error: tokenError,
    } = await supabase
      .from("push_tokens")
      .select(
        "user_id, expo_push_token"
      )
      .in(
        "user_id",
        recipientIds
      );

    if (tokenError) {
      throw tokenError;
    }

    console.log(
      "📱 Push tokens:",
      pushTokens?.length ?? 0
    );

    if (!pushTokens?.length) {
      console.log(
        "❌ No push token found"
      );

      return Response.json({
        sent: 0,
      });
    }

    /*
     * Limit notification preview.
     */
    const messagePreview =
      message.body.length > 150
        ? `${message.body.slice(
            0,
            147
          )}...`
        : message.body;

    /*
     * One push per registered device.
     */
    const notifications =
      pushTokens.map(
        ({ expo_push_token }) => ({
          to: expo_push_token,

          title: senderName,

          body: messagePreview,

          sound: "default",

          channelId: "default",

          data: {
            type: "chat_message",

            conversationId:
              message.conversation_id,

            messageId:
              message.id,

            senderId:
              message.sender_id,
          },
        })
      );

    console.log(
      "🚀 Sending pushes:",
      notifications.length
    );

    const pushResponse =
      await fetch(
        "https://exp.host/--/api/v2/push/send",
        {
          method: "POST",

          headers: {
            "Content-Type":
              "application/json",
          },

          body: JSON.stringify(
            notifications
          ),
        }
      );

    const pushResult =
      await pushResponse.json();

    console.log(
      "Expo response:",
      pushResult
    );

    if (!pushResponse.ok) {
      console.error(
        "❌ EXPO PUSH ERROR:",
        pushResult
      );

      return Response.json(
        {
          error:
            "Expo push request failed.",
          expo: pushResult,
        },
        {
          status: 500,
        }
      );
    }

    console.log(
      "✅ CHAT PUSH SENT"
    );

    console.log(
      "================================"
    );

    return Response.json({
      sent: notifications.length,
      expo: pushResult,
    });
  } catch (error) {
    console.error(
      "❌ CHAT PUSH ERROR:",
      error
    );

    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unknown error",
      },
      {
        status: 500,
      }
    );
  }
});