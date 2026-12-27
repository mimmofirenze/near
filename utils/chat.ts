import { supabase } from "../lib/supabase";
import { AppState } from "react-native";

export type ChatMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  reply_to_message_id: string | null;
  edited_at: string | null;
  deleted_at: string | null;
  delivered_at: string | null;
  client_id: string | null;
  local_status?: "pending" | "failed";

  reply_to?: {
    id: string;
    sender_id: string;
    body: string;
  } | null;
};

export type ChatUser = {
  id: string;
  first_name: string;
  username: string | null;
  avatar_url: string | null;
};

export async function openOrCreateDirectConversation(
  friendId: string
) {
  const { data, error } = await supabase.rpc(
    "open_or_create_direct_conversation",
    {
      p_friend_id: friendId,
    }
  );

  return {
    conversationId: data as string | null,
    error,
  };
}

export async function getMessages(
  conversationId: string,
  before?: string,
  limit = 40
) {
  let query = supabase
    .from("messages")
        .select(`
      id,
      conversation_id,
      sender_id,
      body,
      created_at,
      reply_to_message_id,
      edited_at,
      deleted_at,
      client_id,
      delivered_at,
      reply_to (
        id,
        sender_id,
        body
      )
    `)
    .eq("conversation_id", conversationId)
    .order("created_at", {
      ascending: false,
    })
    .limit(limit);

  if (before) {
    query = query.lt("created_at", before);
  }

  const { data, error } = await query;

  return {
    messages: (data ?? []) as ChatMessage[],
    error,
  };
}

export async function sendMessage(
  conversationId: string,
  text: string,
  replyToMessageId?: string | null,
  clientId?: string | null
) {
  const cleanText = text.trim();

  if (!cleanText) {
    return {
      message: null,
      error: new Error("Message cannot be empty."),
    };
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      message: null,
      error:
        userError ??
        new Error("No authenticated user."),
    };
  }

  const { data, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: conversationId,
      sender_id: user.id,
      body: cleanText.slice(0, 2000),
      reply_to_message_id: replyToMessageId ?? null,
      client_id: clientId ?? null,
    })
    .select(`
      id,
      conversation_id,
      sender_id,
      body,
      created_at,
      reply_to_message_id,
      edited_at,
      deleted_at,
      client_id,
      delivered_at,
      reply_to (
        id,
        sender_id,
        body
      )
    `)
    .single();

  return {
    message: data as ChatMessage | null,
    error,
  };
}

export async function editMessage(
  messageId: string,
  text: string
) {
  const cleanText = text.trim();

  if (!cleanText) {
    return {
      message: null,
      error: new Error("Message cannot be empty."),
    };
  }

  const editedAt = new Date().toISOString();

  const { data, error } = await supabase
    .from("messages")
    .update({
      body: cleanText.slice(0, 2000),
      edited_at: editedAt,
    })
    .eq("id", messageId)
    .select(
      "id, body, edited_at, deleted_at"
    )
    .single();

  return {
    message: data,
    error,
  };
}

export async function deleteMessage(
  messageId: string
) {
  const deletedAt = new Date().toISOString();

  const { data, error } = await supabase
    .from("messages")
    .update({
      deleted_at: deletedAt,
    })
    .eq("id", messageId)
    .select(
      "id, body, edited_at, deleted_at"
    )
    .single();

  return {
    message: data,
    error,
  };
}

export async function markMessageDelivered(
  messageId: string
) {
  const { error } = await supabase.rpc(
    "mark_message_delivered",
    {
      p_message_id: messageId,
    }
  );

  return { error };
}

export function startMessageDeliveryReceipts(
    userId: string
) {
    let disposed = false;
    let syncing = false;
    let needsSync = false;

    const syncDelivery = async () => {
        if (
            disposed ||
            AppState.currentState !== "active"
        ) {
            return;
        }

        needsSync = true;

        if (syncing) return;

        syncing = true;

        try {
            while (
                needsSync &&
                !disposed &&
                AppState.currentState === "active"
            ) {
                needsSync = false;

                const { error } = await supabase.rpc(
                    "mark_pending_messages_delivered"
                );

                if (error) {
                    console.warn(
                        "Message delivery sync failed:",
                        error.message
                    );
                    break;
                }
            }
        } catch (error) {
            console.warn("Delivery sync failed:", error);
        } finally {
            syncing = false;
        }
    };

    const channel = supabase
        .channel(`message-delivery-${userId}`)
        .on(
            "postgres_changes",
            {
                event: "INSERT",
                schema: "public",
                table: "messages",
            },
            (payload) => {
                if (payload.new.sender_id !== userId) {
                    void syncDelivery();
                }
            }
        )
        .subscribe((status) => {
            if (status === "SUBSCRIBED") {
                void syncDelivery();
            }
        });

    const appStateSubscription =
        AppState.addEventListener("change", (state) => {
            if (state === "active") {
                void syncDelivery();
            }
        });

    void syncDelivery();

    return () => {
        disposed = true;
        appStateSubscription.remove();
        void supabase.removeChannel(channel);
    };
}

let messageChannelCounter = 0;

export function subscribeToMessages(
  conversationId: string,
  onMessage: (message: ChatMessage) => void
) {
    const channel = supabase
    .channel(`chat-${conversationId}-${++messageChannelCounter}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "messages",
        filter: `conversation_id=eq.${conversationId}`,
      },
      async (payload) => {
        const newMessage =
          payload.new as ChatMessage;

        if (!newMessage.reply_to_message_id) {
          onMessage(newMessage);

          return;
        }

        const { data: repliedMessage } =
          await supabase
            .from("messages")
            .select(
              "id, sender_id, body"
            )
            .eq(
              "id",
              newMessage.reply_to_message_id
            )
            .single();

        onMessage({
          ...newMessage,
          reply_to: repliedMessage
            ? {
                id: repliedMessage.id,
                sender_id:
                  repliedMessage.sender_id,
                body: repliedMessage.body,
              }
            : null,
        });
      }
    )
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "messages",
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        onMessage(payload.new as ChatMessage);
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export async function markConversationRead(
  conversationId: string,
  readAt: string = new Date().toISOString()
) {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      error:
        userError ??
        new Error("No authenticated user."),
    };
  }

  const { error } = await supabase
  .from("conversation_members")
  .update({
    last_read_at: readAt,
  })
  .eq("conversation_id", conversationId)
  .eq("user_id", user.id)
  .or(`last_read_at.is.null,last_read_at.lt.${readAt}`);

  return { error };
}

export function subscribeToConversationRead(
  conversationId: string,
  friendId: string,
  onRead: (readAt: string | null) => void
) {
  let disposed = false;

  const refresh = async () => {
    const { data, error } = await supabase
      .from("conversation_members")
      .select("last_read_at")
      .eq("conversation_id", conversationId)
      .eq("user_id", friendId)
      .maybeSingle();

    if (!disposed && !error) {
      onRead(data?.last_read_at ?? null);
    }
  };

  const channel = supabase
    .channel(`chat-read-${conversationId}-${friendId}`)
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "conversation_members",
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        if (
          !disposed &&
          payload.new.user_id === friendId
        ) {
          onRead(payload.new.last_read_at ?? null);
        }
      }
    )
    .subscribe((status) => {
      if (status === "SUBSCRIBED") {
        void refresh();
      }
    });

  const appStateSubscription =
    AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void refresh();
      }
    });

  void refresh();

  return () => {
    disposed = true;
    appStateSubscription.remove();
    void supabase.removeChannel(channel);
  };
}

export async function getConversationFriend(
  conversationId: string
) {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      friend: null,
      error:
        userError ??
        new Error("No authenticated user."),
    };
  }

  const { data: members, error: membersError } =
    await supabase
      .from("conversation_members")
      .select("user_id")
      .eq("conversation_id", conversationId);

  if (membersError) {
    return {
      friend: null,
      error: membersError,
    };
  }

  const friendId = members?.find(
    (member) => member.user_id !== user.id
  )?.user_id;

  if (!friendId) {
    return {
      friend: null,
      error: new Error(
        "Conversation friend not found."
      ),
    };
  }

  const { data, error } = await supabase
    .from("profiles")
    .select(
      "id, first_name, username, avatar_url"
    )
    .eq("id", friendId)
    .single();

  return {
    friend: data as ChatUser | null,
    error,
  };
}

export type ConversationListItem = {
  conversation_id: string;
  friend_id: string;
  friend_first_name: string | null;
  friend_username: string | null;
  friend_avatar_url: string | null;
  friend_country_code: string | null;
  last_message: string | null;
  last_message_at: string | null;
  last_message_sender_id: string | null;
  unread_count: number;
};

export async function getMyConversations() {
  const { data, error } = await supabase.rpc(
    "get_my_conversations"
  );

  return {
    conversations: (data ?? []) as ConversationListItem[],
    error,
  };
}

export function subscribeToConversationList(
  onChange: () => void
) {
  const channel = supabase
    .channel("conversation-list")
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "messages",
      },
      () => {
        onChange();
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export type TypingPayload = {
  userId: string;
  isTyping: boolean;
};

export function createTypingChannel(
  conversationId: string,
  onTypingChange: (
    payload: TypingPayload
  ) => void
) {
  const channel = supabase
    .channel(`typing-${conversationId}`)
    .on(
      "broadcast",
      {
        event: "typing",
      },
      ({ payload }) => {
        onTypingChange(
          payload as TypingPayload
        );
      }
    )
    .subscribe();

  const sendTyping = async (
    userId: string,
    isTyping: boolean
  ) => {
    await channel.send({
      type: "broadcast",
      event: "typing",
      payload: {
        userId,
        isTyping,
      },
    });
  };

  const unsubscribe = () => {
    supabase.removeChannel(channel);
  };

  return {
    sendTyping,
    unsubscribe,
  };
}