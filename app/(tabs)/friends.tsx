import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";

import {
  Image,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  TouchableWithoutFeedback,
  Keyboard,
  useWindowDimensions,
} from "react-native";

import { SafeAreaView } from "react-native-safe-area-context";

import { router, useFocusEffect } from "expo-router";

import { styles } from "../../styles/friendsStyles";

import {
  searchUsers,
  sendFriendRequest,
  getIncomingFriendRequests,
  acceptFriendRequest,
  declineFriendRequest,
  getFriends,
  getRelationshipStatuses,
  type RelationshipStatus,
} from "../../utils/friends";

import { countryCodeToFlag } from "../../utils/countries";

import { useAppTheme } from "../../contexts/themeContext";

import { supabase } from "../../lib/supabase";
import Skeleton from "../../components/Skeleton";

import {
  getCachedData,
  setCachedData,
  getMemoryCachedData,
  setMemoryCachedData,
} from "../../utils/cache";

import { useTranslation } from "react-i18next";

type UserProfile = {
  id: string;
  first_name: string;
  username: string | null;
  avatar_url: string | null;
  country_code: string | null;
};

type IncomingRequest = {
  id: string;
  created_at: string;
  sender: UserProfile;
};

type FriendItem = {
  friendshipId: string;
  profile: UserProfile;
};

type CachedFriendsData = {
  incomingRequests: IncomingRequest[];
  friends: FriendItem[];
  relationshipStatuses: Record<
    string,
    RelationshipStatus
  >;
};

async function getFriendsCacheKey() {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const userId = session?.user.id;

  return userId
    ? `near:friends:${userId}`
    : null;
}

export default function FriendsScreen() {

  const { theme, colorScheme } =
  useAppTheme();

  const { t } = useTranslation();

  const { fontScale } = useWindowDimensions();

  const isLargeText = fontScale >= 1.3;

  const memoryFriends =
  getMemoryCachedData<
    CachedFriendsData
  >("near:friends-memory");

  const defaultAvatar =
  colorScheme === "dark"
    ? require("../../assets/images/Sample_User_Icon-dark.png")
    : require("../../assets/images/Sample_User_Icon.png");

  const [search, setSearch] = useState("");
  const [users, setUsers] = useState<UserProfile[]>([]);

  const [
  incomingRequests,
  setIncomingRequests,
] = useState<IncomingRequest[]>(
  () =>
    memoryFriends?.incomingRequests ??
    []
);

  const [friends, setFriends] =
  useState<FriendItem[]>(
    () =>
      memoryFriends?.friends ?? []
  );

  const [searching, setSearching] = useState(false);
  const [
  loadingFriends,
  setLoadingFriends,
] = useState(
  () => !memoryFriends
);
  const [errorMessage, setErrorMessage] = useState("");

  const [sendingRequestId, setSendingRequestId] =
    useState<string | null>(null);

  const [processingRequestId, setProcessingRequestId] =
    useState<string | null>(null);

  const [requestedUserIds, setRequestedUserIds] = useState<string[]>(
    []
  );

  const [
  relationshipStatuses,
  setRelationshipStatuses,
] = useState<
  Record<string, RelationshipStatus>
>(
  () =>
    memoryFriends
      ?.relationshipStatuses ?? {}
);

useEffect(() => {
  if (loadingFriends) return;

  setMemoryCachedData(
    "near:friends-memory",
    {
      incomingRequests,
      friends,
      relationshipStatuses,
    } satisfies CachedFriendsData
  );
}, [
  incomingRequests,
  friends,
  relationshipStatuses,
  loadingFriends,
]);

const loadFriendsData =
  useCallback(async () => {
    try {
      setErrorMessage("");

      const [
        {
          requests,
          error: requestsError,
        },
        {
          friends: loadedFriends,
          error: friendsError,
        },
        {
          statuses,
          error: statusesError,
        },
      ] = await Promise.all([
        getIncomingFriendRequests(),
        getFriends(),
        getRelationshipStatuses(),
      ]);

      if (
        requestsError ||
        friendsError ||
        statusesError
      ) {
        const error =
          requestsError ||
          friendsError ||
          statusesError;

        if (error) {
          setErrorMessage(
            error.message
          );
        }

        setLoadingFriends(false);
        return;
      }

      const freshRequests =
        requests as unknown as IncomingRequest[];

      const freshFriends =
        loadedFriends as unknown as FriendItem[];

      setIncomingRequests(
        freshRequests
      );

      setFriends(
        freshFriends
      );

      setRelationshipStatuses(
        statuses
      );

      setLoadingFriends(false);

      const cacheKey =
        await getFriendsCacheKey();

      if (cacheKey) {
        await setCachedData(
          cacheKey,
          {
            incomingRequests:
              freshRequests,
            friends:
              freshFriends,
            relationshipStatuses:
              statuses,
          } satisfies CachedFriendsData
        );
      }
    } catch {
      setErrorMessage(
        "Could not load your friends."
      );

      setLoadingFriends(false);
    }
  }, [t]);

useFocusEffect(
  useCallback(() => {
    let isActive = true;

    const start = async () => {
      const cacheKey =
        await getFriendsCacheKey();

      if (!isActive) {
        return;
      }

      /*
       * SHOW CACHE FIRST
       */
      if (cacheKey) {
        const cached =
          await getCachedData<
            CachedFriendsData
          >(cacheKey);

        if (!isActive) {
          return;
        }

        if (cached) {
          setIncomingRequests(
            cached.incomingRequests
          );

          setFriends(
            cached.friends
          );

          setRelationshipStatuses(
            cached.relationshipStatuses
          );

          setLoadingFriends(false);
        } else {
          setLoadingFriends(true);
        }
      }

      /*
       * SILENTLY REFRESH
       */
      await loadFriendsData();
    };

    start();

    return () => {
      isActive = false;
    };
  }, [loadFriendsData])
);

useEffect(() => {
  const channel = supabase
    .channel(
      `friends-screen-realtime-${Date.now()}`
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "friendships",
      },
      () => {
        loadFriendsData();
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}, [loadFriendsData]);

  useEffect(() => {
    const query = search.trim();

    if (!query) {
      setUsers([]);
      setSearching(false);
      return;
    }

    const timeout = setTimeout(async () => {
      try {
        setSearching(true);
        setErrorMessage("");

        const { users: results, error } =
          await searchUsers(query);

        if (error) {
          setErrorMessage(error.message);
          setUsers([]);
          return;
        }

        setUsers(results as UserProfile[]);
      } catch {
        setErrorMessage("Could not search users.");
        setUsers([]);
      } finally {
        setSearching(false);
      }
    }, 350);

    return () => clearTimeout(timeout);
  }, [search]);

  const handleAddFriend = async (userId: string) => {
    try {
      setSendingRequestId(userId);
      setErrorMessage("");

      const { error } = await sendFriendRequest(userId);

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      setRequestedUserIds((currentIds) => [
        ...currentIds,
        userId,
      ]);

      setRelationshipStatuses((currentStatuses) => ({
        ...currentStatuses,
        [userId]: "outgoing_pending",
      }));
    } catch {
      setErrorMessage("Could not send the friend request.");
    } finally {
      setSendingRequestId(null);
    }
  };

  const handleAcceptRequest = async (
    friendshipId: string
  ) => {
    try {
      setProcessingRequestId(friendshipId);
      setErrorMessage("");

      const { error } = await acceptFriendRequest(friendshipId);

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      setIncomingRequests((currentRequests) =>
        currentRequests.filter(
          (request) => request.id !== friendshipId
        )
      );

      await loadFriendsData();
    } catch {
      setErrorMessage("Could not accept the friend request.");
    } finally {
      setProcessingRequestId(null);
    }
  };

  const handleDeclineRequest = async (
    friendshipId: string
  ) => {
    try {
      setProcessingRequestId(friendshipId);
      setErrorMessage("");

      const { error } = await declineFriendRequest(friendshipId);

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      setIncomingRequests((currentRequests) =>
        currentRequests.filter(
          (request) => request.id !== friendshipId
        )
      );
    } catch {
      setErrorMessage("Could not decline the friend request.");
    } finally {
      setProcessingRequestId(null);
    }
  };

  const renderProfileCard = (
    profile: UserProfile,
    rightElement: ReactNode
  ) => (
    <View
        style={[
            styles.friendCard,
            {
                backgroundColor:
                    colorScheme === "dark" ? "#22212D" : "#FFFCF3",
            },
            isLargeText && {
                flexDirection: "column",
                alignItems: "center",
                gap: 12,
            },
        ]}
    >
      <Image
        source={
          profile.avatar_url
            ? { uri: profile.avatar_url }
            : defaultAvatar
        }
        style={styles.avatar}
      />

      <Pressable
        style={[
            styles.friendInfo,
            isLargeText && {
                flex: 0,
                width: "100%",
                alignItems: "center",
                 marginLeft: 0,
            },
        ]}
        onPress={() =>
          router.push({
            pathname: "/user/[id]",
            params: { id: profile.id },
          })
        }
      >
        <View
            style={[
                styles.nameRow,
                {
                    flexWrap: "wrap",
                },
                isLargeText && {
                    justifyContent: "center",
                },
            ]}
        >
          <Text
              style={[
                  styles.name,
                  {
                      color: theme.text,
                      flexShrink: 1,
                      textAlign: isLargeText ? "center" : "left",
                  },
              ]}
          >
              {profile.first_name}
          </Text>

          <Text style={styles.flag}>
            {countryCodeToFlag(profile.country_code)}
          </Text>
        </View>

        <Text
            style={[
                styles.username,
                {
                    color:
                        colorScheme === "dark" ? "#A9A7B2" : "#333333",
                    textAlign: isLargeText ? "center" : "left",
                    maxWidth: "100%",
                },
            ]}
        >
            ID: {profile.username ?? t("friends.noId")}
        </Text>
      </Pressable>

      {rightElement}
    </View>
  );

  const FriendSkeleton = () => (
  <View
    style={[
      styles.friendCard,
      {
        backgroundColor:
          colorScheme === "dark"
            ? "#22212D"
            : "#FFFCF3",
      },
    ]}
  >
    <Skeleton
      style={styles.avatar}
    />

    <View style={styles.friendInfo}>
      <View style={styles.nameRow}>
        <Skeleton
          width={120}
          height={18}
          borderRadius={5}
        />
      </View>

      <Skeleton
        width={90}
        height={14}
        borderRadius={5}
        style={{
          marginTop: 6,
        }}
      />
    </View>

    <Skeleton
      width={58}
      height={36}
      borderRadius={18}
    />
  </View>
);

  return (
    <SafeAreaView
      style={[
        styles.screen,
        { backgroundColor: theme.background },
      ]}
      edges={["top", "left", "right"]}
    >
      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <ScrollView
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            automaticallyAdjustKeyboardInsets={true}
        >
          <Text
            style={[
              styles.title,
              {
                color: theme.text,
              },
            ]}
          >
            {t("friends.title")}
          </Text>

          <View style={styles.searchRow}>
            <View style={styles.searchContainer}>
              <Ionicons
                name="search-outline"
                size={27}
                color="#888888"
                style={styles.searchIcon}
              />

              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder={t("friends.searchPlaceholder")}
                placeholderTextColor="#999999"
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.searchInput}
              />
            </View>

            <Pressable
              style={({ pressed }) => [
                styles.qrButton,
                pressed && styles.pressed,
              ]}
              onPress={() => router.push("/qr")}
            >
              <Ionicons
                name="qr-code-outline"
                size={39}
                color={theme.text}
              />
            </Pressable>
          </View>

          {errorMessage ? (
            <Text
              style={[
                styles.emptyText,
                { color: "#E53935" },
              ]}
            >
              {errorMessage}
            </Text>
          ) : null}

          {search.trim() ? (
            <View style={{ marginTop: 18 }}>
              <Text
                style={{
                  color: theme.text,
                  fontSize: 20,
                  fontFamily: "alanRegular",
                  marginBottom: 12,
                }}
              >
                {t("friends.searchResults")}
              </Text>

              {searching ? (
                <Text
                  style={[
                    styles.emptyText,
                    { color: theme.text },
                  ]}
                >
                  {t("friends.searching")}
                </Text>
              ) : users.length === 0 ? (
                <Text
                  style={[
                    styles.emptyText,
                    { color: theme.text },
                  ]}
                >
                  {t("friends.noUsers")}
                </Text>
              ) : (
                users.map((item) => {
                  const requestSent =
                    requestedUserIds.includes(item.id);

                  const requestLoading =
                    sendingRequestId === item.id;

                  const relationshipStatus =
                    relationshipStatuses[item.id];

                  const rightElement =
                    relationshipStatus === "friend" ? (
                      <Pressable
                        style={({ pressed }) => [
                          styles.viewButton,
                          {
                            borderColor:
                              colorScheme === "dark"
                                ? "#8B8998"
                                : "#333333",
                          },
                          pressed && styles.pressed,
                        ]}
                        onPress={() =>
                          router.push({
                            pathname: "/user/[id]",
                            params: { id: item.id },
                          })
                        }
                      >
                        <Text 
                        style={[
                          styles.viewButtonText,
                          {
                            color: theme.text,
                            borderColor:
                              colorScheme === "dark"
                                ? "#8B8998"
                                : "#111111",
                          },
                        ]}
                        >
                          {t("friends.view")}
                        </Text>
                      </Pressable>
                    ) : relationshipStatus ===
                      "outgoing_pending" ? (
                      <View
                        style={[
                          styles.addButton,
                          { opacity: 0.55 },
                        ]}
                      >
                        <Ionicons
                          name="time-outline"
                          size={25}
                          color="#333333"
                        />
                      </View>
                    ) : relationshipStatus ===
                      "incoming_pending" ? (
                      <View
                        style={[
                          styles.addButton,
                          { opacity: 0.55 },
                        ]}
                      >
                        <Ionicons
                          name="mail-unread-outline"
                          size={24}
                          color="#333333"
                        />
                      </View>
                    ) : (
                      <Pressable
                        style={({ pressed }) => [
                          styles.addButton,
                          pressed &&
                            !requestSent &&
                            styles.pressed,
                          (requestSent ||
                            requestLoading) && {
                            opacity: 0.55,
                          },
                        ]}
                        disabled={
                          requestSent || requestLoading
                        }
                        onPress={() =>
                          handleAddFriend(item.id)
                        }
                      >
                        {requestLoading ? (
                          <Text
                            style={styles.viewButtonText}
                          >
                            ...
                          </Text>
                        ) : (
                          <Ionicons
                            name="add-outline"
                            size={28}
                            color="#333333"
                          />
                        )}
                      </Pressable>
                    );

                  return (
                    <View key={item.id}>
                      {renderProfileCard(
                        item,
                        rightElement
                      )}
                    </View>
                  );
                })
              )}
            </View>
          ) : (
            <>
              {incomingRequests.length > 0 ? (
                <View style={{ marginTop: 18 }}>
                  <Text
                    style={{
                      color: theme.text,
                      fontSize: 20,
                      fontFamily: "alanRegular",
                      marginBottom: 12,
                    }}
                  >
                    {t("friends.requests")}
                  </Text>

                  {incomingRequests.map((request) => {
                    const processing =
                      processingRequestId === request.id;

                    return (
                      <View key={request.id}>
                        {renderProfileCard(
                          request.sender,
                          <View
                            style={{
                              flexDirection: "row",
                              gap: 8,
                            }}
                          >
                            <Pressable
                              disabled={processing}
                              onPress={() =>
                                handleAcceptRequest(
                                  request.id
                                )
                              }
                              style={({ pressed }) => [
                                {
                                  width: 42,
                                  height: 42,
                                  borderRadius: 21,
                                  alignItems: "center",
                                  justifyContent: "center",
                                  backgroundColor: "#B8E6C1",
                                  opacity: processing
                                    ? 0.5
                                    : 1,
                                },
                                pressed &&
                                  styles.pressed,
                              ]}
                            >
                              <Ionicons
                                name="checkmark-outline"
                                size={25}
                                color="#224A2B"
                              />
                            </Pressable>

                            <Pressable
                              disabled={processing}
                              onPress={() =>
                                handleDeclineRequest(
                                  request.id
                                )
                              }
                              style={({ pressed }) => [
                                {
                                  width: 42,
                                  height: 42,
                                  borderRadius: 21,
                                  alignItems: "center",
                                  justifyContent: "center",
                                  backgroundColor: "#F1B8B8",
                                  opacity: processing
                                    ? 0.5
                                    : 1,
                                },
                                pressed &&
                                  styles.pressed,
                              ]}
                            >
                              <Ionicons
                                name="close-outline"
                                size={27}
                                color="#5A2020"
                              />
                            </Pressable>
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>
              ) : null}

              <View style={{ marginTop: 22 }}>
                <Text
                  style={{
                    color: theme.text,
                    fontSize: 20,
                    fontFamily: "alanRegular",
                    marginBottom: 12,
                  }}
                >
                  {t("friends.title")}
                </Text>

                {loadingFriends ? (
                  <View style={{ gap: 10 }}>
                    <FriendSkeleton />
                    <FriendSkeleton />
                    <FriendSkeleton />
                    <FriendSkeleton />
                  </View>
                ) : friends.length === 0 ? (
                  <Text
                    style={[
                      styles.emptyText,
                      { color: theme.text },
                    ]}
                  >
                    {t("friends.noFriends")}
                  </Text>
                ) : (
                  friends.map((friend) => (
                    <View key={friend.friendshipId}>
                      {renderProfileCard(
                        friend.profile,
                        <Pressable
                          style={({ pressed }) => [
                            styles.viewButton,
                            {
                              borderColor:
                                colorScheme === "dark" ? "#8B8998" : "#333333",
                            },
                            pressed && styles.pressed,
                          ]}
                          onPress={() =>
                            router.push({
                              pathname: "/user/[id]",
                              params: {
                                id: friend.profile.id,
                              },
                            })
                          }
                        >
                          <Text
                            style={[
                              styles.viewButtonText,
                              {
                                color: theme.text,
                                borderColor:
                                  colorScheme === "dark" ? "#8B8998" : "#111111",
                              },
                            ]}
                          >
                            {t("friends.view")}
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  ))
                )}
              </View>
            </>
          )}
        </ScrollView>
      </TouchableWithoutFeedback>
    </SafeAreaView>
  );
}