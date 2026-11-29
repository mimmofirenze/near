import { Stack, router } from "expo-router";
import * as Notifications from "expo-notifications";
import { useEffect } from "react";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";

import "../tasks/backgroundLocation";

import {
  ThemeProvider,
  useAppTheme,
} from "../contexts/themeContext";

import { LoginTransitionProvider } from "../contexts/loginTransitionContext";

import * as SplashScreen from "expo-splash-screen";
import * as Sentry from '@sentry/react-native';

import "../i18n";

import i18n from "../i18n";
import AsyncStorage from "@react-native-async-storage/async-storage";

Sentry.init({
  dsn: 'https://f2b87cd486407804fe748f2f90454a4a@o4512278923182080.ingest.de.sentry.io/4512278930587728',

  // Adds more context data to events (IP address, cookies, user, etc.)
  // For more information, visit: https://docs.sentry.io/platforms/react-native/data-management/data-collected/
  sendDefaultPii: true,

  // Enable Logs
  enableLogs: false,

  // uncomment the line below to enable Spotlight (https://spotlightjs.com)
  // spotlight: __DEV__,
});

SplashScreen.preventAutoHideAsync();


function RootNavigator() {
  const { theme, colorScheme } =
    useAppTheme();

useEffect(() => {
  const handleNotificationResponse = (
    response: Notifications.NotificationResponse
  ) => {
    const data =
      response.notification.request.content.data;

    if (
      data?.type === "chat_message" &&
      typeof data.conversationId === "string"
    ) {
      router.push(
        `/chat/${data.conversationId}`
      );

      return;
    }

    if (
      data?.type === "nearby_friend" &&
      typeof data.friendId === "string"
    ) {
      router.push({
        pathname: "/(tabs)/home",
        params: {
          friendId: data.friendId,
        },
      });

      return;
    }

    if (
      (data?.type === "friend_request" ||
        data?.type === "friend_request_accepted") &&
      typeof data.userId === "string"
    ) {
      router.push({
        pathname: "/user/[id]",
        params: {
          id: data.userId,
        },
      });
    }
  };

  // Notification tapped while app is running/backgrounded
  const subscription =
    Notifications.addNotificationResponseReceivedListener(
      handleNotificationResponse
    );

  // App launched by tapping a notification
  Notifications.getLastNotificationResponseAsync().then(
    (response) => {
      if (response) {
        handleNotificationResponse(response);
      }
    }
  );

  return () => {
    subscription.remove();
  };
}, []);

  return (
    <>
      <StatusBar
        style={
          colorScheme === "dark"
            ? "light"
            : "dark"
        }
      />

      <Stack
        screenOptions={{
          headerShown: false,
          animation: "fade",
          contentStyle: {
            backgroundColor: theme.background,
          },
        }}
      >
        <Stack.Screen
          name="chat/[id]"
          options={{
            animation: "slide_from_right",
          }}
        />

        <Stack.Screen
            name="register"
            options={{ animation: "slide_from_right" }}
        />

        <Stack.Screen
            name="reset-password"
            options={{
                gestureEnabled: false,
            }}
        />

      </Stack>
    </>
  );
}

export default Sentry.wrap(function RootLayout() {
  const [fontsLoaded] = useFonts({
    alanRegular: require("../assets/fonts/AlanSans-Regular.ttf"),
    alanSemiBold: require("../assets/fonts/AlanSans-SemiBold.ttf"),
  });

useEffect(() => {
  const restoreLanguage = async () => {
    try {
      const savedLanguage =
        await AsyncStorage.getItem("near_language");

      if (
        savedLanguage &&
        ["en", "it", "es", "fr"].includes(savedLanguage)
      ) {
        await i18n.changeLanguage(savedLanguage);
      }
    } catch (error) {
      console.error("Language restore failed:", error);
    }
  };

  void restoreLanguage();
}, []);

  useEffect(() => {
  if (fontsLoaded) SplashScreen.hideAsync();
}, [fontsLoaded]);

  if (!fontsLoaded) {
    return null;
  }

  return (
    <ThemeProvider>
      <LoginTransitionProvider>
        <RootNavigator />
      </LoginTransitionProvider>
    </ThemeProvider>
  );
});
