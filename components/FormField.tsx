import type { ReactNode } from "react";
import {
  View,
  Text,
  StyleSheet,
  type DimensionValue,
} from "react-native";

import { useAppTheme } from "../contexts/themeContext";

type FormFieldProps = {
  label: string;
  width?: DimensionValue;
  error?: string;
  children: ReactNode;
};

export default function FormField({
  label,
  width = "100%",
  error,
  children,
}: FormFieldProps) {
  const { theme } = useAppTheme();

  return (
    <View style={[styles.field, { width }]}>
      <Text style={[styles.label, { color: theme.text }]}>
        {label}
      </Text>

      {children}

      {error ? (
        <Text style={styles.error}>{error}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    marginBottom: 20,
    gap: 6,
  },

  label: {
    fontSize: 14,
    fontFamily: "alanSemiBold",
  },

  error: {
    color: "#D92D20",
    fontSize: 12,
    fontFamily: "alanRegular",
  },
});