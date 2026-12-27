import {
  Pressable,
  Text,
  TextInput,
  View,
  Image,
  ScrollView,
} from "react-native";

import { useEffect, useState } from "react";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import CountryPicker, {
  Country,
  CountryCode,
} from "react-native-country-picker-modal";

import {
  getCurrentProfile,
  updateCurrentProfile,
  pickAndUploadAvatar,
  getVisitedCountries,
  addVisitedCountry,
  removeVisitedCountry,
} from "../utils/profile";

import { useAppTheme } from "../contexts/themeContext";

import { Ionicons } from "@expo/vector-icons";
import Skeleton from "../components/Skeleton";

import { useTranslation } from "react-i18next";

import FormField from "../components/FormField";

function countryCodeToFlag(countryCode: string) {
  if (countryCode.length !== 2) {
    return "🌍";
  }

  return countryCode
    .toUpperCase()
    .split("")
    .map((letter) =>
      String.fromCodePoint(letter.charCodeAt(0) + 127397)
    )
    .join("");
}

export default function EditProfileScreen() {

  const { theme, colorScheme } =
  useAppTheme();

  const { t, i18n } = useTranslation();

  const defaultAvatar =
  colorScheme === "dark"
    ? require("../assets/images/Sample_User_Icon-dark.png")
    : require("../assets/images/Sample_User_Icon.png");

  const [firstName, setFirstName] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");

  const [countryCode, setCountryCode] =
    useState<CountryCode | undefined>(undefined);

  const [countryName, setCountryName] = useState("");
  const [countryPickerVisible, setCountryPickerVisible] =
    useState(false);

  const [visitedCountries, setVisitedCountries] = useState<CountryCode[]>([]);
  const [
    visitedCountryPickerVisible,
    setVisitedCountryPickerVisible,
  ] = useState(false);

  const [updatingVisitedCountries, setUpdatingVisitedCountries] =
    useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  useEffect(() => {
    const loadProfile = async () => {
      const [
        { profile, error: profileError },
        { countries, error: countriesError },
      ] = await Promise.all([
        getCurrentProfile(),
        getVisitedCountries(),
      ]);

      if (profileError) {
        setErrorMessage(profileError.message);
        setLoading(false);
        return;
      }

      setFirstName((profile?.first_name ?? "").slice(0, 20));
      setUsername((profile?.username ?? "").slice(0, 20));
      setBio((profile?.bio ?? "").slice(0, 150));
      setAvatarUrl(profile?.avatar_url ?? null);

      if (profile?.country_code) {
        setCountryCode(
          profile.country_code.toUpperCase() as CountryCode
        );
      }

      if (countriesError) {
        setErrorMessage(countriesError.message);
      } else {
        setVisitedCountries(
          countries.map(
            (visitedCountry) =>
              visitedCountry.toUpperCase() as CountryCode
          )
        );
      }

      setLoading(false);
    };

    loadProfile();
  }, []);

  const handleCountrySelect = (country: Country) => {
    setCountryCode(country.cca2);

    const selectedCountryName =
      typeof country.name === "string"
        ? country.name
        : country.name.common;

    setCountryName(selectedCountryName);
    setCountryPickerVisible(false);
    setErrorMessage("");
  };

  const handleVisitedCountrySelect = async (
    country: Country
  ) => {
    const selectedCode = country.cca2;

    setVisitedCountryPickerVisible(false);
    setErrorMessage("");

    if (visitedCountries.includes(selectedCode)) {
      return;
    }

    try {
      setUpdatingVisitedCountries(true);

      const { error } = await addVisitedCountry(
        selectedCode
      );

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      setVisitedCountries((currentCountries) => [
        ...currentCountries,
        selectedCode,
      ]);
    } catch {
      setErrorMessage(t("editProfile.addCountryError"));
    } finally {
      setUpdatingVisitedCountries(false);
    }
  };

  const handleRemoveVisitedCountry = async (
    visitedCountryCode: CountryCode
  ) => {
    try {
      setUpdatingVisitedCountries(true);
      setErrorMessage("");

      const { error } = await removeVisitedCountry(
        visitedCountryCode
      );

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      setVisitedCountries((currentCountries) =>
        currentCountries.filter(
          (code) => code !== visitedCountryCode
        )
      );
    } catch {
      setErrorMessage(t("editProfile.removeCountryError"));
    } finally {
      setUpdatingVisitedCountries(false);
    }
  };

  const handleSave = async () => {
    if (!firstName.trim()) {
      setErrorMessage(t("editProfile.firstNameRequired"));
      return;
    }

    if (!countryCode) {
      setErrorMessage(t("editProfile.countryRequired"));
      return;
    }

    try {
      setSaving(true);
      setErrorMessage("");

      const { error } = await updateCurrentProfile({
        first_name: firstName.trim().slice(0, 20),
        username: username.trim().slice(0, 20),
        bio: bio.trim().slice(0, 150),
        country_code: countryCode,
      });

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      router.back();
    } catch {
      setErrorMessage(t("editProfile.genericError"));
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarPress = async () => {
    try {
      setUploadingAvatar(true);
      setErrorMessage("");

      const { avatarUrl, error, canceled } =
        await pickAndUploadAvatar();

      if (canceled) {
        return;
      }

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      setAvatarUrl(avatarUrl);
    } finally {
      setUploadingAvatar(false);
    }
  };

if (loading) {
  return (
    <SafeAreaView
      style={{
        flex: 1,
        backgroundColor: theme.background,
      }}
    >
      <ScrollView
        contentContainerStyle={{
          padding: 24,
          paddingBottom: 50,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ gap: 16 }}>
          {/* HEADER */}
          <View
            style={{
              position: "relative",
              justifyContent: "center",
              alignItems: "center",
              marginBottom: 20,
              minHeight: 40,
            }}
          >
            <Pressable
              onPress={() => router.back()}
              hitSlop={12}
              style={{
                position: "absolute",
                left: 0,
                top: 2,
                width: 36,
                height: 36,
                justifyContent: "center",
                alignItems: "center",
                zIndex: 2,
              }}
            >
              <Ionicons
                name="arrow-back-outline"
                size={30}
                color={theme.text}
              />
            </Pressable>

            <Text
              style={{
                color: theme.text,
                fontSize: 28,
                textAlign: "center",
                fontFamily: "alanRegular",
              }}
            >
              {t("profile.editProfile")}
            </Text>
          </View>

          {/* PROFILE PICTURE */}
          <Skeleton
            width={120}
            height={120}
            borderRadius={60}
            style={{
              alignSelf: "center",
            }}
          />

          <Skeleton
            width={150}
            height={18}
            borderRadius={5}
            style={{
              alignSelf: "center",
              marginTop: 10,
              marginBottom: 20,
            }}
          />

          {/* FIRST NAME */}
          <Skeleton
            width="100%"
            height={50}
            borderRadius={12}
          />

          {/* USERNAME */}
          <Skeleton
            width="100%"
            height={50}
            borderRadius={12}
          />

          {/* COUNTRY */}
          <Skeleton
            width="100%"
            height={50}
            borderRadius={12}
          />

          {/* COUNTRIES VISITED */}
          <Skeleton
            width={130}
            height={18}
            borderRadius={5}
          />

          <Skeleton
            width="100%"
            height={50}
            borderRadius={12}
          />

          <View
            style={{
              flexDirection: "row",
              gap: 10,
            }}
          >
            <Skeleton
              width={65}
              height={36}
              borderRadius={20}
            />

            <Skeleton
              width={65}
              height={36}
              borderRadius={20}
            />

            <Skeleton
              width={65}
              height={36}
              borderRadius={20}
            />
          </View>

          {/* BIO */}
          <Skeleton
            width="100%"
            height={100}
            borderRadius={12}
          />

          {/* SAVE BUTTON */}
          <Skeleton
            width="100%"
            height={50}
            borderRadius={12}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

  return (
    <SafeAreaView
      style={{
        flex: 1,
        backgroundColor: theme.background,
      }}
    >
      <ScrollView
        contentContainerStyle={{
          padding: 24,
          paddingBottom: 50,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ gap: 16 }}>
          <View
            style={{
              position: "relative",
              justifyContent: "center",
              alignItems: "center",
              marginBottom: 20,
              minHeight: 40,
            }}
          >
            <Pressable
              onPress={() => router.back()}
              hitSlop={12}
              style={{
                position: "absolute",
                left: 0,
                top: 2,
                width: 36,
                height: 36,
                justifyContent: "center",
                alignItems: "center",
                zIndex: 2,
              }}
            >
              <Ionicons
                name="arrow-back-outline"
                size={30}
                color={theme.text}
              />
            </Pressable>

            <Text
              style={{
                color: theme.text,
                fontSize: 28,
                textAlign: "center",
                fontFamily: "alanRegular",
              }}
            >
              {t("profile.editProfile")}
            </Text>
          </View>

          <Pressable
            onPress={handleAvatarPress}
            disabled={uploadingAvatar}
          >
            <Image
              source={
                avatarUrl
                  ? { uri: avatarUrl }
                  : defaultAvatar
              }
              style={{
                width: 120,
                height: 120,
                borderRadius: 60,
                alignSelf: "center",
              }}
            />

            <Text
              style={{
                color: theme.text,
                textAlign: "center",
                marginTop: 10,
                marginBottom: 20,
                fontFamily: "alanRegular",
              }}
            >
              {uploadingAvatar
                ? t("editProfile.uploading")
                : t("editProfile.changePicture")}
            </Text>
          </Pressable>

          <FormField
            label={t("fields.firstName")}
            marginBottom={0}
          >
            <TextInput
              value={firstName}
              onChangeText={setFirstName}
              maxLength={20}
              accessibilityLabel={t("fields.firstName")}
              style={{
                borderWidth: 1,
                borderColor: theme.text,
                color: theme.text,
                padding: 14,
                borderRadius: 12,
                fontFamily: "alanRegular",
              }}
            />
          </FormField>

          <FormField
            label={t("editProfile.username")}
            marginBottom={0}
          >
            <TextInput
              value={username}
              onChangeText={setUsername}
              maxLength={20}
              accessibilityLabel={t("editProfile.username")}
              autoCapitalize="none"
              autoCorrect={false}
              style={{
                borderWidth: 1,
                borderColor: theme.text,
                color: theme.text,
                padding: 14,
                borderRadius: 12,
                fontFamily: "alanRegular",
              }}
            />
          </FormField>
          <FormField
            label={t("fields.country")}
            marginBottom={0}
          >
          <Pressable
            onPress={() =>
              setCountryPickerVisible(true)
            }
            style={{
              borderWidth: 1,
              borderColor: theme.text,
              padding: 14,
              borderRadius: 12,
            }}
          >
            <Text
              style={{
                color: countryCode
                  ? theme.text
                  : "#888",
                fontFamily: "alanRegular",
              }}
            >
              {countryCode
                ? `${countryCodeToFlag(countryCode)} ${
                    countryName || countryCode
                  }`
                : t("editProfile.selectCountry")}
            </Text>
          </Pressable>
          </FormField>

          <CountryPicker
            countryCode={countryCode ?? "IT"}
            visible={countryPickerVisible}
            onSelect={handleCountrySelect}
            onClose={() =>
              setCountryPickerVisible(false)
            }
            withFilter
            withFlag
            withEmoji
            withCountryNameButton={false}
            withCallingCode={false}
            withAlphaFilter
            translation="common"
          />

          <View style={{ gap: 10 }}>
            <Text
              style={{
                color: theme.text,
                fontSize: 16,
                fontFamily: "alanRegular",
              }}
            >
              {t("editProfile.countriesVisited")}
            </Text>

            <Pressable
              onPress={() =>
                setVisitedCountryPickerVisible(true)
              }
              disabled={updatingVisitedCountries}
              style={{
                borderWidth: 1,
                borderColor: theme.text,
                padding: 14,
                borderRadius: 12,
                opacity: updatingVisitedCountries
                  ? 0.6
                  : 1,
              }}
            >
              <Text
                style={{
                  color: theme.text,
                  fontFamily: "alanRegular",
                }}
              >
                {updatingVisitedCountries
                  ? t("editProfile.updating")
                  : t("editProfile.addCountry")}
              </Text>
            </Pressable>

            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 10,
              }}
            >
              {visitedCountries.map(
                (visitedCountryCode) => (
                  <Pressable
                    key={visitedCountryCode}
                    onPress={() =>
                      handleRemoveVisitedCountry(
                        visitedCountryCode
                      )
                    }
                    disabled={
                      updatingVisitedCountries
                    }
                    style={{
                      borderWidth: 1,
                      borderColor: theme.text,
                      borderRadius: 20,
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                    }}
                  >
                    <Text
                      style={{
                        color: theme.text,
                        fontFamily: "alanRegular",
                      }}
                    >
                      {countryCodeToFlag(
                        visitedCountryCode
                      )}{" "}
                      {visitedCountryCode} ×
                    </Text>
                  </Pressable>
                )
              )}
            </View>
          </View>

          <CountryPicker
            countryCode="IT"
            visible={visitedCountryPickerVisible}
            onSelect={handleVisitedCountrySelect}
            onClose={() =>
              setVisitedCountryPickerVisible(false)
            }
            withFilter
            withFlag
            withEmoji
            withCountryNameButton={false}
            withCallingCode={false}
            withAlphaFilter
            translation="common"
          />

          <FormField
            label={t("editProfile.bio")}
            marginBottom={0}
          >
            <TextInput
              value={bio}
              onChangeText={setBio}
              maxLength={150}
              accessibilityLabel={t("editProfile.bio")}
              multiline
              style={{
                borderWidth: 1,
                borderColor: theme.text,
                color: theme.text,
                padding: 14,
                borderRadius: 12,
                minHeight: 100,
                textAlignVertical: "top",
                fontFamily: "alanRegular",
              }}
            />
          </FormField>

          {errorMessage ? (
            <Text style={{ color: "red" }}>
              {errorMessage}
            </Text>
          ) : null}

          <Pressable
            onPress={handleSave}
            disabled={saving}
            style={{
              padding: 16,
              borderRadius: 12,
              alignItems: "center",
              backgroundColor: theme.text,
              opacity: saving ? 0.6 : 1,
            }}
          >
            <Text
              style={{
                color: theme.background,
                fontFamily: "alanRegular",
              }}
            >
              {saving
                ? t("editProfile.saving")
                : t("editProfile.saveChanges")}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}