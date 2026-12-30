import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../lib/supabase";


export const SETTINGS_KEYS = {
  shareLocation: "near:share-location",
  backgroundLocation: "near:background-location",
  nearbyNotifications: "near:nearby-notifications",
} as const;

export type NearSettings = {
  shareLocation: boolean;
  backgroundLocation: boolean;
  nearbyNotifications: boolean;
};

const DEFAULT_SETTINGS: NearSettings = {
  shareLocation: true,
  backgroundLocation: true,
  nearbyNotifications: true,
};

export async function getNearSettings(): Promise<NearSettings> {
  const values = await AsyncStorage.multiGet(
    Object.values(SETTINGS_KEYS)
  );

  const stored = Object.fromEntries(values);

  return {
    shareLocation:
      stored[SETTINGS_KEYS.shareLocation] === null
        ? DEFAULT_SETTINGS.shareLocation
        : stored[SETTINGS_KEYS.shareLocation] === "true",

    backgroundLocation:
      stored[SETTINGS_KEYS.backgroundLocation] === null
        ? DEFAULT_SETTINGS.backgroundLocation
        : stored[SETTINGS_KEYS.backgroundLocation] === "true",

    nearbyNotifications:
      stored[SETTINGS_KEYS.nearbyNotifications] === null
        ? DEFAULT_SETTINGS.nearbyNotifications
        : stored[SETTINGS_KEYS.nearbyNotifications] === "true",
  };
}

export async function setShareLocation(value: boolean) {
  await AsyncStorage.setItem(
    SETTINGS_KEYS.shareLocation,
    String(value)
  );
}

export async function setBackgroundLocation(value: boolean) {
  await AsyncStorage.setItem(
    SETTINGS_KEYS.backgroundLocation,
    String(value)
  );
}

export async function setNearbyNotifications(value: boolean) {
  // Save locally
  await AsyncStorage.setItem(
    SETTINGS_KEYS.nearbyNotifications,
    String(value)
  );

  // Save to Supabase
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return;
  }

  const { error } = await supabase
    .from("notification_settings")
    .update({
      nearby_notifications: value,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", user.id);

  if (error) {
    console.error(
      "UPDATE NEARBY NOTIFICATIONS ERROR:",
      error.message
    );
  }
}

export type LocationPrecision =
  | "precise"
  | "approximate";

const locationPrecisionCacheKey = (userId: string) =>
  `near:location-precision:${userId}`;

export async function getCachedLocationPrecision():
  Promise<LocationPrecision | null> {
  try {
    const {
      data: { session },
      error,
    } = await supabase.auth.getSession();

    if (error || !session) return null;

    const value = await AsyncStorage.getItem(
      locationPrecisionCacheKey(session.user.id)
    );

    return value === "precise" || value === "approximate"
      ? value
      : null;
  } catch {
    return null;
  }
}

async function cacheLocationPrecision(
  userId: string,
  value: LocationPrecision
) {
  try {
    await AsyncStorage.setItem(
      locationPrecisionCacheKey(userId),
      value
    );
  } catch (error) {
    console.warn("Could not cache location precision:", error);
  }
}

export async function getLocationPrecision(): Promise<LocationPrecision> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError) {
    throw userError;
  }

  if (!user) {
    throw new Error("No authenticated user.");
  }

  const { data, error } = await supabase
    .from("user_locations")
    .select("location_precision")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    throw error;
  }

  const precision: LocationPrecision =
  data?.location_precision === "approximate"
    ? "approximate"
    : "precise";

await cacheLocationPrecision(user.id, precision);

return precision;
}

export async function setLocationPrecision(
  value: LocationPrecision
) {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError) {
    throw userError;
  }

  if (!user) {
    throw new Error("No authenticated user.");
  }

  const { error } = await supabase
    .from("user_locations")
    .upsert(
      {
        user_id: user.id,
        location_precision: value,

        ...(value === "precise"
          ? {
              latitude: null,
              longitude: null,
              accuracy: null,
            }
          : {}),
      },
      {
        onConflict: "user_id",
      }
    );

  if (error) {
    throw error;
  }
await cacheLocationPrecision(user.id, value);
}