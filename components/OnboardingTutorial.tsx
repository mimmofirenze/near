import { useEffect, useState } from "react";
import {
  BackHandler,
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  useWindowDimensions,
} from "react-native";

import { useTranslation } from "react-i18next";
import { useAppTheme } from "../contexts/themeContext";

import { router } from "expo-router";

const slides = [
  {
    route: "/(tabs)/home",
    title: "onboarding.nearbyTitle",
    description: "onboarding.nearbyDescription",
  },
  {
    route: "/(tabs)/profile",
    title: "onboarding.profileTitle",
    description: "onboarding.profileDescription",
  },
  {
    route: "/(tabs)/chats",
    title: "onboarding.chatTitle",
    description: "onboarding.chatDescription",
  },
  {
    route: "/(tabs)/friends",
    title: "onboarding.friendsTitle",
    description: "onboarding.friendsDescription",
  },
  {
    route: "/(tabs)/settings",
    title: "onboarding.settingsTitle",
    description: "onboarding.settingsDescription",
  },
] as const;

type Props = {
  onFinish: () => void;
  tabBarHeight: number;
};

export default function OnboardingTutorial({
  onFinish,
  tabBarHeight,
}: Props) {
  const { theme, colorScheme } = useAppTheme();

const cardBackground =
  colorScheme === "dark"
    ? "#202B3A"
    : "#FFF4D6";
  const { t } = useTranslation();
  const { height } = useWindowDimensions();

  const [page, setPage] = useState(0);

  const slide = slides[page];
  const isLastPage = page === slides.length - 1;

  const goToPage = useCallback((index: number) => {
  if (index < 0 || index >= slides.length) return;

  setPage(index);
  router.navigate(slides[index].route);
}, []);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (page > 0) {
          goToPage(page - 1)
        } else {
          onFinish();
        }

        return true;
      }
    );

    return () => subscription.remove();
  }, [page, onFinish, goToPage]);

  return (
    <View
      style={styles.overlay}
      accessibilityViewIsModal
    >
      {/* Prevent interaction with the app underneath */}
      <Pressable
        style={StyleSheet.absoluteFillObject}
        onPress={() => {}}
        accessible={false}
      />

      {/* Darken the main screen */}
      <View
        pointerEvents="none"
        style={[
          styles.screenDim,
          { bottom: tabBarHeight },
        ]}
      />

      {/* Darken every navbar button except the highlighted one */}
      <View
        pointerEvents="none"
        style={[
          styles.navbarOverlay,
          { height: tabBarHeight },
        ]}
      >
        {slides.map((_, index) => (
          <View
            key={index}
            style={[
              styles.tabSlot,
              index === page
                ? styles.highlightedTab
                : styles.dimmedTab,
            ]}
          />
        ))}
      </View>

      {/* Small pointer towards the highlighted tab */}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          bottom: tabBarHeight + 8,
          left: `${(page + 0.5) * 20}%`,
          width: 16,
          height: 16,
          backgroundColor: cardBackground,
          transform: [
            { translateX: -8 },
            { rotate: "45deg" },
          ],
        }}
      />

      {/* Tutorial card */}
      <View
        style={[
          styles.card,
          {
            backgroundColor: cardBackground,
            bottom: tabBarHeight + 16,
          },
        ]}
      >
        <ScrollView
          style={{
            flexGrow: 0,
            maxHeight: Math.max(
              100,
              height - tabBarHeight - 72
            ),
          }}
          contentContainerStyle={styles.cardContent}
          showsVerticalScrollIndicator={false}
        >
          <Text
            style={[
              styles.progress,
              { color: theme.text },
            ]}
          >
            {t("onboarding.progress", {
              current: page + 1,
              total: slides.length,
            })}
          </Text>

          <Text
            accessibilityRole="header"
            style={[
              styles.title,
              { color: theme.text },
            ]}
          >
            {t(slide.title)}
          </Text>

          <Text
            style={[
              styles.description,
              { color: theme.text },
            ]}
          >
            {t(slide.description)}
          </Text>

          <View style={styles.buttons}>
            <Pressable
              accessibilityRole="button"
              onPress={onFinish}
              style={styles.skipButton}
            >
              <Text
                style={{
                  color: theme.text,
                  fontFamily: "alanRegular",
                  fontSize: 14,
                }}
              >
                {t("onboarding.skip")}
              </Text>
            </Pressable>

            {page > 0 && (
              <Pressable
                accessibilityRole="button"
                onPress={() => goToPage(page - 1)}
                style={styles.backButton}
              >
                <Text
                  style={{
                    color: theme.text,
                    fontFamily: "alanRegular",
                    fontSize: 14,
                  }}
                >
                  {t("onboarding.back")}
                </Text>
              </Pressable>
            )}

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                if (isLastPage) {
                  onFinish();
                } else {
                  goToPage(page + 1);
                }
              }}
              style={styles.nextButton}
            >
              <Text style={styles.nextText}>
                {isLastPage
                  ? t("onboarding.finish")
                  : t("onboarding.next")}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 1000,
    elevation: 100,
  },

  screenDim: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: "rgba(0,0,0,0.68)",
  },

  navbarOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
  },

  tabSlot: {
    flex: 1,
  },

  dimmedTab: {
    backgroundColor: "rgba(0,0,0,0.68)",
  },

  highlightedTab: {
    backgroundColor: "transparent",
    borderTopWidth: 3,
    borderTopColor: "#F4C55A",
  },

  card: {
    position: "absolute",
    left: 16,
    right: 16,
    borderRadius: 18,

    shadowColor: "#000000",
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: {
        width: 0,
        height: 4,
    },
    elevation: 10,
    },

  cardContent: {
    padding: 20,
    gap: 12,
  },

  progress: {
    fontSize: 12,
    fontFamily: "alanRegular",
    opacity: 0.6,
  },

  title: {
    fontSize: 22,
    fontFamily: "alanSemiBold",
  },

  description: {
    fontSize: 16,
    fontFamily: "alanRegular",
  },

  buttons: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 6,
  },

  skipButton: {
    padding: 12,
    marginRight: "auto",
  },

  backButton: {
    padding: 12,
  },

  nextButton: {
    backgroundColor: "#2563EB",
    borderRadius: 10,
    minHeight: 44,
    paddingHorizontal: 20,
    paddingVertical: 10,
    justifyContent: "center",
  },

  nextText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontFamily: "alanSemiBold",
    textAlign: "center",
  },
});