import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import DateTimePicker from "@react-native-community/datetimepicker";
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "./AppHeader";
import { AppButton } from "./AppButton";
import { AppSheet } from "./AppSheet";
import { FormField } from "./FormField";
import { DateSelectionSheet } from "./DateSelectionSheet";
import { colors } from "../theme/colors";
import { layout, typography } from "../theme/tokens";
import { LessonInput, LessonResult } from "../types/Lesson";

type Props = {
  title: string;
  description: string;
  submitLabel: string;
  teacherName: string;
  studentName: string;
  participants?: ReactNode;
  initialDate: Date;
  onSubmit: (input: LessonInput) => Promise<LessonResult>;
  onBack: () => void;
};

function formatDateForInput(date: Date) {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");

  return `${day}/${month}/${date.getFullYear()}`;
}

function formatTimeForInput(date: Date) {
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");

  return `${hour}:${minute}`;
}

function formatDateInput(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 8);

  if (digits.length <= 2) {
    return digits;
  }
  if (digits.length <= 4) {
    return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  }

  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function formatTimeInput(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 4);

  if (digits.length <= 2) {
    return digits;
  }

  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

export function LessonForm({
  title,
  description,
  submitLabel,
  teacherName,
  studentName,
  participants,
  initialDate,
  onSubmit,
  onBack,
}: Props) {
  const [isSaving, setIsSaving] = useState(false);
  const pending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [selectedTime, setSelectedTime] = useState(initialDate);
  const [draftTime, setDraftTime] = useState(initialDate);
  const [date, setDate] = useState(formatDateForInput(initialDate));
  const [time, setTime] = useState(formatTimeForInput(initialDate));
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  function closePickers() {
    setShowDatePicker(false);
    setShowTimePicker(false);
  }

  function handleDateTextChange(value: string) {
    const formattedDate = formatDateInput(value);
    setDate(formattedDate);
    setErrorMessage("");

    const [dayText, monthText, yearText] = formattedDate.split("/");

    if (formattedDate.length === 10) {
      const parsedDate = new Date(Number(yearText), Number(monthText) - 1, Number(dayText));

      if (
        parsedDate.getFullYear() === Number(yearText) &&
        parsedDate.getMonth() === Number(monthText) - 1 &&
        parsedDate.getDate() === Number(dayText)
      ) {
        setSelectedDate(parsedDate);
      }
    }
  }

  function handleTimeTextChange(value: string) {
    const formattedTime = formatTimeInput(value);
    setTime(formattedTime);
    setErrorMessage("");

    const [hourText, minuteText] = formattedTime.split(":");

    if (formattedTime.length === 5) {
      const hour = Number(hourText);
      const minute = Number(minuteText);

      if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
        const parsedTime = new Date(selectedTime);
        parsedTime.setHours(hour, minute, 0, 0);
        setSelectedTime(parsedTime);
      }
    }
  }

  async function handleSubmit() {
    if (pending.current) {
      return;
    }
    pending.current = true;
    setIsSaving(true);
    setErrorMessage("");
    closePickers();
    try {
      const result = await onSubmit({ date: date.trim(), time: time.trim() });
      if (!mounted.current) {
        return;
      }
      if (!result.success) {
        setErrorMessage(result.message);

        return;
      }
      onBack();
    } catch {
      if (mounted.current) {
        setErrorMessage(
          "Não foi possível confirmar o salvamento. Atualize a agenda antes de tentar novamente.",
        );
      }
    } finally {
      pending.current = false;
      if (mounted.current) {
        setIsSaving(false);
      }
    }
  }

  function confirmTime(value: Date) {
    setSelectedTime(value);
    setTime(formatTimeForInput(value));
    setShowTimePicker(false);
  }

  const timePicker = (
    <DateTimePicker
      value={draftTime}
      mode="time"
      display={Platform.OS === "ios" ? "spinner" : "default"}
      themeVariant="light"
      locale="pt-BR"
      is24Hour
      textColor={colors.text}
      accentColor={colors.primary}
      onDismiss={() => setShowTimePicker(false)}
      onValueChange={(_event, value) => {
        setDraftTime(value);
        if (Platform.OS !== "ios") {
          confirmTime(value);
        }
      }}
    />
  );

  return (
    <SafeAreaView style={layout.screen}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={layout.content} keyboardShouldPersistTaps="handled">
          <AppHeader title={title} onBack={onBack} disabled={isSaving} />
          <Text style={typography.caption}>{description}</Text>
          <View pointerEvents={isSaving ? "none" : "auto"} style={{ gap: 20, marginTop: 24 }}>
            {participants ?? (
              <View style={[layout.surface, { gap: 12 }]}>
                <View>
                  <Text style={typography.caption}>Aluno</Text>
                  <Text style={typography.name}>{studentName}</Text>
                </View>
                <View>
                  <Text style={typography.caption}>Professor</Text>
                  <Text style={typography.name}>{teacherName}</Text>
                </View>
              </View>
            )}
            <View style={{ gap: 8 }}>
              <FormField
                label="Data"
                accessibilityLabel="Data da aula"
                editable={!isSaving}
                keyboardType="number-pad"
                maxLength={10}
                value={date}
                onChangeText={handleDateTextChange}
                placeholder="DD/MM/AAAA"
              />
              <AppButton
                label="Escolher no calendário"
                onPress={() => {
                  setShowDatePicker(true);
                }}
                disabled={isSaving}
              />
            </View>
            <View style={{ gap: 8 }}>
              <FormField
                label="Horário de início"
                editable={!isSaving}
                keyboardType="number-pad"
                maxLength={5}
                value={time}
                onChangeText={handleTimeTextChange}
                placeholder="HH:MM"
              />
              <AppButton
                label="Escolher horário"
                onPress={() => {
                  setDraftTime(selectedTime);
                  setShowTimePicker(true);
                }}
                disabled={isSaving}
              />
            </View>
            {errorMessage ? (
              <Text
                accessibilityRole="alert"
                style={[typography.caption, { color: colors.danger }]}
              >
                {errorMessage}
              </Text>
            ) : null}
            <AppButton
              label={isSaving ? "Salvando…" : submitLabel}
              variant="primary"
              onPress={handleSubmit}
              loading={isSaving}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      <DateSelectionSheet
        visible={showDatePicker}
        value={selectedDate}
        minimumDate={new Date()}
        onClose={() => setShowDatePicker(false)}
        onApply={(value) => {
          setSelectedDate(value);
          setDate(formatDateForInput(value));
          setShowDatePicker(false);
        }}
      />
      {Platform.OS === "ios" ? (
        <AppSheet
          visible={showTimePicker}
          title="Escolher horário"
          onClose={() => setShowTimePicker(false)}
        >
          {showTimePicker ? timePicker : null}
          <AppButton
            label="Aplicar horário"
            variant="primary"
            onPress={() => confirmTime(draftTime)}
          />
        </AppSheet>
      ) : showTimePicker ? (
        timePicker
      ) : null}
    </SafeAreaView>
  );
}
