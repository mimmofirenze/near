import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  ActivityIndicator,
  AppState,
  Image,
  Pressable,
  Text,
  View,
  ScrollView,
  useWindowDimensions,
} from "react-native";

import ClusteredMapView from "react-native-map-clustering";

import MapView, {
  Circle,
  Marker,
  Region,
} from "react-native-maps";

import {
  router,
  useFocusEffect,
  useLocalSearchParams,
} from "expo-router";

import * as Location from "expo-location";

import { SafeAreaView } from "react-native-safe-area-context";

import { useAppTheme } from "../../contexts/themeContext";

import { getNearSettings } from "../../utils/settings";

import {
  updateCurrentUserLocation,
  getFriendLocations,
  subscribeToFriendLocationUpdates,
  restartBackgroundLocationTracking,
  stopBackgroundLocationTracking,
  watchCurrentUserLocation,
  type FriendLocation,
} from "../../utils/location";

import * as TaskManager from "expo-task-manager";
import { BACKGROUND_LOCATION_TASK } from "../../tasks/backgroundLocation";


import { supabase } from "../../lib/supabase";

import { useLoginTransition } from "../../contexts/loginTransitionContext";

import { useTranslation } from "react-i18next";

import { Image as CachedImage } from "expo-image";
import { useOnboarding } from "../../contexts/onboardingContext";


const DEFAULT_NEARBY_RADIUS_METERS = 500;

const NEARBY_RADIUS_OPTIONS = [
  { label: "500 m", value: 500 },
  { label: "1 km", value: 1000 },
  { label: "5 km", value: 5000 },
  { label: "10 km", value: 10000 },
  { label: "25 km", value: 25000 },
  { label: "50 km", value: 50000 },
  { label: "100 km", value: 100000 },
  { label: "200 km", value: 200000 },
  { label: "500 km", value: 500000 },
];

const MAP_ZOOM = {
  latitudeDelta: 0.2,
  longitudeDelta: 0.2,
};

const MAP_OVERVIEW_ZOOM = {
  latitudeDelta: 16,
  longitudeDelta: 16,
};

const FRIEND_MARKER_COLORS = [
  "#F43F5E",
  "#F59E0B",
  "#8B5CF6",
  "#22C55E",
  "#EC4899",
  "#06B6D4",
];

type Coordinates = {
  latitude: number;
  longitude: number;
};

function calculateDistanceMeters(
  firstCoordinates: Coordinates,
  secondCoordinates: Coordinates
) {
  const earthRadiusMetres = 6371000;

  const firstLatitude =
    (firstCoordinates.latitude * Math.PI) / 180;

  const secondLatitude =
    (secondCoordinates.latitude * Math.PI) / 180;

  const latitudeDifference =
    ((secondCoordinates.latitude -
      firstCoordinates.latitude) *
      Math.PI) /
    180;

  const longitudeDifference =
    ((secondCoordinates.longitude -
      firstCoordinates.longitude) *
      Math.PI) /
    180;

  const haversineValue =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(firstLatitude) *
      Math.cos(secondLatitude) *
      Math.sin(longitudeDifference / 2) ** 2;

  const angularDistance =
    2 *
    Math.atan2(
      Math.sqrt(haversineValue),
      Math.sqrt(1 - haversineValue)
    );

  return earthRadiusMetres * angularDistance;
}

function formatDistance(distanceMetres: number) {
  if (distanceMetres < 1000) {
    return `${Math.round(distanceMetres)} m`;
  }

  return `${(distanceMetres / 1000).toFixed(1)} km`;
}

function getApproximateRadius(
  friend: FriendLocation
) {
  return Math.max(friend.accuracy ?? 0, 800);
}

function formatApproximateDistance(
  distanceMetres: number,
  radiusMetres: number
) {
  const minimum = Math.max(
    0,
    Math.floor(
      (distanceMetres - radiusMetres) / 1000
    )
  );

  const maximum = Math.ceil(
    (distanceMetres + radiusMetres) / 1000
  );

  return `~${minimum}–${maximum} km`;
}

let backgroundSyncInFlight = false;
let lastBackgroundSyncAt = 0;
const BACKGROUND_SYNC_COOLDOWN_MS = 30_000;

export default function Home() {

  useEffect(() => {
  const checkBackgroundTask = async () => {
    console.log("TASK DEBUG:", {
      defined: TaskManager.isTaskDefined(BACKGROUND_LOCATION_TASK),

      registered:
        await TaskManager.isTaskRegisteredAsync(
          BACKGROUND_LOCATION_TASK
        ),

      locationStarted:
        await Location.hasStartedLocationUpdatesAsync(
          BACKGROUND_LOCATION_TASK
        ),

      tasks:
        await TaskManager.getRegisteredTasksAsync(),
    });
  };

  checkBackgroundTask();
}, []);

  const { theme, colorScheme } =
  useAppTheme();

  const { t, i18n } = useTranslation();

  const {
    tutorialVisible,
    homeTargets,
    notifyHomeLayout,
  } = useOnboarding();

  const { fontScale, width, height } = useWindowDimensions();

  const isLargeText = fontScale >= 1.3;

  const { friendId } = useLocalSearchParams<{
  friendId?: string;
}>();

  const defaultAvatar =
  colorScheme === "dark"
    ? require("../../assets/images/Sample_User_Icon-dark.png")
    : require("../../assets/images/Sample_User_Icon.png");

  const mapRef = useRef<MapView>(null);

  const [coordinates, setCoordinates] =
    useState<Coordinates | null>(null);

  const [nearbyRadius, setNearbyRadius] =
  useState<number | null>(null);

    const [showRadiusSelector, setShowRadiusSelector] =
      useState(false);

  const [friendLocations, setFriendLocations] =
    useState<FriendLocation[]>([]);

  const [selectedFriend, setSelectedFriend] =
    useState<FriendLocation | null>(null);

  const [friendCardHeight, setFriendCardHeight] = useState(0);

  const [loadingLocation, setLoadingLocation] =
    useState(true);

  const [locationError, setLocationError] =
    useState("");

useEffect(() => {
  const loadNearbyRadius = async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return;
    }

    const { data, error } = await supabase
      .from("notification_settings")
      .select("nearby_radius_meters")
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) {
      console.log(
        "LOAD NEARBY RADIUS ERROR:",
        error.message
      );
      return;
    }

    setNearbyRadius(
      data?.nearby_radius_meters ??
        DEFAULT_NEARBY_RADIUS_METERS
    );
  };

  loadNearbyRadius();
}, []);

  const loadCurrentLocation = async () => {
    try {
      setLoadingLocation(true);
      setLocationError("");

      const { location, error } =
        await updateCurrentUserLocation();

      if (error || !location) {
        setLocationError(
          error?.message ??
            t("home.locationError")
        );

        return;
      }

      const nextCoordinates = {
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
      };

      setCoordinates(nextCoordinates);

      mapRef.current?.animateToRegion(
        {
          ...nextCoordinates,
          ...MAP_ZOOM,
        },
        500
      );
    } catch {
      setLocationError(
        t("home.locationLoadError")
      );
    } finally {
      setLoadingLocation(false);
    }
  };

const { markHomeReady } = useLoginTransition();
const [mapLoaded, setMapLoaded] = useState(false);
const [friendsLoaded, setFriendsLoaded] = useState(false);

useEffect(() => {
  const everythingReady = coordinates && mapLoaded && friendsLoaded;
  const locationFailed = !loadingLocation && !coordinates; // "Try again" screen

  if (everythingReady || locationFailed) {
    markHomeReady();
  }
}, [coordinates, mapLoaded, friendsLoaded, loadingLocation, markHomeReady]);

  const loadFriendLocations = useCallback(async () => {
    const { friends, error } =
      await getFriendLocations();

    if (error) {
      setLocationError(error.message);
      setFriendsLoaded(true);
      return;
    }

    setFriendLocations(friends);
    setFriendsLoaded(true);
  }, []);

  useEffect(() => {
    loadCurrentLocation();
    loadFriendLocations();
  }, [loadFriendLocations]);

  useEffect(() => {
  let subscription:
    | Location.LocationSubscription
    | null = null;

  const startForegroundTracking = async () => {
    const result =
      await watchCurrentUserLocation(
        (location) => {
          setCoordinates({
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,
          });
        }
      );

    subscription = result.subscription;

    if (result.error) {
      console.log(
        "Foreground location error:",
        result.error.message
      );
    }
  };

  startForegroundTracking();

  return () => {
    subscription?.remove();
  };
}, []);

useEffect(() => {
  let running = false;

const syncBackgroundTracking = async () => {
  if (AppState.currentState !== "active") return;

  const now = Date.now();
  if (
    backgroundSyncInFlight ||
    now - lastBackgroundSyncAt < BACKGROUND_SYNC_COOLDOWN_MS
  ) {
    return;
  }

  backgroundSyncInFlight = true;
  lastBackgroundSyncAt = now;

  try {
    const settings = await getNearSettings();

    if (settings.shareLocation && settings.backgroundLocation) {
      const { started, error } =
        await restartBackgroundLocationTracking();

      if (error) {
        console.log("Background tracking error:", error.message);
        lastBackgroundSyncAt = 0; // allow a retry on the next active event
      }

      console.log("Background tracking started:", started);
    } else {
      await stopBackgroundLocationTracking();
    }
  } finally {
    backgroundSyncInFlight = false;
  }
};

  syncBackgroundTracking();

  const sub = AppState.addEventListener("change", (state) => {
    if (state === "active") {
      syncBackgroundTracking();
    }
  });

  return () => sub.remove();
}, []);

  useFocusEffect(
    useCallback(() => {
      loadFriendLocations();
    }, [loadFriendLocations])
  );

  useEffect(() => {
    const unsubscribe =
      subscribeToFriendLocationUpdates(() => {
        loadFriendLocations();
      });

    return unsubscribe;
  }, [loadFriendLocations]);

  // Keep the selected friend's popup synced with Realtime updates.
  useEffect(() => {
    if (!selectedFriend) {
      return;
    }

    const updatedSelectedFriend =
      friendLocations.find(
        (friend) =>
          friend.user_id === selectedFriend.user_id
      );

    if (updatedSelectedFriend) {
      setSelectedFriend(updatedSelectedFriend);
    } else {
      setSelectedFriend(null);
    }
  }, [friendLocations, selectedFriend?.user_id]);

  const handleOverview = () => {
    if (!coordinates) {
      return;
    }

    setSelectedFriend(null);

    mapRef.current?.animateToRegion(
      {
        ...coordinates,
        ...MAP_OVERVIEW_ZOOM,
      },
      500
    );
  };

  const handleRecenter = () => {
    if (!coordinates) {
      loadCurrentLocation();
      return;
    }

    setSelectedFriend(null);

    mapRef.current?.animateToRegion(
      {
        ...coordinates,
        ...MAP_ZOOM,
      },
      500
    );
  };

  const handleRadiusChange = async (radius: number) => {
  const previousRadius = nearbyRadius;

  // Change the circle immediately
  setNearbyRadius(radius);
  setShowRadiusSelector(false);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    setNearbyRadius(previousRadius);
    return;
  }

  const { error } = await supabase
    .from("notification_settings")
    .update({
      nearby_radius_meters: radius,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", user.id);

  if (error) {
    console.log(
      "UPDATE NEARBY RADIUS ERROR:",
      error.message
    );

    setNearbyRadius(previousRadius);
  }
};

  const handleFriendMarkerPress = (
    friend: FriendLocation
  ) => {
    setSelectedFriend(friend);

    mapRef.current?.animateCamera(
      {
        center: {
          latitude: friend.latitude,
          longitude: friend.longitude,
        },
      },
      {
        duration: 400,
      }
    );
  };

useEffect(() => {
  if (!friendId || friendLocations.length === 0) {
    return;
  }

  const friend = friendLocations.find(
    (item) => item.user_id === friendId
  );

  if (!friend) {
    return;
  }

  const timeout = setTimeout(() => {
    setSelectedFriend(friend);

    mapRef.current?.animateToRegion(
      {
        latitude: friend.latitude,
        longitude: friend.longitude,
        latitudeDelta: 0.03,
        longitudeDelta: 0.03,
      },
      400
    );

    // friendId is only a one-time instruction.
    // Remove it after opening the friend on the map.
    router.setParams({
      friendId: undefined,
    });
  }, 300);

  return () => clearTimeout(timeout);
}, [friendId, friendLocations]);

  useEffect(() => {
    if (tutorialVisible) {
      setSelectedFriend(null);
      setShowRadiusSelector(false);
    }
  }, [tutorialVisible]);

  if (loadingLocation && !coordinates) {
    return (
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: theme.background,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <ActivityIndicator size="large" />

        <Text
          style={{
            color: theme.text,
            marginTop: 14,
            fontFamily: "alanRegular",
          }}
        >
          {t("home.findingLocation")}
        </Text>
      </SafeAreaView>
    );
  }

  if (!coordinates) {
    return (
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: theme.background,
          justifyContent: "center",
          alignItems: "center",
          padding: 24,
        }}
      >
        <Text
          style={{
            color: theme.text,
            textAlign: "center",
            marginBottom: 16,
            fontFamily: "alanRegular",
          }}
        >
          {locationError ||
            t("home.locationUnavailable")}
        </Text>

        <Pressable
          onPress={loadCurrentLocation}
          style={{
            paddingHorizontal: 20,
            paddingVertical: 12,
            borderRadius: 12,
            backgroundColor: theme.text,
          }}
        >
          <Text
            style={{
              color: theme.background,
              fontFamily: "alanRegular",
            }}
          >
            {t("home.tryAgain")}
          </Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const initialRegion: Region = {
    ...coordinates,
    ...MAP_ZOOM,
  };

  const selectedFriendDistance =
    selectedFriend
      ? calculateDistanceMeters(coordinates, {
          latitude: selectedFriend.latitude,
          longitude: selectedFriend.longitude,
        })
      : null;

  return (
    <View style={{ flex: 1 }}>
      <ClusteredMapView
      key={`map-${colorScheme}`}
        mapRef={(ref) => {
          mapRef.current = ref as MapView | null;
        }}
        style={{ flex: 1 }}
        initialRegion={initialRegion}
        userInterfaceStyle={colorScheme}
        onMapLoaded={() => setMapLoaded(true)}
        showsUserLocation
        showsMyLocationButton={false}
        showsCompass={false}
        toolbarEnabled={false}
        clusteringEnabled
        minPoints={2}
        radius={45}
        clusterColor="#2563EB"
        clusterTextColor="#FFFFFF"
        clusterFontFamily="alanRegular"
        spiralEnabled
        spiderLineColor="transparent"
        animationEnabled={false}
        tracksViewChanges={false}
        edgePadding={{
          top: 80,
          right: 80,
          bottom: 120,
          left: 80,
        }}
        renderCluster={(cluster) => {
          const {
            id,
            geometry,
            properties,
            onPress,
          } = cluster;

          const lat = geometry.coordinates[1];
          const lng = geometry.coordinates[0];

          const isNearMe =
            coordinates &&
            Math.abs(
              lat - coordinates.latitude
            ) < 0.0002 &&
            Math.abs(
              lng - coordinates.longitude
            ) < 0.0002;

          const coordinate = {
            latitude: isNearMe
              ? lat + 0.00045
              : lat,
            longitude: lng,
          };

          const pointCount =
            properties.point_count;

          return (
            <Marker
              key={`cluster-${id}`}
              coordinate={coordinate}
              centerOffset={{
                x: 0,
                y: -32,
              }}
              onPress={(event) => {
                event.stopPropagation();
                onPress();
              }}
              tracksViewChanges
              zIndex={1000}
            >
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  backgroundColor: "#2563EB",
                  borderWidth: 3,
                  borderColor: "#FFFFFF",
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                <Text
                  style={{
                    color: "#FFFFFF",
                    fontSize: 16,
                    fontFamily: "alanRegular",
                  }}
                >
                  {pointCount}
                </Text>
              </View>
            </Marker>
          );
        }}
        onPress={() =>
          setSelectedFriend(null)
        }
      >
        {nearbyRadius !== null && (
          <Circle
            key={`nearby-radius-${nearbyRadius}`}
            center={coordinates}
            radius={nearbyRadius}
            fillColor="rgba(66, 153, 225, 0.18)"
            strokeColor="rgba(66, 153, 225, 0.35)"
            strokeWidth={1}
          />
        )}

        {friendLocations.map((friend, index) =>
          friend.location_precision === "approximate" ? (
            <Circle
              key={`approximate-${friend.user_id}`}
              center={{
                latitude: friend.latitude,
                longitude: friend.longitude,
              }}
              radius={getApproximateRadius(friend)}
              fillColor={`${
                FRIEND_MARKER_COLORS[
                  index % FRIEND_MARKER_COLORS.length
                ]
              }25`}
              strokeColor={`${
                FRIEND_MARKER_COLORS[
                  index % FRIEND_MARKER_COLORS.length
                ]
              }80`}
              strokeWidth={2}
            />
          ) : null
        )}

        {friendLocations.map((friend, index) => (
          <Marker
            key={friend.user_id}
            coordinate={{
              latitude: friend.latitude,
              longitude: friend.longitude,
            }}
            anchor={{ x: 0.5, y: 0.5 }}
            onPress={(event) => {
              event.stopPropagation();
              handleFriendMarkerPress(friend);
            }}
            tracksViewChanges
            zIndex={10 + index}
          >
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                borderWidth: 3,

                borderColor:
                  FRIEND_MARKER_COLORS[
                    index % FRIEND_MARKER_COLORS.length
                  ],

                backgroundColor: theme.background,

                justifyContent: "center",
                alignItems: "center",

                shadowColor: "#000000",
                shadowOpacity: 0.25,
                shadowRadius: 4,
                shadowOffset: {
                  width: 0,
                  height: 2,
                },
                elevation: 8,
              }}
            >
              <CachedImage
                source={
                  friend.profile.avatar_url
                    ? { uri: friend.profile.avatar_url }
                    : defaultAvatar
                }
                placeholder={defaultAvatar}
                cachePolicy="memory-disk"
                contentFit="cover"
                placeholderContentFit="cover"
                transition={0}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                }}
              />
            </View>
          </Marker>
        ))}
      </ClusteredMapView>

      {selectedFriend ? (
    <View
        onLayout={(event) => {
            setFriendCardHeight(event.nativeEvent.layout.height);
        }}
        style={{
            maxHeight: height * 0.4,
            position: "absolute",
            left: 16,
            right: 16,
            bottom: 20,
            backgroundColor: theme.background,
            borderRadius: 26,
            padding: 18,
            shadowColor: "#000000",
            shadowOpacity: 0.2,
            shadowRadius: 14,
            shadowOffset: {
              width: 0,
              height: 5,
            },
            elevation: 10,
          }}
        >
          <ScrollView
              showsVerticalScrollIndicator={true}
              bounces={false}
          >
          <Pressable
            onPress={() =>
              setSelectedFriend(null)
            }
            hitSlop={10}
            style={{
              position: "absolute",
              right: 15,
              top: 15,
              zIndex: 2,
            }}
          >
            <Ionicons
              name="close-outline"
              size={27}
              color={theme.text}
            />
          </Pressable>

          <View
            style={{
                flexDirection: isLargeText ? "column" : "row",
                alignItems: "center",
                paddingRight: isLargeText ? 0 : 35,
                paddingTop: isLargeText ? 30 : 0,
                gap: isLargeText ? 12 : 0,
            }}
          >
            <CachedImage
              source={
                selectedFriend.profile.avatar_url
                  ? { uri: selectedFriend.profile.avatar_url }
                  : defaultAvatar
              }
              placeholder={defaultAvatar}
              cachePolicy="memory-disk"
              contentFit="cover"
              transition={0}
              style={{
                width: 62,
                height: 62,
                borderRadius: 31,
                marginRight: isLargeText ? 0 : 14,
              }}
            />

            <View
                style={
                    isLargeText
                        ? { width: "100%" }
                        : { flex: 1, minWidth: 0 }
                }
            >
              <Text
                style={{
                  color: theme.text,
                  fontSize: 22,
                  fontFamily: "alanRegular",
                  textAlign: isLargeText ? "center" : "left",
                }}
              >
                {
                  selectedFriend.profile
                    .first_name
                }
              </Text>

              <Text
                style={{
                  color: theme.text,
                  marginTop: 3,
                  opacity: 0.65,
                  fontFamily: "alanRegular",
                  textAlign: isLargeText ? "center" : "left",
                }}
              >
                ID:{" "}
                {selectedFriend.profile
                  .username ?? t("friends.noId")}
              </Text>

              {selectedFriendDistance !==
              null ? (
                <Text
                  style={{
                    color: theme.text,
                    marginTop: 8,
                    fontSize: 17,
                    fontFamily: "alanRegular",
                    textAlign: isLargeText ? "center" : "left",
                  }}
                >
                  {t("home.distanceAway", {
                    distance:
                      selectedFriend.location_precision === "approximate"
                        ? formatApproximateDistance(
                            selectedFriendDistance,
                            getApproximateRadius(selectedFriend)
                          )
                        : formatDistance(selectedFriendDistance),
                  })}
                </Text>
              ) : null}
              {selectedFriend.location_precision === "approximate" && (
                <Text
                  style={{
                    color: theme.text,
                    marginTop: 4,
                    opacity: 0.65,
                    fontSize: 14,
                    fontFamily: "alanRegular",
                    textAlign: isLargeText ? "center" : "left",
                  }}
                >
                  {t("settings.approximateLocation")}
                </Text>
              )}
            </View>
          </View>

          <Text
            style={{
              color: theme.text,
              marginTop: 16,
              opacity: 0.7,
              fontFamily: "alanRegular",
            }}
          >
            {t("home.lastUpdate", {
              date: new Date(
                selectedFriend.updated_at
              ).toLocaleString(
                i18n.resolvedLanguage ?? "en",
                {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                }
              ),
            })}
          </Text>

          <Pressable
            onPress={() =>
              router.push({
                pathname: "/user/[id]",
                params: {
                  id:
                    selectedFriend.profile.id,
                },
              })
            }
            style={({ pressed }) => ({
              marginTop: 16,
              paddingVertical: 13,
              paddingHorizontal: 12,
              borderRadius: 14,
              alignItems: "center",
              backgroundColor: theme.text,
              opacity: pressed ? 0.75 : 1,
            })}
          >
            <Text
              style={{
                color: theme.background,
                fontFamily: "alanRegular",
                textAlign: "center",
              }}
            >
              {t("home.viewProfile")}
            </Text>
          </Pressable>
          </ScrollView>
        </View>
      ) : null}

      {showRadiusSelector ? (
    <View
        style={{
            position: "absolute",
            right: 82,
            bottom: selectedFriend ? friendCardHeight + 32 : 24,
            width: Math.min(
                isLargeText ? 320 : 248,
                width - 98
            ),
            maxHeight: height * 0.35,
            backgroundColor: theme.background,
            borderRadius: 18,
            padding: 14,
            shadowColor: "#000",
            shadowOpacity: 0.18,
            shadowRadius: 10,
            shadowOffset: {
              width: 0,
              height: 4,
            },
            elevation: 8,
          }}
        >
          <ScrollView showsVerticalScrollIndicator={true}>
          <Text
            style={{
              color: theme.text,
              fontFamily: "alanRegular",
              fontSize: 16,
              marginBottom: 10,
            }}
          >
            {t("home.nearRange")}
          </Text>

          <View
              style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  gap: 8,
                  width: "100%",
              }}
          >
            {NEARBY_RADIUS_OPTIONS.map((option) => {
              const selected =
                nearbyRadius === option.value;

              return (
                <Pressable
                  key={option.value}
                  onPress={() =>
                    handleRadiusChange(option.value)
                  }
                  style={({ pressed }) => ({
                    paddingHorizontal: 11,
                    paddingVertical: 9,
                    borderRadius: 12,
                    backgroundColor: selected
                      ? "#2563EB"
                      : theme.background,
                    borderWidth: selected ? 0 : 1,
                    borderColor: "rgba(128,128,128,0.25)",
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  <Text
                    style={{
                      color: selected
                        ? "#FFFFFF"
                        : theme.text,
                      fontFamily: "alanRegular",
                      fontSize: 13,
                    }}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          </ScrollView>
        </View>
      ) : null}

      <View
        style={{
          position: "absolute",
          right: 18,
          bottom: selectedFriend ? friendCardHeight + 32 : 24,
          gap: 12,
        }}
      >
      <Pressable
        ref={homeTargets.radius}
        collapsable={false}
        onLayout={notifyHomeLayout}
        onPress={() =>
          setShowRadiusSelector((current) => !current)
        }
        style={({ pressed }) => ({
          width: 52,
          height: 52,
          borderRadius: 16,
          backgroundColor: theme.background,
          justifyContent: "center",
          alignItems: "center",
          opacity: pressed ? 0.75 : 1,
          shadowColor: "#000",
          shadowOpacity: 0.18,
          shadowRadius: 8,
          shadowOffset: {
            width: 0,
            height: 3,
          },
          elevation: 5,
        })}
      >
        <Ionicons
          name="radio-outline"
          size={27}
          color="#2563EB"
        />
      </Pressable>
      <View
        ref={homeTargets.mapControls}
        collapsable={false}
        onLayout={notifyHomeLayout}
        style={{ gap: 12 }}
      >
        <Pressable
          onPress={handleOverview}
          style={({ pressed }) => ({
            width: 52,
            height: 52,
            borderRadius: 16,
            backgroundColor:
              theme.background,
            justifyContent: "center",
            alignItems: "center",
            opacity: pressed ? 0.75 : 1,
            shadowColor: "#000",
            shadowOpacity: 0.18,
            shadowRadius: 8,
            shadowOffset: {
              width: 0,
              height: 3,
            },
            elevation: 5,
          })}
        >
          <Ionicons
            name="map-outline"
            size={26}
            color="#2563EB"
          />
        </Pressable>

        <Pressable
          onPress={handleRecenter}
          style={({ pressed }) => ({
            width: 52,
            height: 52,
            borderRadius: 16,
            backgroundColor:
              theme.background,
            justifyContent: "center",
            alignItems: "center",
            opacity: pressed ? 0.75 : 1,
            shadowColor: "#000",
            shadowOpacity: 0.18,
            shadowRadius: 8,
            shadowOffset: {
              width: 0,
              height: 3,
            },
            elevation: 5,
          })}
        >
          <Ionicons
            name="locate-outline"
            size={28}
            color="#2563EB"
          />
        </Pressable>
        </View>
      </View>

      {locationError ? (
        <View
          style={{
            position: "absolute",
            top: 60,
            left: 20,
            right: 20,
            padding: 12,
            borderRadius: 12,
            backgroundColor:
              "rgba(0, 0, 0, 0.75)",
          }}
        >
          <Text
            style={{
              color: "#FFFFFF",
              textAlign: "center",
              fontFamily: "alanRegular",
            }}
          >
            {locationError}
          </Text>
        </View>
      ) : null}
    </View>
  );
}