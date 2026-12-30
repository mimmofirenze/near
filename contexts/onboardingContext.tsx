import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
  useRef,
  useMemo
} from "react";

import { View } from "react-native";
import { router, useSegments } from "expo-router";

import AsyncStorage from "@react-native-async-storage/async-storage";

import { supabase } from "../lib/supabase";
import { useLoginTransition } from "./loginTransitionContext";
import OnboardingTutorial, {
  type TutorialHomeTargets,
} from "../components/OnboardingTutorial";

type OnboardingContextType = {
  showTutorial: () => void;
  tutorialVisible: boolean;
  homeTargets: TutorialHomeTargets;
  notifyHomeLayout: () => void;
};

const OnboardingContext =
  createContext<OnboardingContextType>({
    showTutorial: () => {},
    tutorialVisible: false,
    homeTargets: {
      radius: { current: null },
      mapControls: { current: null },
    },
    notifyHomeLayout: () => {},
  });

export function OnboardingProvider({
  children,
  tabBarHeight,
}: {
  children: ReactNode;
  tabBarHeight: number;
}) {
  const { isTransitionVisible } = useLoginTransition();

const radiusRef = useRef<View>(null);
const mapControlsRef = useRef<View>(null);

const homeTargets = useMemo(
  () => ({
    radius: radiusRef,
    mapControls: mapControlsRef,
  }),
  []
);

const [homeLayoutVersion, setHomeLayoutVersion] =
  useState(0);

const notifyHomeLayout = useCallback(() => {
  setHomeLayoutVersion((previous) => previous + 1);
}, []);

  const segments = useSegments();

  const onHome =
    segments[0] === "(tabs)" &&
    segments[1] === "home";

  const [status, setStatus] = useState<
    "checking" | "required" | "done"
  >("checking");

  const [storageKey, setStorageKey] =
    useState<string | null>(null);

  const [replayVisible, setReplayVisible] =
    useState(false);

const [tutorialStarted, setTutorialStarted] =
  useState(false);

  useEffect(() => {
    let active = true;

    const checkOnboarding = async () => {
      try {
        const {
          data: { session },
          error,
        } = await supabase.auth.getSession();

        if (error) throw error;
        if (!active) return;

        if (!session) {
          setStatus("done");
          return;
        }

        const key =
          `near:onboarding:v2:${session.user.id}`;

        const completed =
          await AsyncStorage.getItem(key);

        if (!active) return;

        setStorageKey(key);

        setStatus(
          completed === "1" ? "done" : "required"
        );
      } catch (error) {
        console.warn("Tutorial check failed:", error);

        if (active) {
          setStatus("done");
        }
      }
    };

    void checkOnboarding();

    return () => {
      active = false;
    };
  }, []);

  const showTutorial = useCallback(() => {
    setReplayVisible(true);
    router.navigate("/(tabs)/home");
  }, []);

  const finishTutorial = async () => {
    if (status === "required") {
      try {
        if (storageKey) {
          await AsyncStorage.setItem(storageKey, "1");
        }
      } catch (error) {
        console.warn("Tutorial save failed:", error);
      }

      setStatus("done");
    }

    setTutorialStarted(false);
setReplayVisible(false);
router.navigate("/(tabs)/home");
  };

  useEffect(() => {
  if (
    onHome &&
    !isTransitionVisible &&
    (status === "required" || replayVisible)
  ) {
    setTutorialStarted(true);
  }
}, [onHome, isTransitionVisible, status, replayVisible]);

const tutorialVisible =
  tutorialStarted &&
  segments[0] === "(tabs)" &&
  !isTransitionVisible &&
  (status === "required" || replayVisible);

  return (
    <OnboardingContext.Provider
      value={{
        showTutorial,
        tutorialVisible,
        homeTargets,
        notifyHomeLayout,
      }}
    >
      <View style={{ flex: 1 }}>
        <View
          style={{ flex: 1 }}
          pointerEvents={tutorialVisible ? "none" : "auto"}
          accessibilityElementsHidden={tutorialVisible}
          importantForAccessibility={
            tutorialVisible
              ? "no-hide-descendants"
              : "auto"
          }
        >
          {children}
        </View>

        {tutorialVisible ? (
          <OnboardingTutorial
            tabBarHeight={tabBarHeight}
            onFinish={() => {
              void finishTutorial();
            }}
            homeTargets={homeTargets}
            homeLayoutVersion={homeLayoutVersion}
          />
        ) : null}
      </View>
    </OnboardingContext.Provider>
  );
}

export function useOnboarding() {
  return useContext(OnboardingContext);
}