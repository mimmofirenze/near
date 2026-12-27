import { createClient } from "supabase";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const supabase = createClient(
  supabaseUrl,
  serviceRoleKey
);

const COOLDOWN_MINUTES = 360;

const WEBHOOK_SECRET =
    Deno.env.get("NEAR_WEBHOOK_SECRET");

function distanceInMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
) {
  const earthRadius = 6371000;

  const toRadians = (degrees: number) =>
    (degrees * Math.PI) / 180;

  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) ** 2;

  const c =
    2 *
    Math.atan2(
      Math.sqrt(a),
      Math.sqrt(1 - a)
    );

  return earthRadius * c;
}

Deno.serve(async (req) => {
    try {
        if (req.method !== "POST") {
            return Response.json(
                { error: "Method not allowed" },
                { status: 405 }
            );
        }

        const providedSecret =
            req.headers.get("x-near-webhook-secret");

        if (
            !WEBHOOK_SECRET ||
            providedSecret !== WEBHOOK_SECRET
        ) {
            return Response.json(
                { error: "Unauthorized" },
                { status: 401 }
            );
        }

        const payload = await req.json();

        if (
            payload?.schema !== "public" ||
            payload?.table !== "user_locations" ||
            !["INSERT", "UPDATE"].includes(payload?.type)
        ) {
            return Response.json(
                { error: "Invalid webhook event" },
                { status: 400 }
            );
        }

    // Direct client call:
    // { userId: "..." }
    //
    // Database Webhook:
    // { type: "UPDATE", table: "user_locations", record: {...} }

    const userId = payload.record?.user_id;

    //console.log("================================");
    //console.log("🔵 PROXIMITY CHECK START");
    //console.log("Event:", payload.type ?? "direct");
    //console.log("User:", userId);

    if (!userId) {
      return Response.json(
        { error: "Could not determine userId" },
        { status: 400 }
      );
    }

    // Get the user whose location just changed
    const { data: currentLocation, error: locationError } =
      await supabase
        .from("user_locations")
        .select("latitude, longitude")
        .eq("user_id", userId)
        .maybeSingle();

    if (locationError) {
      throw locationError;
    }

    if (
      !currentLocation ||
      currentLocation.latitude === null ||
      currentLocation.longitude === null
    ) {
      return Response.json({
        checked: true,
        nearbyFriends: 0,
      });
    }

    //console.log(
      //"📍 Current location:",
      //currentLocation
    //);

    // Get accepted friendships involving this user
    const { data: friendships, error: friendshipError } =
      await supabase
        .from("friendships")
        .select("sender_id, receiver_id")
        .eq("status", "accepted")
        .or(
          `sender_id.eq.${userId},receiver_id.eq.${userId}`
        );

    if (friendshipError) {
      throw friendshipError;
    }

    const friendIds = (friendships ?? []).map(
      (friendship) =>
        friendship.sender_id === userId
          ? friendship.receiver_id
          : friendship.sender_id
    );

    //console.log(
      //"👥 Friend IDs:",
      //friendIds
    //);

    if (friendIds.length === 0) {
      return Response.json({
        checked: true,
        nearbyFriends: 0,
      });
    }

    // Get locations for all accepted friends
    const { data: friendLocations, error: friendsError } =
      await supabase
        .from("user_locations")
        .select("user_id, latitude, longitude")
        .in("user_id", friendIds)
        .not("latitude", "is", null)
        .not("longitude", "is", null);

    if (friendsError) {
      throw friendsError;
    }

    let notificationsSent = 0;

    for (const friend of friendLocations ?? []) {

      //console.log("------------------------");
      //console.log(
        //"👤 Checking friend:",
        //friend.user_id
      //);
      const distance = distanceInMeters(
        currentLocation.latitude,
        currentLocation.longitude,
        friend.latitude,
        friend.longitude
      );

      //console.log(
        //"📏 Distance:",
        //Math.round(distance),
        //"meters"
      //);

      //console.log("✅ Friend is nearby");

      // The friend is the notification recipient.
      const { data: settings } = await supabase
      .from("notification_settings")
      .select(
        "nearby_notifications, nearby_radius_meters"
      )
      .eq("user_id", friend.user_id)
      .maybeSingle();

      //console.log(
        //"🔔 Notification settings:",
        //settings
      //);

      if (
        settings &&
        settings.nearby_notifications === false
      ) {
        //console.log(
          //"❌ Notifications disabled - skipping"
        //);
        continue;
      }

      //console.log("✅ Notifications enabled");

      const nearbyRadius =
      settings?.nearby_radius_meters ?? 500;

    //console.log(
      //"🔵 Recipient Near radius:",
      //nearbyRadius,
      //"meters"
    //);

    if (distance > nearbyRadius) {
      //console.log(
        //"❌ OUTSIDE RECIPIENT RANGE - skipping"
      //);
      continue;
    }

    //console.log("✅ Friend is inside recipient range");

      // Check cooldown for this recipient -> moving user pair.
      const { data: cooldown } = await supabase
        .from("nearby_notification_cooldowns")
        .select("last_notified_at")
        .eq("user_id", friend.user_id)
        .eq("friend_id", userId)
        .maybeSingle();

      if (cooldown) {
        const lastNotification =
          new Date(
            cooldown.last_notified_at
          ).getTime();

        const cooldownMilliseconds =
          COOLDOWN_MINUTES * 60 * 1000;

        const timeSinceLastNotification =
          Date.now() - lastNotification;

        //console.log(
         // "⏱️ Cooldown:",
          //Math.round(timeSinceLastNotification / 1000),
          //"seconds ago"
        //);

        if (
          timeSinceLastNotification <
          cooldownMilliseconds
        ) {
          //console.log(
            //"❌ COOLDOWN ACTIVE - skipping"
          //);
          continue;
        }
      }

      //console.log("✅ Cooldown passed");

      // Get the moving user's name for the notification.
      const { data: profile } = await supabase
        .from("profiles")
        .select("first_name")
        .eq("id", userId)
        .maybeSingle();

      const name =
        profile?.first_name ?? "A friend";

      // Get all devices belonging to the recipient.
      const { data: pushTokens, error: tokenError } =
        await supabase
          .from("push_tokens")
          .select("expo_push_token")
          .eq("user_id", friend.user_id);

      if (tokenError) {
        throw tokenError;
      }

      //console.log(
        //"📱 Push tokens found:",
        //pushTokens?.length ?? 0
      //);

      if (!pushTokens?.length) {
        //console.log("❌ No push tokens - skipping");
        continue;
      }

      //console.log("✅ Push token available");

      const messages = pushTokens.map(
        ({ expo_push_token }) => ({
          to: expo_push_token,
          title: `${name} is Near 👋`,
          body: "Do you want to say hi?",
          sound: "default",
          data: {
            type: "nearby_friend",
            friendId: userId,
          },
        })
      );

      const pushResponse = await fetch(
        "https://exp.host/--/api/v2/push/send",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(messages),
        }
      );

      if (!pushResponse.ok) {
        console.error(
          "Expo push error:",
          await pushResponse.text()
        );
        continue;
      }

      await supabase
        .from("nearby_notification_cooldowns")
        .upsert(
          {
            user_id: friend.user_id,
            friend_id: userId,
            last_notified_at:
              new Date().toISOString(),
          },
          {
            onConflict: "user_id,friend_id",
          }
        );

      notificationsSent++;
    }

    //console.log(
      //"🏁 CHECK FINISHED - notifications sent:",
      //notificationsSent
    //);
    //console.log("================================");

    return Response.json({
      checked: true,
      nearbyFriends:
        friendLocations?.length ?? 0,
      notificationsSent,
    });

  } catch (error) {
    console.error(error);

    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unknown error",
      },
      { status: 500 }
    );
  }
});