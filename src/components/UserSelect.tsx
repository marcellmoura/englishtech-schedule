import { AuthUser } from "../types/Auth";
import { FilterSelect } from "./FilterSelect";

type Props = {
  label: string;
  users: AuthUser[];
  selectedId: string;
  onChange: (id: string) => void;
};

export function UserSelect({ label, users, selectedId, onChange }: Props) {
  return (
    <FilterSelect
      label={label}
      options={users.map((user) => ({ id: user.id, label: user.name }))}
      value={selectedId}
      onChange={onChange}
    />
  );
}
