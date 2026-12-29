import {
  Image,
  Pressable,
  Text,
  TextInput,
  View,
  Keyboard, 
  ScrollView,
  useWindowDimensions
} from "react-native";

import FormField from "../components/FormField";

import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";

import { styles } from "../styles/registerStyles";
import { useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { validateEmail, validateFirstName, validatePassword, } from "../utils/validation";

import {
  signUp,
  signInWithGoogle,
  signInWithFacebook,
} from "../utils/auth";

import { useAppTheme } from "../contexts/themeContext";

import { useLoginTransition } from "../contexts/loginTransitionContext";

import { useTranslation } from "react-i18next";

export default function RegisterScreen() {

  const { t } = useTranslation();

  const { theme, colorScheme } =
  useAppTheme();

  const { fontScale, height } = useWindowDimensions();

  const compactLayout = fontScale < 1.3 && height < 850;

  const inputWidth = fontScale >= 1.3
      ? "100%"
      : "70%";

  const passwordPadding = fontScale >= 1.3 ? 8 : 30;

  const { start: startTransition } = useLoginTransition();

  const [showPassword, setShowPassword] = useState(false); //roba dell'occhio
  const [showConfirmPassword, setShowConfirmPassword] = useState(false); //roba dell'occhio

  const [loading, setLoading] = useState(false);
  const [registerError, setRegisterError] = useState(""); 

   // Valori degli input
  const [firstName, setFirstName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Messaggi di errore
  const [firstNameError, setFirstNameError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [confirmPasswordError, setConfirmPasswordError] = useState("");

  // Il pulsante si attiva solo quando tutti i campi contengono qualcosa
  const isFormComplete =
    firstName.trim().length > 0 &&
    email.trim().length > 0 &&
    password.length > 0 &&
    confirmPassword.length > 0;

const handleRegister = async () => {
    Keyboard.dismiss();

    const newFirstNameError = validateFirstName(firstName);
    const newEmailError = validateEmail(email);
    const newPasswordError = validatePassword(password);

    const newConfirmPasswordError = !confirmPassword
      ? t("register.confirmRequired")
      : password !== confirmPassword
        ? t("register.passwordMismatch")
        : "";

    setFirstNameError(newFirstNameError);
    setEmailError(newEmailError);
    setPasswordError(newPasswordError);
    setConfirmPasswordError(newConfirmPasswordError);
    setRegisterError("");

    if (
      newFirstNameError ||
      newEmailError ||
      newPasswordError ||
      newConfirmPasswordError
    ) {
      return;
    }

    try {
      setLoading(true);

      const { data, error } = await signUp(
        firstName.trim(),
        email,
        password
      );

      if (error) {
        setRegisterError(error.message);
        return;
      }

      console.log("User created:", data.user);
      console.log("Session:", data.session);

      if (data.session) {
        startTransition();
        router.replace("/(tabs)/home");
      } else {
        setRegisterError(
          t("register.checkEmail")
        );
      }
    } catch (error) {
      console.error(error);
      setRegisterError(t("login.genericError"));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
  try {
    setLoading(true);
    setRegisterError("");

    const { error } = await signInWithGoogle();

    if (error) {
      setRegisterError(t("login.googleFailed"));
      return;
    }
    startTransition();
    router.replace("/(tabs)/home");
  } catch (error) {
    console.error("Google login error:", error);
    setRegisterError(t("login.googleFailed"));
  } finally {
    setLoading(false);
  }
};

const handleFacebookLogin = async () => {
  try {
    setLoading(true);
    setRegisterError("");

    const { error } =
      await signInWithFacebook();

    if (error) {
      setRegisterError(t("login.facebookFailed"));
      return;
    }
    startTransition();
    router.replace("/(tabs)/home");
  } catch (error) {
    console.error(
      "Facebook login error:",
      error
    );

    setRegisterError(
      t("login.facebookFailed")
    );
  } finally {
    setLoading(false);
  }
};

  return (
    <SafeAreaView
      style={[
        styles.safeArea,
        { backgroundColor: theme.background },
      ]}
    >

    <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[
          styles.container,
          compactLayout && { paddingVertical: 12 },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets={true}
        showsVerticalScrollIndicator={false}
    >

        <Text
          style={[
            styles.title,
            { color: theme.text },
            compactLayout && {
              marginTop: 12,
              marginBottom: 16,
            },
          ]}
        >
          {t("register.welcome")}
        </Text>

        <FormField
            label={t("fields.firstName")}
            width={inputWidth}
            error={firstNameError}
            marginBottom={compactLayout ? 12 : 20}
          >
            <TextInput
              style={[
                styles.input,
                firstNameError ? styles.inputError : null,
              ]}
              accessibilityLabel={t("fields.firstName")}
              autoCapitalize="words"
              autoCorrect={false}
              value={firstName}
              maxLength={20}
              onChangeText={(text) => {
                setFirstName(text);
                setFirstNameError("");
              }}
            />
          </FormField>

          <FormField
            label={t("fields.email")}
            width={inputWidth}
            error={emailError}
            marginBottom={compactLayout ? 12 : 20}
          >
            <TextInput
              style={[
                styles.input,
                emailError ? styles.inputError : null,
              ]}
              accessibilityLabel={t("fields.email")}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                setEmailError("");
              }}
            />
          </FormField>

          <FormField
            label={t("fields.password")}
            width={inputWidth}
            error={passwordError}
            marginBottom={compactLayout ? 12 : 20}
          >
            <View
              style={[
                styles.passwordContainer,
                passwordError ? styles.inputError : null,
              ]}
            >
              <TextInput
                style={[
                  styles.passwordInput,
                  { paddingLeft: passwordPadding },
                ]}
                accessibilityLabel={t("fields.password")}
                secureTextEntry={!showPassword}
                value={password}
                onChangeText={(text) => {
                  setPassword(text);
                  setPasswordError("");
                  setConfirmPasswordError("");
                }}
              />

              <Pressable
                style={styles.eyeButton}
                onPress={() => setShowPassword(!showPassword)}
                hitSlop={10}
              >
                <Ionicons
                  name={
                    showPassword
                      ? "eye-off-outline"
                      : "eye-outline"
                  }
                  size={22}
                  color="#707070"
                />
              </Pressable>
            </View>
          </FormField>

          <FormField
            label={t("fields.confirmPassword")}
            width={inputWidth}
            error={confirmPasswordError}
            marginBottom={compactLayout ? 12 : 20}
          >
            <View
              style={[
                styles.passwordContainer,
                confirmPasswordError
                  ? styles.inputError
                  : null,
              ]}
            >
              <TextInput
                style={[
                  styles.passwordInput,
                  { paddingLeft: passwordPadding },
                ]}
                accessibilityLabel={t("fields.confirmPassword")}
                secureTextEntry={!showConfirmPassword}
                value={confirmPassword}
                onChangeText={(text) => {
                  setConfirmPassword(text);
                  setConfirmPasswordError("");
                }}
              />

              <Pressable
                style={styles.eyeButton}
                onPress={() =>
                  setShowConfirmPassword(!showConfirmPassword)
                }
                hitSlop={10}
              >
                <Ionicons
                  name={
                    showConfirmPassword
                      ? "eye-off-outline"
                      : "eye-outline"
                  }
                  size={22}
                  color="#707070"
                />
              </Pressable>
            </View>
          </FormField>

          {confirmPasswordError ? (
            <Text style={styles.errorText}>
              {confirmPasswordError}
            </Text>
          ) : null}

          <Pressable
            style={[
              styles.continueButton,
              isFormComplete
                ? styles.continueButtonActive
                : styles.continueButtonDisabled,
            ]}
            onPress={handleRegister}
            disabled={!isFormComplete || loading}
          >
            <Text style={styles.continueButtonText}>
              {loading ? t("register.creating") : t("login.continue")}
            </Text>
          </Pressable>

          {registerError ? (
              <Text style={styles.errorText}>
                {registerError}
              </Text>
          ) : null}

          <Text style={[styles.loginText, { color: theme.text }]}>
            {t("register.haveAccount")}{" "}
            <Text
                style={styles.loginLink}
                onPress={() => router.back()}
                accessibilityRole="link"
            >
                {t("register.logIn")}
            </Text>
        </Text>

        <View style={styles.dividerContainer}>
          <View style={styles.divider} />

          <Text style={styles.dividerText}>
            {t("login.or")}
          </Text>

          <View style={styles.divider} />
        </View>

        <LinearGradient
          colors={["#EA4335", "#FBBC05", "#34A853"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.socialBorder}
        >
          <Pressable
            style={[styles.socialButton, { backgroundColor: theme.background }]}
            onPress={handleGoogleLogin}
          >
            <Image
              source={require("@/assets/images/google-logo.png")}
              style={styles.socialIcon}
              resizeMode="contain"
            />

            <Text
              style={[
                styles.socialButtonText,
                { color: theme.text },
              ]}
            >
              {t("login.google")}
            </Text>
          </Pressable>
        </LinearGradient>

        <LinearGradient
          colors={["#0d26c9", "#7378ff", "#95b2ff"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.socialBorder}
        >
          <Pressable
            style={[styles.socialButton, { backgroundColor: theme.background }]}
            onPress={handleFacebookLogin}
          >
            <Image
              source={require('@/assets/images/facebook-logo.png')}
              style={styles.socialIcon}
              resizeMode="contain"
            />

            <Text
              style={[
                styles.socialButtonText,
                { color: theme.text },
              ]}
            >
              {t("login.facebook")}
            </Text>
          </Pressable>
        </LinearGradient>

      </ScrollView>

  </SafeAreaView>
  );
}