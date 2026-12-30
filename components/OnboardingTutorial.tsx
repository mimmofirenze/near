import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";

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

import { router, useSegments } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const slides = [
  {
    route: "/(tabs)/home",
    tabIndex: 0,
    target: "tab",
    title: "onboarding.nearbyTitle",
    description: "onboarding.nearbyDescription",
  },
  {
    route: "/(tabs)/home",
    tabIndex: 0,
    target: "radius",
    title: "onboarding.radiusTitle",
    description: "onboarding.radiusDescription",
  },
  {
    route: "/(tabs)/home",
    tabIndex: 0,
    target: "mapControls",
    title: "onboarding.mapControlsTitle",
    description: "onboarding.mapControlsDescription",
  },
  {
    route: "/(tabs)/profile",
    tabIndex: 1,
    target: "tab",
    title: "onboarding.profileTitle",
    description: "onboarding.profileDescription",
  },
  {
    route: "/(tabs)/chats",
    tabIndex: 2,
    target: "tab",
    title: "onboarding.chatTitle",
    description: "onboarding.chatDescription",
  },
  {
    route: "/(tabs)/friends",
    tabIndex: 3,
    target: "tab",
    title: "onboarding.friendsTitle",
    description: "onboarding.friendsDescription",
  },
  {
    route: "/(tabs)/settings",
    tabIndex: 4,
    target: "tab",
    title: "onboarding.settingsTitle",
    description: "onboarding.settingsDescription",
  },
] as const;

export type TutorialHomeTargets = {
  radius: RefObject<View | null>;
  mapControls: RefObject<View | null>;
};

type TutorialTarget = keyof TutorialHomeTargets;

type Spotlight = {
  target: TutorialTarget;
  x: number;
  y: number;
  width: number;
  height: number;
};

type Props = {
  onFinish: () => void;
  tabBarHeight: number;
  homeTargets: TutorialHomeTargets;
  homeLayoutVersion: number;
};

export default function OnboardingTutorial({
  onFinish,
  tabBarHeight,
  homeTargets,
  homeLayoutVersion,
}: Props) {
  const { theme, colorScheme } = useAppTheme();

const cardBackground =
  colorScheme === "dark"
    ? "#202B3A"
    : "#FFF4D6";
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
const insets = useSafeAreaInsets();

const segments = useSegments();

const onHome =
  segments[0] === "(tabs)" &&
  segments[1] === "home";

const overlayRef = useRef<View>(null);

const [overlaySize, setOverlaySize] = useState({
  width,
  height,
});

const [spotlight, setSpotlight] =
  useState<Spotlight | null>(null);

  const [page, setPage] = useState(0);

  const slide = slides[page];
  const isLastPage = page === slides.length - 1;

const activeTarget =
  slide.target === "tab" ? null : slide.target;

useEffect(() => {
  if (!activeTarget || !onHome) {
    setSpotlight(null);
    return;
  }

  let active = true;

  const frame = requestAnimationFrame(() => {
    const overlay = overlayRef.current;
    const target = homeTargets[activeTarget].current;

    if (!overlay || !target) {
      setSpotlight(null);
      return;
    }

    overlay.measureInWindow((overlayX, overlayY) => {
      target.measureInWindow((x, y, width, height) => {
        if (!active) return;

        if (width <= 0 || height <= 0) {
          setSpotlight(null);
          return;
        }

        setSpotlight({
          target: activeTarget,
          x: x - overlayX,
          y: y - overlayY,
          width,
          height,
        });
      });
    });
  });

  return () => {
    active = false;
    cancelAnimationFrame(frame);
  };
}, [
  activeTarget,
  onHome,
  homeTargets,
  homeLayoutVersion,
  overlaySize.width,
  overlaySize.height,
]);

const mainHeight =
  overlaySize.height - tabBarHeight;

const hole =
  spotlight &&
  spotlight.target === activeTarget &&
  onHome
    ? {
        left: Math.max(0, spotlight.x - 5),
        top: Math.max(0, spotlight.y - 5),
        right: Math.min(
          overlaySize.width,
          spotlight.x + spotlight.width + 5
        ),
        bottom: Math.min(
          mainHeight,
          spotlight.y + spotlight.height + 5
        ),
      }
    : null;

const highlightedTabIndex =
  activeTarget === null
    ? slide.tabIndex
    : -1;

const cardTop = insets.top + 16;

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
      ref={overlayRef}
      collapsable={false}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;

        setOverlaySize((previous) =>
          previous.width === width &&
          previous.height === height
            ? previous
            : { width, height }
        );
      }}
      style={styles.overlay}
      accessibilityViewIsModal
    >
      {/* Prevent interaction with the app underneath */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => {}}
        accessible={false}
      />

      {/* Darken the main screen */}
      {/* Darken the screen around the selected control */}
      {hole ? (
        <>
          <View
            pointerEvents="none"
            style={[
              styles.spotlightDim,
              {
                top: 0,
                left: 0,
                right: 0,
                height: hole.top,
              },
            ]}
          />

          <View
            pointerEvents="none"
            style={[
              styles.spotlightDim,
              {
                top: hole.bottom,
                left: 0,
                right: 0,
                bottom: tabBarHeight,
              },
            ]}
          />

          <View
            pointerEvents="none"
            style={[
              styles.spotlightDim,
              {
                top: hole.top,
                left: 0,
                width: hole.left,
                height: hole.bottom - hole.top,
              },
            ]}
          />

          <View
            pointerEvents="none"
            style={[
              styles.spotlightDim,
              {
                top: hole.top,
                left: hole.right,
                right: 0,
                height: hole.bottom - hole.top,
              },
            ]}
          />

          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: hole.left,
              top: hole.top,
              width: hole.right - hole.left,
              height: hole.bottom - hole.top,
              borderRadius: 18,
              borderWidth: 3,
              borderColor: "#F4C55A",
            }}
          />
        </>
      ) : (
        <View
          pointerEvents="none"
          style={[
            styles.screenDim,
            { bottom: tabBarHeight },
          ]}
        />
      )}

      {/* Darken every navbar button except the highlighted one */}
      <View
        pointerEvents="none"
        style={[
          styles.navbarOverlay,
          { height: tabBarHeight },
        ]}
      >
        {[0, 1, 2, 3, 4].map((index) => (
          <View
            key={index}
            style={[
              styles.tabSlot,
              index === highlightedTabIndex
                ? styles.highlightedTab
                : styles.dimmedTab,
            ]}
          />
        ))}
      </View>

      {/* Small pointer towards the highlighted tab */}
      {activeTarget === null && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            bottom: tabBarHeight + 8,
            left: `${(slide.tabIndex + 0.5) * 20}%`,
            width: 16,
            height: 16,
            backgroundColor: cardBackground,
            transform: [
              { translateX: -8 },
              { rotate: "45deg" },
            ],
          }}
        />
      )}

      {/* Tutorial card */}
      <View
        style={[
          styles.card,
          {
            backgroundColor: cardBackground,
            ...(activeTarget
              ? { top: cardTop }
              : { bottom: tabBarHeight + 16 }),
          },
        ]}
      >
        <ScrollView
          style={{
            flexGrow: 0,
            maxHeight: activeTarget
              ? Math.max(
                  100,
                  (hole?.top ?? mainHeight) - cardTop - 16
                )
              : Math.max(
                  100,
                  overlaySize.height - tabBarHeight - 72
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
    ...StyleSheet.absoluteFill,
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

  spotlightDim: {
  position: "absolute",
  backgroundColor: "rgba(0,0,0,0.68)",
},
});