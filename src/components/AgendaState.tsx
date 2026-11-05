import { useLessons } from "../contexts/LessonsContext";
import { ScreenState } from "./ScreenState";

export function AgendaState() {
  const { lessons, isLoading, errorMessage, reloadLessons } = useLessons();

  return (
    <ScreenState
      loading={isLoading}
      error={errorMessage}
      empty={!lessons.length ? "Nenhuma aula cadastrada para esta agenda." : undefined}
      onRetry={() => void reloadLessons()}
    />
  );
}
